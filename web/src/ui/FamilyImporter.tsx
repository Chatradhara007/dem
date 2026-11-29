// Hybrid demo: the same approved fictional message runs on Gemini Nano (ON_DEVICE) when Chrome has it,
// and falls back to cloud Gemini (IN_CLOUD) when it doesn't. Vague times stay blank until a person fills them.
import { useMemo, useState } from "react";
import seed from "@shared/fixtures/seedData.json";
import type { FamilyVisitDraft, InferenceSource } from "@shared/contracts/types";
import type { Source } from "../services";
import { friendlyError } from "../services/errors";
import { browserZone, DEFAULT_ZONE, formatDate, formatTime12, newId, suggestDateFromPhrase, todayInZone } from "../services/time";
import { useApp } from "./context";
import { useDiarist } from "./hooks";
import SourceBadge from "./SourceBadge";

const MESSAGES = [
  { id: "vague", label: "Vague time (main demo)", text: seed.familyMessage },
  { id: "exact", label: "Exact time", text: "Coming over on Saturday at 4 pm with the kids. Love, Anya" },
];

/** "4 pm" / "4:30pm" / "16:00" -> "16:00". Returns "" when there is no exact clock time. */
export function clockFromPhrase(phrase?: string): string {
  if (!phrase) return "";
  const ampm = phrase.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (ampm) {
    let h = Number(ampm[1]) % 12;
    if (ampm[3].toLowerCase() === "pm") h += 12;
    return `${String(h).padStart(2, "0")}:${ampm[2] ?? "00"}`;
  }
  const h24 = phrase.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  return h24 ? `${h24[1].padStart(2, "0")}:${h24[2]}` : "";
}

const ZONES = Array.from(new Set([DEFAULT_ZONE, browserZone(), "UTC", "Europe/London", "America/New_York", "America/Los_Angeles"]));

export default function FamilyImporter() {
  const { backend, user } = useApp();
  const diarist = useDiarist();
  const [messageId, setMessageId] = useState(MESSAGES[0].id);
  const message = MESSAGES.find((m) => m.id === messageId)!.text;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<FamilyVisitDraft | null>(null);
  const [source, setSource] = useState<Source | null>(null);

  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [zone, setZone] = useState(DEFAULT_ZONE);
  const [sent, setSent] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const suggested = useMemo(() => (draft ? suggestDateFromPhrase(draft.dayOrDatePhrase, zone) : null), [draft, zone]);
  const canSubmit = user.role === "contributor" && !!diarist && !!title.trim() && !!date && !!time && !!zone;

  async function readMessage() {
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      const { draft, source } = await backend.ai.draftFamilyVisit(message, todayInZone(zone), zone);
      setDraft(draft);
      setSource(source);
      setTitle(draft.proposedVisitTitle || `${draft.personName || "Family"} visits`);
      // Never fill a time the message didn't state exactly. Date stays blank until a person confirms it.
      setTime(draft.isTimeUnresolved ? "" : clockFromPhrase(draft.timePhrase));
      setDate("");
    } catch (err) {
      setError(
        `The message couldn't be read (${(err as Error).message || "unknown error"}). You can still fill the visit in by hand below.`,
      );
      setDraft({ personName: "", proposedVisitTitle: "", dayOrDatePhrase: "", isTimeUnresolved: true });
      setSource(null);
      setTitle("Family visit");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!canSubmit || !diarist) return;
    setSubmitting(true);
    setError(null);
    try {
      const inferenceSource = source === "ON_DEVICE" || source === "IN_CLOUD" ? (source as InferenceSource) : undefined;
      await backend.api.proposeVisit(backend.circleId, {
        id: newId("prop"),
        title: title.trim(),
        startDate: date,
        scheduledTime: time,
        zone,
        recipientId: diarist.uid,
        source: { kind: "family-message", originalText: message, inferenceSource },
      });
      setSent(`Sent to ${diarist.displayName}. It shows as “Waiting for ${diarist.displayName}” until she accepts on her phone.`);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="importer-title" className="stack-lg">
      <div>
        <h1 id="importer-title">Turn a family message into a visit</h1>
        <p className="muted">
          The message is read by Gemini Nano on this computer when it's ready, and by cloud Gemini when it isn't. Only this
          approved fictional message is sent to the cloud — never diary notes.
        </p>
      </div>

      <div className="card stack">
        <fieldset>
          <legend>Approved fictional message</legend>
          <div className="row wrap">
            {MESSAGES.map((m) => (
              <label key={m.id} className="radio">
                <input type="radio" name="msg" value={m.id} checked={messageId === m.id} onChange={() => setMessageId(m.id)} />
                {m.label}
              </label>
            ))}
          </div>
        </fieldset>
        <blockquote className="message" aria-label="Exact message text">
          {message}
        </blockquote>
        <div className="row">
          <button type="button" onClick={readMessage} disabled={busy}>
            {busy ? "Reading…" : draft ? "Read again" : "Read message"}
          </button>
          {source && <SourceBadge source={source} />}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>

      {draft && (
        <div className="grid-2">
          <div className="card stack" aria-labelledby="found-title">
            <h2 id="found-title">What the message says</h2>
            <dl className="facts">
              <dt>From</dt>
              <dd>{draft.personName || "—"}</dd>
              <dt>Day</dt>
              <dd>{draft.dayOrDatePhrase || "not stated"}</dd>
              <dt>Time</dt>
              <dd>
                {draft.timePhrase || "not stated"}
                {draft.isTimeUnresolved && <span className="badge badge-warn">Not exact — needs a time</span>}
              </dd>
            </dl>
          </div>

          <form
            className="card stack"
            aria-labelledby="confirm-title"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <h2 id="confirm-title">Confirm the visit</h2>
            <label>
              Title
              <input value={title} onChange={(e) => setTitle(e.target.value)} required />
            </label>
            <label>
              Date
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required aria-describedby="date-help" />
            </label>
            {suggested && !date && (
              <p id="date-help" className="small">
                “{draft.dayOrDatePhrase}” could mean {formatDate(suggested)}.{" "}
                <button type="button" className="link" onClick={() => setDate(suggested)}>
                  Use this date
                </button>
              </p>
            )}
            <label>
              Exact time
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required aria-describedby="time-help" />
            </label>
            {draft.isTimeUnresolved && (
              <p id="time-help" className="small muted">
                The message didn't give an exact time{draft.timePhrase ? ` (“${draft.timePhrase}”)` : ""}. Ask Anya, then enter it here.
              </p>
            )}
            <label>
              Time zone
              <select value={zone} onChange={(e) => setZone(e.target.value)}>
                {ZONES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </label>

            {date && time && (
              <p className="review" aria-live="polite">
                {diarist?.displayName ?? "The diarist"} will see: <strong>{title || "Visit"}</strong> — {formatDate(date)} at {formatTime12(time)} ({zone})
              </p>
            )}

            {user.role !== "contributor" && <p className="muted small">Only family contributors can send visit proposals.</p>}
            {sent ? (
              <p className="success" role="status">
                {sent}
              </p>
            ) : (
              <button type="submit" disabled={!canSubmit || submitting}>
                {submitting ? "Sending…" : `Send to ${diarist?.displayName ?? "diarist"}`}
              </button>
            )}
          </form>
        </div>
      )}
    </section>
  );
}
