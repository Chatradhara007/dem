// Three caregiver panels. Reads are live Firestore listeners; every write goes through the Anchor API (FastAPI).
import { useEffect, useMemo, useState } from "react";
import type { CheckInPreference, Occurrence, Proposal, SharedMemory, Task } from "@contracts";
import { friendlyError } from "../services/errors";
import { DEFAULT_ZONE, formatDate, formatDateTime, formatTime12, newId } from "../services/time";
import { useApp } from "./context";
import { useCollection, useDiarist } from "./hooks";

const PHOTOS = [
  { url: "", label: "No photo" },
  { url: "/photos/anya.svg", label: "Anya (illustration)" },
  { url: "/photos/home.svg", label: "Home (illustration)" },
];

const STATUS_TEXT: Record<SharedMemory["approvalStatus"], string> = {
  proposed: "Waiting for approval",
  approved: "Approved",
  rejected: "Not approved",
  revised: "Changed — waiting for approval",
  revoked: "Withdrawn",
};

// ---------------- Approved Memory Library ----------------
export function MemoryLibrary() {
  const { backend, user } = useApp();
  const diarist = useDiarist();
  const rows = useCollection<SharedMemory>("sharedMemories");
  const [category, setCategory] = useState<SharedMemory["category"]>("person");
  const [value, setValue] = useState("");
  const [photo, setPhoto] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [filter, setFilter] = useState<"all" | "approved" | "waiting">("all");

  const sorted = useMemo(() => {
    const list = [...(rows ?? [])].sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
    if (filter === "approved") return list.filter((m) => m.approvalStatus === "approved");
    if (filter === "waiting") return list.filter((m) => m.approvalStatus === "proposed" || m.approvalStatus === "revised");
    return list;
  }, [rows, filter]);

  async function run(id: string, fn: () => Promise<unknown>) {
    setBusyId(id);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function propose() {
    if (!diarist || !value.trim()) return;
    await run("new", () =>
      backend.api.proposeMemory(backend.circleId, {
        id: newId("mem"),
        category,
        value: value.trim(),
        recipientId: diarist.uid,
        photoUrl: photo || undefined,
      }),
    );
    setValue("");
    setPhoto("");
  }

  return (
    <section className="card stack" aria-labelledby="lib-title">
      <h2 id="lib-title">Family memory library</h2>
      <p className="muted small">Memories reach {diarist?.displayName ?? "the diarist"}'s phone only after they approve them.</p>

      {user.role === "contributor" && (
        <form
          className="stack sub-card"
          onSubmit={(e) => {
            e.preventDefault();
            propose();
          }}
        >
          <label>
            Type
            <select value={category} onChange={(e) => setCategory(e.target.value as SharedMemory["category"])}>
              <option value="person">Person</option>
              <option value="place">Place</option>
              <option value="routine">Routine</option>
              <option value="family">Family</option>
            </select>
          </label>
          <label>
            Memory
            <textarea rows={2} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Anya is your granddaughter. She calls on Sundays." />
          </label>
          <label>
            Photo
            <select value={photo} onChange={(e) => setPhoto(e.target.value)}>
              {PHOTOS.map((p) => (
                <option key={p.url} value={p.url}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          {value.trim() && (
            <div className="preview" aria-live="polite">
              <p className="small muted">{diarist?.displayName ?? "The diarist"} will see:</p>
              <div className="memory">
                {photo && <img src={photo} alt="" width={56} height={56} />}
                <div>
                  <p>{value.trim()}</p>
                  <p className="small muted">{user.displayName} added this family memory</p>
                </div>
              </div>
            </div>
          )}
          <button type="submit" disabled={!value.trim() || !diarist || busyId === "new"}>
            {busyId === "new" ? "Sending…" : "Send for approval"}
          </button>
        </form>
      )}

      <div className="row wrap" role="group" aria-label="Filter memories">
        {(["all", "approved", "waiting"] as const).map((f) => (
          <button key={f} type="button" className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f === "all" ? "All" : f === "approved" ? "Approved" : "Waiting"}
          </button>
        ))}
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {rows === null ? (
        <p className="muted">Loading…</p>
      ) : sorted.length === 0 ? (
        <p className="muted">No memories here yet.</p>
      ) : (
        <ul className="plain stack">
          {sorted.map((m) => {
            const waiting = m.approvalStatus === "proposed" || m.approvalStatus === "revised";
            return (
              <li key={m.id} className="memory">
                {m.photoUrl && <img src={m.photoUrl} alt="" width={56} height={56} />}
                <div className="grow stack-sm">
                  {editing?.id === m.id ? (
                    <textarea rows={2} value={editing.text} onChange={(e) => setEditing({ id: m.id, text: e.target.value })} aria-label="Changed memory" />
                  ) : (
                    <p>{m.value}</p>
                  )}
                  <p className="small muted">
                    {m.authorName} added this family memory{m.updatedAt ? ` · ${formatDateTime(m.updatedAt)}` : ""}
                  </p>
                  <div className="row wrap">
                    <span className={`pill pill-${m.approvalStatus}`}>{STATUS_TEXT[m.approvalStatus]}</span>
                    {user.role === "diarist" && waiting && (
                      <>
                        <button
                          type="button"
                          className="secondary"
                          disabled={busyId === m.id}
                          onClick={() => run(m.id, () => backend.api.updateMemory(backend.circleId, m.id, { action: "approve", baseRevision: m.revision }))}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="ghost"
                          disabled={busyId === m.id}
                          onClick={() => run(m.id, () => backend.api.updateMemory(backend.circleId, m.id, { action: "reject", baseRevision: m.revision }))}
                        >
                          Not now
                        </button>
                      </>
                    )}
                    {user.role === "contributor" && m.authorId === user.uid && (
                      <>
                        {(m.approvalStatus === "rejected" || m.approvalStatus === "proposed") &&
                          (editing?.id === m.id ? (
                            <button
                              type="button"
                              className="secondary"
                              disabled={busyId === m.id || !editing.text.trim()}
                              onClick={async () => {
                                await run(m.id, () =>
                                  backend.api.updateMemory(backend.circleId, m.id, { action: "revise", baseRevision: m.revision, value: editing.text }),
                                );
                                setEditing(null);
                              }}
                            >
                              Send changes
                            </button>
                          ) : (
                            <button type="button" className="ghost" onClick={() => setEditing({ id: m.id, text: m.value })}>
                              Change
                            </button>
                          ))}
                        {m.approvalStatus !== "revoked" && m.approvalStatus !== "rejected" && (
                          <button
                            type="button"
                            className="ghost danger"
                            disabled={busyId === m.id}
                            onClick={() => {
                              if (window.confirm("Withdraw this memory? It will be removed from the phone at the next sync.")) {
                                run(m.id, () => backend.api.updateMemory(backend.circleId, m.id, { action: "revoke", baseRevision: m.revision }));
                              }
                            }}
                          >
                            Withdraw
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ---------------- Check-in preferences ----------------
export function CheckInPrefs() {
  const { backend, user } = useApp();
  const diarist = useDiarist();
  const [pref, setPref] = useState<CheckInPreference | null | undefined>(undefined);
  const [dirty, setDirty] = useState(false);
  const [mode, setMode] = useState<"fixed" | "interval">("fixed");
  const [times, setTimes] = useState<string[]>(["10:00", "17:00"]);
  const [interval, setIntervalMin] = useState(180);
  const [quietStart, setQuietStart] = useState("21:00");
  const [quietEnd, setQuietEnd] = useState("07:00");
  const [enabled, setEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (!diarist) return;
    return backend.live.watchPreference<CheckInPreference>(backend.circleId, diarist.uid, setPref);
  }, [backend, diarist]);

  // Load server values into the form unless the user is mid-edit.
  useEffect(() => {
    if (!pref || dirty) return;
    setMode(pref.mode);
    setTimes(pref.times?.length ? pref.times : ["10:00"]);
    setIntervalMin(pref.intervalMinutes ?? 180);
    setQuietStart(pref.quietHours.start);
    setQuietEnd(pref.quietHours.end);
    setEnabled(pref.enabled);
  }, [pref, dirty]);

  const edit = <T,>(fn: (v: T) => void) => (v: T) => {
    setDirty(true);
    setMsg(null);
    fn(v);
  };

  async function save() {
    if (!diarist) return;
    setBusy(true);
    setMsg(null);
    try {
      await backend.api.putPreference(backend.circleId, diarist.uid, {
        recipientId: diarist.uid,
        mode,
        times: mode === "fixed" ? [...new Set(times.filter(Boolean))].sort() : undefined,
        intervalMinutes: mode === "interval" ? interval : undefined,
        quietHours: { start: quietStart, end: quietEnd },
        zone: pref?.zone ?? DEFAULT_ZONE,
        enabled,
        baseRevision: pref?.revision ?? 0,
      });
      setDirty(false);
      setMsg({ kind: "ok", text: `Saved. ${diarist.displayName}'s phone updates its check-ins at the next sync.` });
    } catch (err) {
      setDirty(false); // show the latest server values
      setMsg({ kind: "err", text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  const summary = !enabled
    ? "Check-ins are paused."
    : mode === "fixed"
      ? `Asks “Would you like to save a memory?” at ${times.filter(Boolean).sort().map(formatTime12).join(" and ")}`
      : `Asks “Would you like to save a memory?” every ${Math.round(interval / 60 * 10) / 10} hours`;

  return (
    <section className="card stack" aria-labelledby="prefs-title">
      <h2 id="prefs-title">Check-in reminders</h2>
      <p className="muted small">
        The phone shows “Anchor: Would you like to save a memory?” on the lock screen — no personal details.
      </p>
      {pref === undefined ? (
        <p className="muted">Loading…</p>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <label className="checkbox">
            <input type="checkbox" checked={enabled} onChange={(e) => edit(setEnabled)(e.target.checked)} />
            Check-ins on
          </label>
          <fieldset disabled={!enabled}>
            <legend>How often</legend>
            <div className="row wrap">
              <label className="radio">
                <input type="radio" name="mode" checked={mode === "fixed"} onChange={() => edit(setMode)("fixed")} />
                At set times
              </label>
              <label className="radio">
                <input type="radio" name="mode" checked={mode === "interval"} onChange={() => edit(setMode)("interval")} />
                Every few hours
              </label>
            </div>
            {mode === "fixed" ? (
              <div className="stack-sm">
                {times.map((t, i) => (
                  <div key={i} className="row">
                    <label>
                      <span className="sr-only">Check-in time {i + 1}</span>
                      <input type="time" value={t} onChange={(e) => edit(setTimes)(times.map((x, j) => (j === i ? e.target.value : x)))} />
                    </label>
                    {times.length > 1 && (
                      <button type="button" className="ghost" onClick={() => edit(setTimes)(times.filter((_, j) => j !== i))}>
                        Remove
                      </button>
                    )}
                  </div>
                ))}
                {times.length < 4 && (
                  <button type="button" className="ghost" onClick={() => edit(setTimes)([...times, "14:00"])}>
                    Add a time
                  </button>
                )}
              </div>
            ) : (
              <label>
                Every
                <select value={interval} onChange={(e) => edit(setIntervalMin)(Number(e.target.value))}>
                  {[120, 180, 240, 360].map((m) => (
                    <option key={m} value={m}>
                      {m / 60} hours
                    </option>
                  ))}
                </select>
              </label>
            )}
          </fieldset>
          <fieldset disabled={!enabled}>
            <legend>Quiet hours (no check-ins)</legend>
            <div className="row wrap">
              <label>
                From
                <input type="time" value={quietStart} onChange={(e) => edit(setQuietStart)(e.target.value)} />
              </label>
              <label>
                To
                <input type="time" value={quietEnd} onChange={(e) => edit(setQuietEnd)(e.target.value)} />
              </label>
            </div>
          </fieldset>
          <p className="review" aria-live="polite">
            {summary}
            {enabled && `, never between ${formatTime12(quietStart)} and ${formatTime12(quietEnd)}`}. ({pref?.zone ?? DEFAULT_ZONE})
          </p>
          {msg && (
            <p className={msg.kind === "ok" ? "success" : "error"} role={msg.kind === "ok" ? "status" : "alert"}>
              {msg.text}
            </p>
          )}
          <div className="row">
            <button type="submit" disabled={!dirty || busy || !diarist || user.role === null}>
              {busy ? "Saving…" : "Save"}
            </button>
            {pref && <span className="small muted">Version {pref.revision}</span>}
          </div>
        </form>
      )}
    </section>
  );
}

// ---------------- Shared plans ----------------
function planStatus(p: Proposal, occ: Occurrence | undefined, who: string): { text: string; cls: string } {
  if (p.status === "pending") return { text: `Waiting for ${who}`, cls: "pill-proposed" };
  if (p.status === "rejected") return { text: `${who} declined`, cls: "pill-rejected" };
  if (!occ) return { text: "Accepted", cls: "pill-approved" };
  switch (occ.status) {
    case "done":
      return { text: `Done${occ.doneAt ? ` · ${formatDateTime(occ.doneAt)}` : ""}`, cls: "pill-done" };
    case "acknowledged":
      return { text: "Seen on phone", cls: "pill-approved" };
    case "snoozed":
      return { text: `Snoozed${occ.snoozeUntil ? ` until ${formatDateTime(occ.snoozeUntil)}` : ""}`, cls: "pill-revised" };
    default:
      return { text: "Accepted · reminder set", cls: "pill-approved" };
  }
}

export function SharedPlans() {
  const { backend } = useApp();
  const diarist = useDiarist();
  const proposals = useCollection<Proposal>("proposals");
  const tasks = useCollection<Task>("tasks");
  const occurrences = useCollection<Occurrence>("occurrences");
  const [busy, setBusy] = useState<string | null>(null);
  const who = diarist?.displayName ?? "the diarist";

  const rows = useMemo(
    () =>
      [...(proposals ?? [])]
        .sort((a, b) => `${a.startDate}${a.scheduledTime}`.localeCompare(`${b.startDate}${b.scheduledTime}`))
        .map((p) => {
          const task = tasks?.find((t) => taskMatches(t, p));
          const occ = task ? occurrences?.find((o) => o.taskId === task.id) : undefined;
          return { p, occ };
        }),
    [proposals, tasks, occurrences],
  );

  async function fixture(id: string, fn: () => Promise<void>) {
    setBusy(id);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card stack" aria-labelledby="plans-title">
      <h2 id="plans-title">Shared plans</h2>
      <p className="muted small">Updates appear here as soon as {who} responds on the phone. A plan that isn't answered stays planned — it is not a warning.</p>
      {proposals === null ? (
        <p className="muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="muted">No plans yet. Use “Family message” to propose a visit.</p>
      ) : (
        <ul className="plain stack">
          {rows.map(({ p, occ }) => {
            const s = planStatus(p, occ, who);
            return (
              <li key={p.id} className="plan">
                <div className="grow">
                  <p>
                    <strong>{p.title}</strong>
                  </p>
                  <p className="small">
                    {formatDate(p.startDate)} at {formatTime12(p.scheduledTime)} <span className="muted">({p.zone})</span>
                  </p>
                  {sourceText(p.source) && <p className="small muted">From the message: “{sourceText(p.source)}”</p>}
                </div>
                <span className={`pill ${s.cls}`} aria-live="polite">
                  {s.text}
                </span>
                {backend.fixtures && (
                  <div className="row wrap fixture-controls" role="group" aria-label="Fixture controls">
                    {p.status === "pending" && (
                      <button
                        type="button"
                        className="ghost small"
                        disabled={busy === p.id}
                        onClick={() => fixture(p.id, () => backend.fixtures!.simulateDiaristAccept(backend.circleId, p.id))}
                      >
                        Fixture: {who} accepts
                      </button>
                    )}
                    {occ && occ.status !== "done" && (
                      <button
                        type="button"
                        className="ghost small"
                        disabled={busy === occ.id}
                        onClick={() => fixture(occ.id, () => backend.fixtures!.simulateOccurrence(backend.circleId, occ.id, "done"))}
                      >
                        Fixture: mark Done
                      </button>
                    )}
                    {occ && occ.status === "done" && (
                      <button
                        type="button"
                        className="ghost small"
                        disabled={busy === occ.id}
                        onClick={() => fixture(occ.id, () => backend.fixtures!.simulateOccurrence(backend.circleId, occ.id, "undo"))}
                      >
                        Fixture: Undo
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function CaregiverWorkspace() {
  const diarist = useDiarist();
  return (
    <section aria-labelledby="ws-title" className="stack-lg">
      <div>
        <h1 id="ws-title">Caregiver workspace{diarist ? ` — for ${diarist.displayName}` : ""}</h1>
        <p className="muted">Everything here is shared with the family circle. Private diary notes never appear here.</p>
      </div>
      <div className="grid-3">
        <MemoryLibrary />
        <CheckInPrefs />
        <SharedPlans />
      </div>
    </section>
  );
}

function sourceText(src: string): string {
  return !src || src === "manual" || src === "family-message" ? "" : src;
}

/** FastAPI's task doc has no proposalId field; it copies the proposal's title, date, time and recipient. */
function taskMatches(t: Task, p: Proposal): boolean {
  const pid = (t as Task & { proposalId?: string }).proposalId;
  if (pid) return pid === p.id;
  return t.recipientId === p.recipientId && t.title === p.title && t.startDate === p.startDate && t.scheduledTime === p.scheduledTime;
}
