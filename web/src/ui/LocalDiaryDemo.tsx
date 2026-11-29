// Private diary on Chrome: capture -> review -> save, and ask -> source-backed answer.
// Everything stays in this browser (IndexedDB, per account). The model is ONLY_ON_DEVICE;
// when it isn't available we fall back to plain local matching, never to the cloud.
import { useEffect, useRef, useState } from "react";
import type { DiaryEntry, Entity, MemoryFact, RecallAnswer } from "@shared/contracts/types";
import type { EntityCandidate } from "../services";
import {
  guessLocation,
  guessWhen,
  matchEntities,
  namesOf,
  openLocalDiary,
  type LocalDiary,
  type WhenChoice,
} from "../services/localDiary";
import { browserZone, formatDateTime } from "../services/time";
import { canSpeak, listenLocally, localSpeechStatus, speak, stopSpeaking, type ListenHandle } from "../speech/webSpeech";
import { useApp } from "./context";
import SourceBadge from "./SourceBadge";

const NEW = "__new__";
const WHEN_LABEL: Record<WhenChoice, string> = {
  now: "Just now",
  today: "Earlier today",
  yesterday: "Yesterday",
  unknown: "Not sure",
};

function candidatesOf(entities: Entity[]): EntityCandidate[] {
  return entities.map((e) => ({ id: e.id, names: [e.displayName, ...e.aliases] }));
}

function whenFromPhrase(phrase: string, text: string): WhenChoice {
  return guessWhen(`${phrase} ${text}`);
}

// ---------- voice button (only rendered when on-device listening is ready) ----------
function MicButton({ onText, label }: { onText: (t: string) => void; label: string }) {
  const [ready, setReady] = useState(false);
  const [listening, setListening] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const handle = useRef<ListenHandle | null>(null);

  useEffect(() => {
    localSpeechStatus().then((s) => setReady(s === "available"));
    return () => handle.current?.stop();
  }, []);

  if (!ready) return null;

  function toggle() {
    if (listening) {
      handle.current?.stop();
      return;
    }
    setMsg(null);
    try {
      handle.current = listenLocally({
        onText: (t) => onText(t),
        onEnd: () => setListening(false),
        onError: (m) => {
          setMsg(m);
          setListening(false);
        },
      });
      setListening(true);
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  return (
    <span className="row">
      <button type="button" className="secondary" aria-pressed={listening} onClick={toggle}>
        {listening ? "Stop listening" : label}
      </button>
      {listening && <span className="small muted" aria-live="polite">Listening on this computer…</span>}
      {msg && <span className="small error">{msg}</span>}
    </span>
  );
}

// ---------- capture ----------
interface ReviewState {
  text: string;
  inputMode: "typed" | "voice";
  entityId: string; // or NEW
  newName: string;
  location: string;
  when: WhenChoice;
  aliasSuggestion?: { mention: string; entityId: string };
  confirmAlias: boolean;
  route: "ON_DEVICE" | "NONE";
}

function Capture({ diary, entities, onSaved }: { diary: LocalDiary; entities: Entity[]; onSaved: () => void }) {
  const { backend } = useApp();
  const [text, setText] = useState("");
  const [inputMode, setInputMode] = useState<"typed" | "voice">("typed");
  const [review, setReview] = useState<ReviewState | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function next() {
    const t = text.trim();
    if (!t) return;
    setBusy(true);
    setError(null);
    setSaved(null);
    const ids = new Set(entities.map((e) => e.id));
    const parsed = await backend.ai.parsePrivateCapture(t, candidatesOf(entities)).catch(() => null);

    let entityId = "";
    let aliasSuggestion: ReviewState["aliasSuggestion"];
    let location = guessLocation(t);
    let when = guessWhen(t);

    if (parsed) {
      if (parsed.candidateEntityId && ids.has(parsed.candidateEntityId)) {
        entityId = parsed.candidateEntityId;
        const ent = entities.find((e) => e.id === entityId)!;
        const mention = parsed.entityMention?.trim().toLowerCase();
        if (mention && !namesOf(ent).includes(mention)) aliasSuggestion = { mention, entityId };
      }
      if (parsed.locationValue) location = parsed.locationValue;
      if (parsed.eventTimePhrase) when = whenFromPhrase(parsed.eventTimePhrase, t);
    }
    if (!entityId) {
      const m = matchEntities(t, entities);
      if (m.length === 1) entityId = m[0].id;
    }

    setReview({
      text: t,
      inputMode,
      entityId: entityId || NEW,
      newName: "",
      location,
      when,
      aliasSuggestion,
      confirmAlias: false,
      route: parsed ? "ON_DEVICE" : "NONE",
    });
    setBusy(false);
  }

  async function save() {
    if (!review) return;
    setError(null);
    try {
      await diary.saveCapture({
        text: review.text,
        inputMode: review.inputMode,
        entityId: review.entityId === NEW ? undefined : review.entityId,
        newEntityName: review.entityId === NEW ? review.newName : undefined,
        location: review.location,
        when: review.when,
        confirmAlias: review.confirmAlias ? review.aliasSuggestion?.mention : undefined,
        zone: browserZone(),
      });
      setSaved("Saved on this computer.");
      setReview(null);
      setText("");
      setInputMode("typed");
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (review) {
    const r = review;
    const set = (patch: Partial<ReviewState>) => setReview({ ...r, ...patch });
    return (
      <form
        className="card stack"
        aria-labelledby="review-title"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="row between">
          <h2 id="review-title">Check before saving</h2>
          <SourceBadge source={r.route} />
        </div>
        <blockquote className="message">{r.text}</blockquote>
        <div className="row wrap">
          {canSpeak() && (
            <button type="button" className="secondary" onClick={() => speak(r.text)}>
              Read aloud
            </button>
          )}
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setText(r.text);
              setReview(null);
            }}
          >
            Edit words
          </button>
        </div>

        <label>
          This note is about
          <select value={r.entityId} onChange={(e) => set({ entityId: e.target.value, aliasSuggestion: undefined, confirmAlias: false })}>
            {entities.map((e) => (
              <option key={e.id} value={e.id}>
                {e.displayName}
              </option>
            ))}
            <option value={NEW}>Something new…</option>
          </select>
        </label>
        {r.entityId === NEW && (
          <label>
            Name it
            <input value={r.newName} onChange={(e) => set({ newName: e.target.value })} required placeholder="e.g. umbrella" />
          </label>
        )}
        {r.aliasSuggestion && r.entityId === r.aliasSuggestion.entityId && (
          <label className="checkbox">
            <input type="checkbox" checked={r.confirmAlias} onChange={(e) => set({ confirmAlias: e.target.checked })} />
            Remember that “{r.aliasSuggestion.mention}” means {entities.find((e) => e.id === r.entityId)?.displayName}
          </label>
        )}
        <label>
          Where is it?
          <input value={r.location} onChange={(e) => set({ location: e.target.value })} required placeholder="e.g. in the handbag" />
        </label>
        <label>
          When was this?
          <select value={r.when} onChange={(e) => set({ when: e.target.value as WhenChoice })}>
            {(Object.keys(WHEN_LABEL) as WhenChoice[]).map((w) => (
              <option key={w} value={w}>
                {WHEN_LABEL[w]}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row">
          <button type="submit">Save</button>
          <button type="button" className="ghost" onClick={() => setReview(null)}>
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="card stack" aria-labelledby="save-title">
      <h2 id="save-title">Save a memory</h2>
      <label>
        What do you want to remember?
        <textarea
          rows={3}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setInputMode("typed");
          }}
          placeholder="My glasses are in the handbag."
        />
      </label>
      <div className="row wrap">
        <button type="button" onClick={next} disabled={!text.trim() || busy}>
          {busy ? "Reading…" : "Next"}
        </button>
        <MicButton
          label="Speak instead"
          onText={(t) => {
            setText(t);
            setInputMode("voice");
          }}
        />
      </div>
      {saved && (
        <p className="success" role="status">
          {saved}
        </p>
      )}
    </div>
  );
}

// ---------- recall ----------
function Recall({ diary, entities }: { diary: LocalDiary; entities: Entity[] }) {
  const { backend } = useApp();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<RecallAnswer | null>(null);
  const [matches, setMatches] = useState<DiaryEntry[]>([]);
  const [route, setRoute] = useState<"ON_DEVICE" | "NONE" | null>(null);
  const [busy, setBusy] = useState(false);
  const [showOlder, setShowOlder] = useState(false);
  const [allFacts, setAllFacts] = useState<MemoryFact[]>([]);
  const [allEntries, setAllEntries] = useState<DiaryEntry[]>([]);

  async function ask(q = question, forcedEntityId?: string) {
    if (!q.trim()) return;
    setBusy(true);
    setShowOlder(false);
    const parsed = forcedEntityId
      ? { intent: "find_item" as const, entityMention: "", candidateEntityId: forcedEntityId, timeReference: "" }
      : await backend.ai.parsePrivateRecall(q, candidatesOf(entities)).catch(() => null);
    const r = forcedEntityId ? route ?? "NONE" : parsed ? "ON_DEVICE" : "NONE";
    const a = await diary.recall(q, parsed, r === "ON_DEVICE" ? "ON_DEVICE" : undefined);
    setRoute(r);
    setAnswer(a);
    setMatches(a.status === "found" ? [] : await diary.search(q));
    setAllFacts(await diary.listFacts());
    setAllEntries(await diary.listEntries());
    setBusy(false); // read-aloud stays user-initiated (Hear again button)
  }

  const entryText = (id: string) => allEntries.find((e) => e.id === id);

  return (
    <div className="card stack" aria-labelledby="find-title">
      <h2 id="find-title">Find a memory</h2>
      <form
        className="row wrap"
        onSubmit={(e) => {
          e.preventDefault();
          ask();
        }}
      >
        <label className="grow">
          <span className="sr-only">Your question</span>
          <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Where are my spectacles?" />
        </label>
        <button type="submit" disabled={!question.trim() || busy}>
          {busy ? "Looking…" : "Ask"}
        </button>
        <MicButton
          label="Ask by voice"
          onText={(t) => {
            setQuestion(t);
          }}
        />
      </form>

      {answer && (
        <div className={`answer answer-${answer.status}`} aria-live="polite">
          <div className="row between">
            <p className="answer-text">{answer.answerText}</p>
            {route && <SourceBadge source={route} />}
          </div>

          {answer.status === "found" && answer.sourceQuote && (
            <figure className="quote">
              <blockquote>“{answer.sourceQuote.text}”</blockquote>
              <figcaption>
                {answer.sourceQuote.authorLabel} · {formatDateTime(answer.sourceQuote.recordedAt)}
                {answer.fact?.eventTime === undefined && " · date not certain"}
              </figcaption>
            </figure>
          )}

          <div className="row wrap">
            {answer.status === "found" && canSpeak() && (
              <>
                <button type="button" className="secondary" onClick={() => speak(answer.answerText)}>
                  Hear again
                </button>
                <button type="button" className="ghost" onClick={stopSpeaking}>
                  Stop
                </button>
              </>
            )}
            {answer.status === "found" && answer.olderFacts.length > 0 && (
              <button type="button" className="ghost" aria-expanded={showOlder} onClick={() => setShowOlder(!showOlder)}>
                {showOlder ? "Hide older notes" : `Older notes (${answer.olderFacts.length})`}
              </button>
            )}
          </div>

          {answer.status === "ambiguous" && answer.candidates && (
            <div className="row wrap" role="group" aria-label="Choose one">
              {answer.candidates.map((c) => (
                <button key={c.id} type="button" className="secondary" onClick={() => ask(question, c.id)}>
                  {c.displayName}
                </button>
              ))}
            </div>
          )}

          {showOlder && (
            <ul className="plain older">
              {answer.olderFacts.map((f) => {
                const e = entryText(f.sourceEntryId);
                return (
                  <li key={f.id}>
                    {f.value}
                    {e && (
                      <span className="muted small">
                        {" "}
                        — “{e.originalText}”, written {formatDateTime(e.recordedAt)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {answer.status !== "found" && matches.length > 0 && (
            <div>
              <p className="small muted">Notes that mention these words:</p>
              <ul className="plain">
                {matches.map((m) => (
                  <li key={m.id}>
                    “{m.originalText}” <span className="muted small">— {formatDateTime(m.recordedAt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {allFacts.length === 0 && answer.status !== "found" && <p className="small muted">No notes saved yet.</p>}
        </div>
      )}
    </div>
  );
}

// ---------- page ----------
export default function LocalDiaryDemo() {
  const { user } = useApp();
  const [diary, setDiary] = useState<LocalDiary | null>(null);
  const [impl, setImpl] = useState<"role2" | "interim">("interim");
  const [entities, setEntities] = useState<Entity[]>([]);
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function reload(d = diary) {
    if (!d) return;
    setEntities(await d.listEntities());
    setEntries(await d.listEntries());
  }

  useEffect(() => {
    let alive = true;
    openLocalDiary(user.uid)
      .then(async ({ diary, implementation }) => {
        if (!alive) return;
        setDiary(diary);
        setImpl(implementation);
        await reload(diary);
      })
      .catch((err) => setError(`This browser can't store private notes (${(err as Error).message}).`));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.uid]);

  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  if (!diary) return <p>Opening your private diary…</p>;

  return (
    <section aria-labelledby="diary-title" className="stack-lg">
      <div>
        <h1 id="diary-title">{user.displayName}'s private diary</h1>
        <p className="banner private">
          Stored only in this browser, for this account. Never sent to Anchor's servers or to the cloud.
          {impl === "interim" && <span className="muted small"> (interim local store)</span>}
        </p>
      </div>

      <div className="grid-2">
        <Capture diary={diary} entities={entities} onSaved={() => reload()} />
        <Recall diary={diary} entities={entities} />
      </div>

      <div className="card stack" aria-labelledby="notes-title">
        <div className="row between wrap">
          <h2 id="notes-title">All notes ({entries.length})</h2>
          <div className="row">
            <button
              type="button"
              className="secondary"
              onClick={async () => {
                await diary.seedDemo(browserZone());
                await reload();
              }}
            >
              Load demo notes
            </button>
            <button
              type="button"
              className="ghost danger"
              onClick={async () => {
                if (window.confirm("Delete all private notes in this browser for this account?")) {
                  await diary.clearAll();
                  await reload();
                }
              }}
            >
              Delete all
            </button>
          </div>
        </div>
        {entries.length === 0 ? (
          <p className="muted">No notes yet.</p>
        ) : (
          <ul className="plain notes">
            {entries.map((e) => (
              <li key={e.id}>
                “{e.originalText}”
                <span className="muted small">
                  {" "}
                  — written {formatDateTime(e.recordedAt)}
                  {e.eventTimePrecision === "unknown" ? " · when it happened: not sure" : ""}
                  {e.inputMode === "voice" ? " · spoken" : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
