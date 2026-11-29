// Talk to Anchor: a spoken conversation.
// Tap once. Anchor listens, answers out loud, then listens again for a follow-up, so the person
// can keep talking without finding buttons. Silence or "stop" ends the conversation.
// Understanding happens on this device (services/assistant.ts + Gemini Nano when ready).
import { useEffect, useRef, useState } from "react";
import type { Entity, Member } from "@contracts";
import type { EntityCandidate } from "../../services";
import { respond, type Reply } from "../../services/assistant";
import { guessItem, guessLocation, guessWhen, matchEntities } from "../../services/localDiary";
import {
  canListenOnline,
  ensureLocalSpeech,
  listenLocally,
  onlineSpeechAllowed,
  setOnlineSpeechAllowed,
  speak,
  stopSpeaking,
  type ListenHandle,
} from "../../speech/webSpeech";
import { LANGS, speechLang, t, useLang, useT, type Lang } from "../../i18n";
import { hasVoiceFor } from "../../speech/webSpeech";
import { useApp } from "../context";
import { useCollection } from "../hooks";
import { Icon, type IconName } from "../icons";
import { useDay } from "./MyDay";
import { Eq, useSpeakingId } from "./parts";
import { useDiarist } from "./store";

interface Msg {
  id: string;
  who: "me" | "anchor";
  text: string;
  note?: string;
  entryId?: string;
  open?: "day" | "people" | "things" | "diary";
}

// Remember for this visit that on-device listening isn't ready, so we don't wait on every tap.
let localSpeechFailed = false;
const MAX_TURNS = 8;
/** How long a pause means "I've finished speaking". Generous on purpose. */
const SILENCE_MS = 2600;
/** How long to wait for the first words before giving up quietly. */
const FIRST_WORDS_MS = 9000;

const candidatesOf = (entities: Entity[]): EntityCandidate[] => entities.map((e) => ({ id: e.id, names: [e.displayName, ...e.aliases] }));

export function askChips(l: Lang): { icon: IconName; label: string; ask: string }[] {
  return [
    { icon: "calendar", label: t("askPlans", {}, l), ask: t("askPlansQ", {}, l) },
    { icon: "people", label: t("askVisitors", {}, l), ask: t("askVisitorsQ", {}, l) },
    { icon: "glasses", label: t("askGlasses", {}, l), ask: t("askGlassesQ", {}, l) },
    { icon: "clock", label: t("askDay", {}, l), ask: t("askDayQ", {}, l) },
  ];
}

const OPEN_KEY = { day: "myDay", people: "myPeople", things: "myThings", diary: "diary" } as const;

export default function Talk({ ask, listen }: { ask?: string; listen?: boolean }) {
  const { backend, user } = useApp();
  const { diary, entities, entries, reload, zone, go, proposals, familyMemories } = useDiarist();
  const day = useDay();
  const members = useCollection<Member>("members") ?? [];
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [live, setLive] = useState("");
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<"idle" | "preparing" | "listening" | "thinking" | "speaking">("idle");
  const [hint, setHint] = useState<string | null>(null);
  const [askOnline, setAskOnline] = useState(false);
  const handle = useRef<ListenHandle | null>(null);
  const heard = useRef("");
  const lastReply = useRef<string | undefined>(undefined);
  const turns = useRef(0);
  const conversing = useRef(false);
  const mode = useRef<"local" | "online" | null>(null);
  const alive = useRef(true);
  const endRef = useRef<HTMLDivElement>(null);
  const typeRef = useRef<HTMLInputElement>(null);
  const speakingId = useSpeakingId();
  const lang = useLang();
  const tr = useT();
  const [voiceMissing, setVoiceMissing] = useState(false);
  useEffect(() => {
    const check = () => setVoiceMissing(lang !== "en" && !hasVoiceFor(speechLang(lang)));
    check();
    const id = setTimeout(check, 1200); // voices load late in Chrome
    return () => clearTimeout(id);
  }, [lang]);

  const started = useRef(false);
  useEffect(() => {
    alive.current = true;
    // Run the opening question once (React dev mode mounts effects twice).
    if (!started.current) {
      started.current = true;
      if (ask) handleText(ask, "typed", false);
      else if (listen) tapMic();
    }
    return () => {
      alive.current = false;
      conversing.current = false;
      handle.current?.stop();
      stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, live]);

  const add = (m: Omit<Msg, "id">) => setMsgs((xs) => [...xs, { ...m, id: `${Date.now()}-${Math.random()}` }]);

  async function remember(text: string, inputMode: "voice" | "typed") {
    const parsed = await backend.ai.parsePrivateCapture(text, candidatesOf(entities)).catch(() => null);
    const location = parsed?.locationValue || guessLocation(text);
    const mention = parsed?.entityMention || guessItem(text);
    let entityId = parsed?.candidateEntityId && entities.some((e) => e.id === parsed.candidateEntityId) ? parsed.candidateEntityId : "";
    if (!entityId && mention) {
      const known = matchEntities(mention, entities).filter((e) => e.kind !== "person");
      if (known.length === 1) entityId = known[0].id;
    }
    // "My glasses are NOT on the table" must never be saved as "on the table".
    const negated = /\b(not|isn't|aren't|wasn't|weren't|no longer|never|can't find|cannot find|lost)\b/i.test(text);
    // Saved honestly as "not on the table", so "where are my glasses?" never sends her back there.
    const place = negated && location && !/^not\b/i.test(location) ? `not ${location}` : location;
    const isPlace = Boolean(location && (entityId || mention));
    const { entry } = await diary.saveCapture({
      text,
      inputMode,
      entityId: isPlace && entityId ? entityId : undefined,
      newEntityName: isPlace && !entityId ? mention : undefined,
      location: isPlace ? place : "",
      when: guessWhen(text),
      zone,
    });
    await reload();
    if (isPlace) {
      const name = entityId ? entities.find((e) => e.id === entityId)!.displayName : mention;
      const verb = /s$/i.test(name) ? "are" : "is";
      if (negated) return { text: `Okay. Your ${name} ${verb} ${place}. When you find ${verb === "are" ? "them" : "it"}, just tell me where.`, entryId: entry.id };
      return { text: `Okay, I'll remember. Your ${name} ${verb} ${location}.`, entryId: entry.id };
    }
    if (negated && mention) return { text: `Okay, I've noted that. When you find your ${mention}, just tell me where they are.`, entryId: entry.id };
    return { text: "Okay, I saved that in your diary.", entryId: entry.id };
  }

  async function think(text: string, inputMode: "voice" | "typed"): Promise<Reply> {
    return respond(text, {
      lang,
      name: user.displayName,
      uid: user.uid,
      zone,
      items: day.items,
      states: day.states,
      proposals,
      family: familyMemories,
      members,
      entries,
      entities,
      lastReply: lastReply.current,
      recallItem: async (q) => {
        const parsed = await backend.ai.parsePrivateRecall(q, candidatesOf(entities)).catch(() => null);
        return diary.recall(q, parsed, parsed ? "ON_DEVICE" : undefined);
      },
      search: (q) => diary.search(q),
      remember: (t) => remember(t, inputMode),
      saveNote: async (t) => {
        const { entry } = await diary.saveCapture({ text: t, inputMode, location: "", when: "now", zone });
        await reload();
        return entry.id;
      },
      saveItem: async (t, item, place) => {
        const known = matchEntities(item, entities).filter((e) => e.kind !== "person");
        const { entry } = await diary.saveCapture({
          text: t,
          inputMode,
          entityId: known.length === 1 ? known[0].id : undefined,
          newEntityName: known.length === 1 ? undefined : item,
          location: place,
          when: "now",
          zone,
        });
        await reload();
        return { entryId: entry.id };
      },
      events: day.events,
      addEvent: (ev) => day.addEvent(ev),
      removeEvent: (id) => day.remove(`event-${id}`),
      markDone: (id) => day.mark(id, { status: "done" }),
    });
  }

  function callPerson(uid?: string) {
    let phone = "";
    try {
      phone = uid ? localStorage.getItem(`anchor-phone-${user.uid}-${uid}`) ?? "" : "";
    } catch {
      /* storage blocked */
    }
    if (phone) window.location.href = `tel:${phone.replace(/[^\d+]/g, "")}`;
    else go({ name: "people" });
  }

  async function handleText(raw: string, inputMode: "voice" | "typed", fromVoice: boolean) {
    const text = raw.trim();
    if (!text) return;
    stopSpeaking();
    add({ who: "me", text });
    setState("thinking");
    let reply: Reply;
    try {
      reply = await think(text, inputMode);
    } catch (err) {
      console.warn(err);
      reply = { intent: "question", text: "Sorry, something went wrong. Please try again." };
    }
    if (!alive.current) return;
    lastReply.current = reply.note ? `${reply.text} ${reply.note}` : reply.text;
    add({ who: "anchor", text: reply.text, note: reply.note, entryId: reply.entryId, open: reply.action?.type === "open" ? reply.action.screen : undefined });
    setState("speaking");
    await speak(lastReply.current, { id: "talk" });
    if (!alive.current) return;
    setState("idle");

    if (reply.action?.type === "stop") {
      conversing.current = false;
      return;
    }
    if (reply.action?.type === "call") {
      conversing.current = false;
      return callPerson(reply.action.uid);
    }
    // Keep the conversation going: listen again for a follow-up.
    if (fromVoice && conversing.current && mode.current && turns.current < MAX_TURNS) {
      turns.current += 1;
      startListening(mode.current === "online", true);
    } else {
      conversing.current = false;
    }
  }

  function startListening(online: boolean, followUp = false) {
    heard.current = "";
    setLive("");
    setHint(followUp ? tr("followUp") : null);
    // Older speakers pause mid-sentence. Keep listening until they've been quiet for a while,
    // instead of stopping at the first pause (which cut people off).
    let silence: number | undefined;
    const cap = window.setTimeout(() => handle.current?.stop(), 45_000);
    const waitForQuiet = () => {
      window.clearTimeout(silence);
      silence = window.setTimeout(() => handle.current?.stop(), heard.current.trim() ? SILENCE_MS : FIRST_WORDS_MS);
    };
    try {
      handle.current = listenLocally({
        online,
        continuous: true,
        onText: (t) => {
          heard.current = t;
          setLive(t);
          waitForQuiet();
        },
        onEnd: () => {
          window.clearTimeout(silence);
          window.clearTimeout(cap);
          if (!alive.current) return;
          setLive("");
          setState("idle");
          if (heard.current.trim()) {
            setHint(null);
            handleText(heard.current, "voice", true);
          } else {
            conversing.current = false;
            setHint(followUp ? null : tr("didntHear"));
          }
        },
        onError: (m) => {
          setState("idle");
          conversing.current = false;
          if (/didn't hear/i.test(m) && followUp) return setHint(null);
          setHint(m);
          if (!online && /isn't ready|not installed|not supported|language/i.test(m)) {
            localSpeechFailed = true;
            if (canListenOnline()) setAskOnline(true);
          }
        },
      });
      setState("listening");
      waitForQuiet();
    } catch (err) {
      window.clearTimeout(cap);
      setState("idle");
      conversing.current = false;
      setHint((err as Error).message);
      if (!online && canListenOnline()) {
        localSpeechFailed = true;
        setAskOnline(true);
      }
    }
  }

  async function tapMic() {
    if (state === "listening") {
      conversing.current = false;
      return handle.current?.stop();
    }
    if (state === "speaking") {
      stopSpeaking();
      return;
    }
    if (state !== "idle") return;
    stopSpeaking();
    setHint(null);
    setAskOnline(false);
    conversing.current = true;
    turns.current = 0;
    if (!localSpeechFailed) {
      setState("preparing");
      const ok = await ensureLocalSpeech(speechLang(lang), (s) => s === "downloading" && setHint(tr("voiceReady")));
      if (!alive.current) return;
      setHint(null);
      if (ok) {
        mode.current = "local";
        return startListening(false);
      }
      localSpeechFailed = true;
      setState("idle");
    }
    if (onlineSpeechAllowed() && canListenOnline()) {
      mode.current = "online";
      return startListening(true);
    }
    conversing.current = false;
    if (canListenOnline()) {
      setAskOnline(true);
      setHint(tr("voiceNotReady"));
    } else {
      setHint(tr("noVoiceInput"));
      typeRef.current?.focus();
    }
  }

  const label = { idle: tr("tapTalk"), preparing: tr("gettingReady"), listening: tr("listening"), thinking: tr("thinking"), speaking: tr("tapToStop") }[state];

  return (
    <div className="talk">
      <div className="talk-log" aria-live="polite">
        {msgs.length === 0 && (
          <div className="talk-intro">
            <p className="talk-hello">{tr("hello", { name: user.displayName })}</p>
            <div className="ask-chips">
              {askChips(lang).map((c) => (
                <button key={c.label} type="button" onClick={() => handleText(c.ask, "typed", false)}>
                  <Icon name={c.icon} size={30} />
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m) => (
          <div key={m.id} className={`bubble ${m.who}`}>
            <p>{m.text}</p>
            {m.note && <p className="note">{m.note}</p>}
            {m.who === "anchor" && (
              <span className="row wrap bubble-acts">
                <button type="button" className="ghost small" onClick={() => speak(m.note ? `${m.text} ${m.note}` : m.text, { id: "talk" })}>
                  <Icon name="speaker" size={18} /> {tr("again")}
                </button>
                {m.open && (
                  <button type="button" className="ghost small" onClick={() => go({ name: m.open! })}>
                    {tr(OPEN_KEY[m.open])}
                  </button>
                )}
                {m.entryId && (
                  <button type="button" className="ghost small" onClick={() => go({ name: "entry", id: m.entryId! })}>
                    {tr("seeNote")}
                  </button>
                )}
              </span>
            )}
          </div>
        ))}
        {live && <div className="bubble me interim">{live}</div>}
        <div ref={endRef} />
      </div>

      <div className="talk-bar">
        {voiceMissing && (
          <div className="talk-hint" role="status">
            {tr("noVoice", { lang: LANGS.find((x) => x.id === lang)!.label })}{" "}
            {!onlineSpeechAllowed() && (
              <button
                type="button"
                className="secondary small"
                onClick={() => {
                  setOnlineSpeechAllowed(true);
                  setVoiceMissing(!hasVoiceFor(speechLang(lang)));
                }}
              >
                {tr("useOnlineVoice")}
              </button>
            )}
          </div>
        )}
        {hint && (
          <p className="talk-hint" role="status">
            {hint}
          </p>
        )}
        {askOnline && (
          <div className="talk-choice">
            <p>{tr("onlineOffer")}</p>
            <div className="row wrap" style={{ justifyContent: "center" }}>
              <button
                type="button"
                onClick={() => {
                  setOnlineSpeechAllowed(true);
                  setAskOnline(false);
                  conversing.current = true;
                  turns.current = 0;
                  mode.current = "online";
                  startListening(true);
                }}
              >
                <Icon name="mic" /> {tr("useOnline")}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setAskOnline(false);
                  setHint(null);
                  typeRef.current?.focus();
                }}
              >
                {tr("typeInstead")}
              </button>
            </div>
          </div>
        )}
        <button
          type="button"
          className={`talk-mic ${state}`}
          aria-label={state === "listening" ? "Stop listening" : state === "speaking" ? "Stop speaking" : "Tap and talk"}
          onClick={tapMic}
          disabled={state === "thinking" || state === "preparing"}
        >
          {state === "listening" ? <Icon name="stop" size={44} /> : speakingId === "talk" ? <Eq /> : <Icon name="mic" size={52} />}
        </button>
        <p className="talk-label">{label}</p>
        <form
          className="search-box talk-type"
          onSubmit={(e) => {
            e.preventDefault();
            const t = typed;
            setTyped("");
            handleText(t, "typed", false);
          }}
        >
          <label className="grow">
            <span className="sr-only">Type instead</span>
            <input ref={typeRef} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={tr("orType")} lang={lang} />
          </label>
          <button type="submit" className="mic-btn" aria-label="Send" disabled={!typed.trim() || state === "thinking"}>
            <Icon name="chevron" />
          </button>
        </form>
      </div>
    </div>
  );
}
