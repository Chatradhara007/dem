// Today: date first, what's next, two big actions, then the small helpers.
import { useEffect, useState } from "react";
import type { SharedMemory } from "@shared/contracts/types";
import { friendlyError } from "../../services/errors";
import { formatTime12 } from "../../services/time";
import { partOfDay, relativeDay } from "../../speech/recite";
import { useApp } from "../context";
import { Icon } from "../icons";
import { DayBlocks, iconFor, useDay } from "./MyDay";
import { SpeakButton } from "./parts";
import { dayLabel, useDiarist, whenOf } from "./store";

export default function Home() {
  const { user } = useApp();
  const { zone, go, openCapture, entries, pendingMemories } = useDiarist();
  const { next, visits, recap } = useDay();
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 20_000);
    return () => clearInterval(t);
  }, []);

  const pod = partOfDay(zone, now);
  const visit = visits[0];
  const recent = entries.slice(0, 3);

  return (
    <>
      <div className={`home-hero ${visit || next ? "has-card" : ""}`}>
        <header className="greeting">
          <p className="hello">
            <Icon
              name={pod === "night" || pod === "evening" ? "moon" : "sun"}
              size={20}
            />
            Good {pod === "night" ? "evening" : pod}, {user.displayName}
          </p>
          <p className="date">
            {now.toLocaleDateString("en-GB", {
              weekday: "long",
              day: "numeric",
              month: "long",
              timeZone: zone,
            })}
          </p>
          <p className="clock">
            {now.toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit",
              timeZone: zone,
            })}
          </p>
        </header>

        {visit ? (
          <button
            type="button"
            className="next-card"
            onClick={() => go({ name: "day" })}
          >
            <span className="ic">
              <Icon name="people" size={28} />
            </span>
            <span>
              <span className="label">
                {visit.status === "accepted" ? "Next visit" : "Visit suggested"}
              </span>
              <span className="what" style={{ display: "block" }}>
                {visit.title}
              </span>
              <span className="when">
                {relativeDay(visit.startDate, zone).replace(/^on /, "")},{" "}
                {formatTime12(visit.scheduledTime)}
              </span>
            </span>
            <Icon name="chevron" className="go" />
          </button>
        ) : next ? (
          <button
            type="button"
            className="next-card"
            onClick={() => go({ name: "day" })}
          >
            <span className="ic">
              <Icon name={iconFor(next)} size={28} />
            </span>
            <span>
              <span className="label">Next up</span>
              <span className="what" style={{ display: "block" }}>
                {next.title}
              </span>
              <span className="when">{formatTime12(next.time)}</span>
            </span>
            <Icon name="chevron" className="go" />
          </button>
        ) : null}
      </div>

      <div className="home-actions">
        <div className="tiles">
          <button
            type="button"
            className="tile primary"
            onClick={() => openCapture()}
          >
            <span className="tile-ic">
              <Icon name="plus" size={30} />
            </span>
            <span>
              Save a memory
              <small>Type, speak or photo</small>
            </span>
          </button>
          <button
            type="button"
            className="tile"
            onClick={() => go({ name: "find" })}
          >
            <span className="tile-ic">
              <Icon name="search" size={28} />
            </span>
            <span>
              Find a memory
              <small>Ask a question</small>
            </span>
          </button>
        </div>

        <div className="mini-tiles">
          <button
            type="button"
            className="tile"
            onClick={() => go({ name: "day" })}
          >
            <span className="tile-ic">
              <Icon name="calendar" />
            </span>
            My day
          </button>
          <button
            type="button"
            className="tile"
            onClick={() => go({ name: "family" })}
          >
            <span className="tile-ic">
              <Icon name="phone" />
            </span>
            Call family
          </button>
          <button
            type="button"
            className="tile"
            onClick={() => go({ name: "help" })}
          >
            <span className="tile-ic">
              <Icon name="help" />
            </span>
            Help me
          </button>
        </div>
      </div>

      <div className="split">
        <section className="stack-sm">
          <div className="section-head">
            <h2>Today’s plan</h2>
            <button
              type="button"
              className="ghost small"
              onClick={() => go({ name: "day" })}
            >
              Open My day
            </button>
          </div>
          <div className="recite-bar">
            <span className="txt">
              Hear about my day
              <small>Date, what’s next and today’s notes</small>
            </span>
            <SpeakButton id="home-recap" text={recap} label="Play" />
          </div>

          <DayBlocks compact />
        </section>

        <section className="stack-sm">
          {pendingMemories.length > 0 && <FamilyAsks items={pendingMemories} />}

          {recent.length > 0 && (
            <>
              <div
                className="section-head"
                style={{ marginTop: pendingMemories.length ? "0.8rem" : 0 }}
              >
                <h2>Recent memories</h2>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => go({ name: "diary" })}
                >
                  See all
                </button>
              </div>
              {recent.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  className="entry-card"
                  onClick={() => go({ name: "entry", id: e.id })}
                >
                  <span className="body">
                    <span className="snippet">{e.originalText}</span>
                    <span className="meta">{dayLabel(whenOf(e), zone)}</span>
                  </span>
                  <Icon name="chevron" className="chev" />
                </button>
              ))}
            </>
          )}
          {recent.length === 0 && pendingMemories.length === 0 && (
            <div className="recite-bar">
              <span className="txt">
                No memories yet
                <small>
                  Tap “Save a memory” to write, say or photograph something.
                </small>
              </span>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

/** Family suggested something for the shared memory book; the diarist decides. */
function FamilyAsks({ items }: { items: SharedMemory[] }) {
  const { backend } = useApp();
  const { toast } = useDiarist();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(m: SharedMemory, action: "approve" | "reject") {
    setBusy(m.id);
    setError(null);
    try {
      await backend.api.updateMemory(backend.circleId, m.id, {
        action,
        baseRevision: m.revision,
      });
      toast(
        action === "approve"
          ? "Added to your memory book."
          : "Okay, not added.",
      );
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="section-head" style={{ marginTop: 0 }}>
        <h2>From your family</h2>
      </div>
      {items.map((m) => (
        <div key={m.id} className="family-ask">
          <div className="who">
            {m.photoUrl ? (
              <img className="avatar" src={m.photoUrl} alt="" />
            ) : (
              <span className="avatar">{m.authorName[0]}</span>
            )}
            <span>
              <strong>{m.authorName}</strong> wants to add:
              <br />
              <span style={{ fontSize: "1.1rem" }}>{m.value}</span>
            </span>
          </div>
          <div className="row">
            <SpeakButton
              id={`ask-${m.id}`}
              text={`${m.authorName} wants to add this to your memory book. ${m.value}`}
              label="Hear it"
              className="secondary"
            />
          </div>
          <div className="action-bar">
            <button
              type="button"
              className="secondary"
              disabled={busy === m.id}
              onClick={() => decide(m, "reject")}
            >
              Not now
            </button>
            <button
              type="button"
              disabled={busy === m.id}
              onClick={() => decide(m, "approve")}
            >
              <Icon name="check" /> Yes, add it
            </button>
          </div>
        </div>
      ))}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
