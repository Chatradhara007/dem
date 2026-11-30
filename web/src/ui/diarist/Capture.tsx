// Save a memory: choose Type / Voice / Photo -> Review -> Save.
// Words, audio and photos stay in this browser. Understanding the words uses the
// on-device model only; if it isn't ready we fall back to simple local rules, never the cloud.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Entity } from "@contracts";
import type { EntityCandidate } from "../../services";
import { guessItem, guessLocation, guessWhen, matchEntities, namesOf, type WhenChoice } from "../../services/localDiary";
import { shrinkPhoto } from "../../services/media";
import { formatDuration, startRecording, canRecord, type RecorderHandle, type Recording } from "../../speech/recorder";
import { ensureLocalSpeech, listenLocally, localSpeechStatus, stopSpeaking, type ListenHandle } from "../../speech/webSpeech";
import { useApp } from "../context";
import { Icon } from "../icons";
import SourceBadge from "../SourceBadge";
import { AskMic, AudioPill, Sheet, SpeakButton, useObjectUrl } from "./parts";
import { useDiarist } from "./store";

type Step = "choose" | "text" | "voice" | "photo" | "review";
const NEW = "__new__";
const WHEN: { v: WhenChoice; label: string }[] = [
  { v: "now", label: "Just now" },
  { v: "today", label: "Earlier today" },
  { v: "yesterday", label: "Yesterday" },
  { v: "unknown", label: "Not sure" },
];

interface Draft {
  text: string;
  inputMode: "typed" | "voice";
  recording?: Recording;
  photo?: Blob;
}

const candidatesOf = (entities: Entity[]): EntityCandidate[] => entities.map((e) => ({ id: e.id, names: [e.displayName, ...e.aliases] }));

export default function Capture() {
  const { captureMode, closeCapture } = useDiarist();
  const [step, setStep] = useState<Step>(captureMode ?? "choose");
  const [draft, setDraft] = useState<Draft>({ text: "", inputMode: "typed" });

  const titles: Record<Step, string> = {
    choose: "Save a memory",
    text: "Type a memory",
    voice: "Record your voice",
    photo: "Add a photo",
    review: "Review your memory",
  };
  const back = step === "choose" ? undefined : step === "review" ? () => setStep(draft.photo ? "photo" : draft.recording ? "voice" : "text") : () => setStep("choose");

  return (
    <Sheet title={titles[step]} onClose={closeCapture} onBack={back}>
      {step === "choose" && <Choose onPick={setStep} />}
      {step === "text" && (
        <TypeStep
          initial={draft.text}
          onNext={(text) => {
            setDraft({ text, inputMode: "typed" });
            setStep("review");
          }}
        />
      )}
      {step === "voice" && (
        <VoiceStep
          onNext={(recording, transcript) => {
            setDraft({ text: transcript, inputMode: "voice", recording });
            setStep("review");
          }}
        />
      )}
      {step === "photo" && (
        <PhotoStep
          initial={draft}
          onNext={(photo, caption, mode) => {
            setDraft({ text: caption, inputMode: mode, photo });
            setStep("review");
          }}
        />
      )}
      {step === "review" && <Review draft={draft} onEdit={(text) => setDraft({ ...draft, text })} />}
    </Sheet>
  );
}

function Choose({ onPick }: { onPick: (s: Step) => void }) {
  return (
    <div className="stack-sm">
      <p className="muted">Choose how to save it. Everything stays on this device.</p>
      <button type="button" className="list-btn" onClick={() => onPick("text")}>
        <span className="ic">
          <Icon name="text" />
        </span>
        <span className="t">
          Type
          <small>Write a note, like “Anya visited today.”</small>
        </span>
        <Icon name="chevron" className="chev" />
      </button>
      <button type="button" className="list-btn" onClick={() => onPick("voice")} disabled={!canRecord()}>
        <span className="ic">
          <Icon name="mic" />
        </span>
        <span className="t">
          Record voice
          <small>{canRecord() ? "Say it out loud. Your voice is kept with the note." : "This browser can't record audio."}</small>
        </span>
        <Icon name="chevron" className="chev" />
      </button>
      <button type="button" className="list-btn" onClick={() => onPick("photo")}>
        <span className="ic">
          <Icon name="photo" />
        </span>
        <span className="t">
          Add photo
          <small>Take or choose a picture.</small>
        </span>
        <Icon name="chevron" className="chev" />
      </button>
    </div>
  );
}

function TypeStep({ initial, onNext }: { initial: string; onNext: (t: string) => void }) {
  const [text, setText] = useState(initial);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onNext(text.trim());
      }}
    >
      <label>
        What happened?
        <textarea rows={5} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="My glasses are in the handbag." autoFocus />
      </label>
      <div className="row between">
        <span className="small muted">{text.length} / 500</span>
        <AskMic onText={(t) => setText(t)} />
      </div>
      <button type="submit" className="wide" disabled={!text.trim()}>
        Next
      </button>
    </form>
  );
}

function VoiceStep({ onNext }: { onNext: (r: Recording, transcript: string) => void }) {
  const [state, setState] = useState<"idle" | "recording" | "error">("idle");
  const [level, setLevel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [canTranscribe, setCanTranscribe] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const rec = useRef<RecorderHandle | null>(null);
  const listen = useRef<ListenHandle | null>(null);
  const finalText = useRef("");
  const started = useRef(0);

  useEffect(() => {
    localSpeechStatus().then((s) => setCanTranscribe(s === "available"));
    return () => {
      rec.current?.cancel();
      listen.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (state !== "recording") return;
    const t = setInterval(() => setElapsed(Date.now() - started.current), 250);
    return () => clearInterval(t);
  }, [state]);

  async function start() {
    setMsg(null);
    stopSpeaking();
    // First time: download Chrome's on-device speech pack so the words are written down too.
    let words = canTranscribe;
    if (!words) {
      setMsg("Getting voice ready on this computer (one time only)…");
      words = await ensureLocalSpeech();
      setCanTranscribe(words);
      setMsg(null);
    }
    try {
      rec.current = await startRecording(setLevel);
      started.current = Date.now();
      setElapsed(0);
      setState("recording");
      if (words) {
        // Words are recognised on this device (processLocally) while the audio records.
        try {
          listen.current = listenLocally({
            continuous: true,
            onText: (t) => {
              finalText.current = t;
              setTranscript(t);
            },
            onEnd: () => undefined,
            onError: () => undefined,
          });
        } catch {
          /* recording still works without words */
        }
      }
    } catch (err) {
      setMsg((err as Error).message);
      setState("error");
    }
  }

  async function stop() {
    listen.current?.stop();
    const r = await rec.current!.stop();
    setState("idle");
    // give the recogniser a moment to deliver its last words
    setTimeout(() => onNext(r, finalText.current.trim()), canTranscribe ? 500 : 0);
  }

  const recording = state === "recording";
  return (
    <div className="recorder">
      <p className="muted">{recording ? "Listening… tap to finish." : "Tap the button and say what you want to remember."}</p>
      <button
        type="button"
        className={`rec-orb ${recording ? "recording" : ""}`}
        style={{ "--lvl": level.toFixed(2) } as CSSProperties}
        aria-label={recording ? "Stop recording" : "Start recording"}
        onClick={recording ? stop : start}
      >
        <Icon name={recording ? "stop" : "mic"} size={48} />
      </button>
      <div className="rec-time" aria-live="off">
        {formatDuration(elapsed)}
      </div>
      {canTranscribe ? (
        <div className="live-transcript" aria-live="polite">
          {transcript || <span className="muted">Your words will appear here.</span>}
        </div>
      ) : (
        <p className="small muted">Your voice is saved as a recording. You can add a few typed words on the next screen.</p>
      )}
      {msg && (
        <p className="error" role="alert">
          {msg}
        </p>
      )}
    </div>
  );
}

function PhotoStep({ initial, onNext }: { initial: Draft; onNext: (photo: Blob, caption: string, mode: "typed" | "voice") => void }) {
  const [photo, setPhoto] = useState<Blob | undefined>(initial.photo);
  const [caption, setCaption] = useState(initial.text);
  const [mode, setMode] = useState<"typed" | "voice">("typed");
  const url = useObjectUrl(photo);
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="stack">
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) setPhoto(await shrinkPhoto(f));
        }}
      />
      {url ? (
        <div className="photo-card">
          <img src={url} alt="Your photo" />
          <button type="button" className="secondary" onClick={() => input.current?.click()}>
            Change photo
          </button>
        </div>
      ) : (
        <button type="button" className="list-btn" onClick={() => input.current?.click()}>
          <span className="ic">
            <Icon name="camera" />
          </span>
          <span className="t">
            Take or choose a photo
            <small>It stays on this device.</small>
          </span>
        </button>
      )}
      <label>
        What is in the photo?
        <textarea
          rows={3}
          value={caption}
          onChange={(e) => {
            setCaption(e.target.value);
            setMode("typed");
          }}
          placeholder="My glasses on the kitchen table."
        />
      </label>
      <div className="row between">
        <span className="small muted">You can also say it.</span>
        <AskMic
          onText={(t) => {
            setCaption(t);
            setMode("voice");
          }}
        />
      </div>
      <button type="button" className="wide" disabled={!photo} onClick={() => photo && onNext(photo, caption.trim(), mode)}>
        Next
      </button>
    </div>
  );
}

// ---------------- review ----------------
function Review({ draft, onEdit }: { draft: Draft; onEdit: (t: string) => void }) {
  const { backend } = useApp();
  const { diary, media, entities, reload, closeCapture, toast, zone, go } = useDiarist();
  const [editing, setEditing] = useState(!draft.text);
  const [text, setText] = useState(draft.text);
  const [route, setRoute] = useState<"ON_DEVICE" | "NONE" | null>(null);
  const [isPlace, setIsPlace] = useState(false);
  const [entityId, setEntityId] = useState(NEW);
  const [newName, setNewName] = useState("");
  const [location, setLocation] = useState("");
  const [when, setWhen] = useState<WhenChoice>("now");
  const [alias, setAlias] = useState<{ mention: string; entityId: string } | null>(null);
  const [confirmAlias, setConfirmAlias] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photoUrl = useObjectUrl(draft.photo);

  // Understand the words on this device.
  useEffect(() => {
    const t = text.trim();
    if (!t || editing) return;
    let alive = true;
    (async () => {
      const ids = new Set(entities.map((e) => e.id));
      const parsed = await backend.ai.parsePrivateCapture(t, candidatesOf(entities)).catch(() => null);
      if (!alive) return;
      let eid = "";
      let loc = guessLocation(t);
      let w = guessWhen(t);
      let al: typeof alias = null;
      if (parsed) {
        if (parsed.candidateEntityId && ids.has(parsed.candidateEntityId)) {
          eid = parsed.candidateEntityId;
          const ent = entities.find((e) => e.id === eid)!;
          const mention = parsed.entityMention?.trim().toLowerCase();
          if (mention && !namesOf(ent).includes(mention)) al = { mention, entityId: eid };
        }
        if (parsed.locationValue) loc = parsed.locationValue;
        if (parsed.eventTimePhrase) w = guessWhen(`${parsed.eventTimePhrase} ${t}`);
      }
      if (!eid) {
        const m = matchEntities(t, entities).filter((e) => e.kind !== "person");
        if (m.length === 1) eid = m[0].id;
      }
      // No model and no known item: take the item name from the sentence ("my glasses are on ...").
      const mention = parsed?.entityMention || guessItem(t);
      if (!eid && mention) {
        const known = entities.find((e) => e.kind !== "person" && namesOf(e).includes(mention.toLowerCase()));
        if (known) eid = known.id;
        else setNewName(mention);
      }
      setRoute(parsed ? "ON_DEVICE" : "NONE");
      setEntityId(eid || NEW);
      setLocation(loc);
      setWhen(w);
      setAlias(al);
      setIsPlace(Boolean(loc && (eid || mention)));
    })();
    return () => {
      alive = false;
    };
  }, [text, editing, entities, backend]);

  async function save() {
    const words = text.trim() || (draft.photo && !draft.recording ? "Photo" : "");
    if (!words) return setError("Add a few words, like “my glasses are on the table”, so you can find this later.");
    if (isPlace && entityId === NEW && !newName.trim()) return setError("Say what the item is, for example “umbrella”.");
    setBusy(true);
    setError(null);
    try {
      const { entry } = await diary.saveCapture({
        text: words,
        inputMode: draft.inputMode,
        entityId: isPlace && entityId !== NEW ? entityId : undefined,
        newEntityName: isPlace && entityId === NEW ? newName : undefined,
        location: isPlace ? location : "",
        when,
        confirmAlias: confirmAlias ? alias?.mention : undefined,
        zone,
      });
      if (draft.photo || draft.recording) {
        await media.put({
          entryId: entry.id,
          photo: draft.photo,
          audio: draft.recording?.blob,
          audioMime: draft.recording?.mime,
          durationMs: draft.recording?.durationMs,
          peaks: draft.recording?.peaks,
        });
      }
      await reload();
      closeCapture();
      toast("Saved. It stays on this device.");
      go({ name: "diary" });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      {editing ? (
        <form
          className="stack-sm"
          onSubmit={(e) => {
            e.preventDefault();
            onEdit(text);
            setEditing(false);
          }}
        >
          <label>
            {draft.recording ? "Add a few words about this voice note" : "Your words"}
            <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} autoFocus placeholder="Anya visited today." />
          </label>
          <button type="submit" className="secondary">
            Done
          </button>
        </form>
      ) : (
        <div className="review-text">
          <Icon name={draft.inputMode === "voice" ? "mic" : "text"} className="ic" />
          <span className="grow">{text}</span>
        </div>
      )}
      {draft.recording && <AudioPill blob={draft.recording.blob} peaks={draft.recording.peaks} durationMs={draft.recording.durationMs} />}
      {photoUrl && (
        <div className="photo-card">
          <img src={photoUrl} alt="Photo for this memory" />
          <span className="grow">
            <strong>Photo</strong>
            <br />
            <span className="muted small">Kept only on this device</span>
          </span>
        </div>
      )}

      {!editing && (
        <div className="details">
          <div className="row between">
            <strong>When was this?</strong>
            {route && <SourceBadge source={route} />}
          </div>
          <div className="seg" role="group" aria-label="When was this?">
            {WHEN.map((w) => (
              <button key={w.v} type="button" aria-pressed={when === w.v} onClick={() => setWhen(w.v)}>
                {w.label}
              </button>
            ))}
          </div>
          <label className="checkbox">
            <input type="checkbox" checked={isPlace} onChange={(e) => setIsPlace(e.target.checked)} />
            This is about where something is
          </label>
          {isPlace && (
            <div className="stack-sm">
              <label>
                What is it?
                <select value={entityId} onChange={(e) => setEntityId(e.target.value)}>
                  {entities
                    .filter((e) => e.kind !== "person")
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.displayName}
                      </option>
                    ))}
                  <option value={NEW}>Something new…</option>
                </select>
              </label>
              {entityId === NEW && (
                <label>
                  Name it
                  <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. umbrella" />
                </label>
              )}
              {alias && alias.entityId === entityId && (
                <label className="checkbox">
                  <input type="checkbox" checked={confirmAlias} onChange={(e) => setConfirmAlias(e.target.checked)} />
                  Remember that “{alias.mention}” means {entities.find((e) => e.id === entityId)?.displayName}
                </label>
              )}
              <label>
                Where is it?
                <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. in the handbag" />
              </label>
            </div>
          )}
        </div>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!editing && (
        <>
          <div className="row">
            <SpeakButton id="review" text={text} label="Read it to me" className="secondary" />
          </div>
          <div className="action-bar">
            <button type="button" className="secondary" onClick={() => setEditing(true)}>
              <Icon name="edit" /> Edit
            </button>
            <button type="button" onClick={save} disabled={busy}>
              {busy ? "Saving…" : "Save memory"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
