// Find a memory: ask by typing or voice; the answer is shown big, read aloud,
// and always backed by the note it came from. Matching notes are listed by date with their source.
import { useEffect, useRef, useState } from "react";
import type {
  DiaryEntry,
  Entity,
  MemoryFact,
  RecallAnswer,
} from "@shared/contracts/types";
import type { EntityCandidate } from "../../services";
import { formatDateTime } from "../../services/time";
import { speak, stopSpeaking } from "../../speech/webSpeech";
import { useApp } from "../context";
import { Icon } from "../icons";
import SourceBadge from "../SourceBadge";
import { AskMic, AudioPill, SpeakButton, useObjectUrl } from "./parts";
import { dayKey, dayLabel, useDiarist, whenOf } from "./store";

const candidatesOf = (entities: Entity[]): EntityCandidate[] =>
  entities.map((e) => ({ id: e.id, names: [e.displayName, ...e.aliases] }));

export default function Find({ initial }: { initial?: string }) {
  const { backend } = useApp();
  const { diary, entities, entries, settings, zone } = useDiarist();
  const [q, setQ] = useState(initial ?? "");
  const [asked, setAsked] = useState("");
  const [answer, setAnswer] = useState<RecallAnswer | null>(null);
  const [route, setRoute] = useState<"ON_DEVICE" | "NONE" | null>(null);
  const [results, setResults] = useState<DiaryEntry[]>([]);
  const [older, setOlder] = useState<MemoryFact[]>([]);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => () => stopSpeaking(), []);
  useEffect(() => {
    if (initial) ask(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function ask(question = q, forcedEntityId?: string) {
    const text = question.trim();
    if (!text) return;
    setBusy(true);
    setAsked(text);
    const parsed = forcedEntityId
      ? {
          intent: "find_item" as const,
          entityMention: "",
          candidateEntityId: forcedEntityId,
          timeReference: "",
        }
      : await backend.ai
          .parsePrivateRecall(text, candidatesOf(entities))
          .catch(() => null);
    const r: "ON_DEVICE" | "NONE" = forcedEntityId
      ? (route ?? "NONE")
      : parsed
        ? "ON_DEVICE"
        : "NONE";
    const a = await diary.recall(
      text,
      parsed,
      r === "ON_DEVICE" ? "ON_DEVICE" : undefined,
    );
    const found = await diary.search(text);
    setRoute(r);
    setAnswer(a);
    setOlder(a.olderFacts);
    // Put the note the answer came from first.
    const srcId = a.fact?.sourceEntryId;
    const src = srcId ? entries.find((e) => e.id === srcId) : undefined;
    setResults([...(src ? [src] : []), ...found.filter((e) => e.id !== srcId)]);
    setBusy(false);
    if (settings.autoSpeak) {
      const spoken =
        a.status === "found"
          ? a.answerText
          : found.length
            ? `I found ${found.length === 1 ? "one note" : `${found.length} notes`} that may help. The newest says: ${found[0].originalText}`
            : a.answerText;
      speak(spoken, { id: "answer" });
    }
  }

  const suggestions = [
    "Where are my glasses?",
    "Where are my keys?",
    "When did Anya visit?",
  ];
  const spokenAnswer =
    answer?.status === "found" ? answer.answerText : (answer?.answerText ?? "");

  return (
    <>
      <form
        className="search-box"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          input.current?.blur();
          ask();
        }}
      >
        <Icon name="search" />
        <label className="grow">
          <span className="sr-only">Your question</span>
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Where are my glasses?"
            enterKeyHint="search"
          />
        </label>
        {q && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Clear"
            onClick={() => setQ("")}
          >
            <Icon name="close" />
          </button>
        )}
        <AskMic onText={setQ} onFinal={(t) => ask(t)} />
      </form>

      {!answer && (
        <>
          <p className="muted">
            Ask about where you put something, or about something that happened.
          </p>
          <div className="suggestions">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setQ(s);
                  ask(s);
                }}
              >
                {s}
              </button>
            ))}
          </div>
        </>
      )}

      {busy && (
        <p className="muted" aria-live="polite">
          Looking in your diary…
        </p>
      )}

      <div className="split">
        <div className="stack">
          {answer && !busy && (
            <section
              className={`answer-card ${answer.status}`}
              aria-live="polite"
              aria-labelledby="ans"
            >
              <div className="row between">
                <span className="label">Answer</span>
                {route && <SourceBadge source={route} />}
              </div>
              <p className="big" id="ans">
                {answer.status === "found"
                  ? answer.answerText
                  : answer.status === "ambiguous"
                    ? answer.answerText
                    : results.length
                      ? "I found notes that may help."
                      : answer.answerText}
              </p>
              {answer.status === "found" && answer.sourceQuote && (
                <p className="muted">
                  From your note on{" "}
                  {formatDateTime(answer.sourceQuote.recordedAt, zone)}
                  {answer.fact?.eventTime === undefined &&
                    " · date not certain"}
                </p>
              )}
              {answer.status === "ambiguous" && answer.candidates && (
                <div className="row wrap" role="group" aria-label="Choose one">
                  {answer.candidates.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="secondary"
                      onClick={() => ask(asked, c.id)}
                    >
                      {c.displayName}
                    </button>
                  ))}
                </div>
              )}
              <div className="row wrap">
                <SpeakButton
                  id="answer"
                  text={spokenAnswer}
                  label="Hear again"
                />
              </div>
              {older.length > 0 && (
                <details className="source">
                  <summary>
                    <Icon name="clock" size={20} /> Older notes about this (
                    {older.length})
                    <Icon
                      name="chevronDown"
                      size={20}
                      className="chev-d"
                      style={{ marginLeft: "auto" }}
                    />
                  </summary>
                  <div className="src-body">
                    {older.map((f) => {
                      const e = entries.find((x) => x.id === f.sourceEntryId);
                      return (
                        <p key={f.id}>
                          {f.value}
                          {e && (
                            <span className="muted small">
                              {" "}
                              — “{e.originalText}”,{" "}
                              {formatDateTime(e.recordedAt, zone)}
                            </span>
                          )}
                        </p>
                      );
                    })}
                  </div>
                </details>
              )}
            </section>
          )}
        </div>
        <div>
          {answer && !busy && results.length > 0 && (
            <>
              <p className="muted" style={{ fontWeight: 650 }}>
                {results.length} {results.length === 1 ? "note" : "notes"}
              </p>
              <ol className="timeline">
                {results.map((e) => (
                  <li
                    key={e.id}
                    className={`tl-day ${dayKey(whenOf(e), zone) === dayKey(new Date().toISOString(), zone) ? "today" : ""}`}
                  >
                    <span className="tl-date">{dayLabel(whenOf(e), zone)}</span>
                    <Result
                      e={e}
                      isSource={e.id === answer.fact?.sourceEntryId}
                    />
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      </div>
    </>
  );
}

function Result({ e, isSource }: { e: DiaryEntry; isSource: boolean }) {
  const { mediaById, zone, go } = useDiarist();
  const m = mediaById.get(e.id);
  const photo = useObjectUrl(m?.photo);
  const kinds = [
    e.inputMode === "voice" ? "voice" : "note",
    m?.photo ? "photo" : null,
  ]
    .filter(Boolean)
    .join(" and ");
  return (
    <div className="stack-sm" style={{ marginBottom: "0.6rem" }}>
      <button
        type="button"
        className="entry-card"
        style={{ marginBottom: 0 }}
        onClick={() => go({ name: "entry", id: e.id })}
      >
        {photo ? (
          <img className="thumb" src={photo} alt="" />
        ) : (
          <span className="thumb">
            <Icon name={m?.audio ? "mic" : "text"} size={26} />
          </span>
        )}
        <span className="body">
          <span className="snippet">{e.originalText}</span>
          {isSource && <span className="badge">Answer came from here</span>}
        </span>
        <Icon name="chevron" className="chev" />
      </button>
      {m?.audio && (
        <AudioPill blob={m.audio} peaks={m.peaks} durationMs={m.durationMs} />
      )}
      <details className="source">
        <summary>
          Source: {kinds}
          <Icon
            name="chevronDown"
            size={20}
            className="chev-d"
            style={{ marginLeft: "auto" }}
          />
        </summary>
        <div className="src-body">
          <blockquote>“{e.originalText}”</blockquote>
          <p className="small muted">
            {e.inputMode === "voice" ? "You said this" : "You wrote this"} on{" "}
            {formatDateTime(e.recordedAt, zone)}. Kept only on this device.
          </p>
        </div>
      </details>
    </div>
  );
}
