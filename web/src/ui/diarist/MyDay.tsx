// My day: today's plan as time blocks, with a big "Next up" card (Done / Later).
import { useCallback, useEffect, useState } from "react";
import {
  addRoutineItem,
  buildDay,
  loadRoutine,
  loadStates,
  nextUp,
  nowMinutes,
  removeRoutineItem,
  setItemState,
  toMinutes,
  upcomingVisits,
  type DayItem,
  type ItemState,
  type RoutineItem,
} from "../../services/dayPlan";
import { formatTime12, todayInZone } from "../../services/time";
import { dayRecap, longDate } from "../../speech/recite";
import { useApp } from "../context";
import { Icon, type IconName } from "../icons";
import { SpeakButton } from "./parts";
import { useDiarist } from "./store";

const EVENT = "anchor-day-changed";

/** Today's items + Done/Later state, kept in sync across screens. */
export function useDay() {
  const { user } = useApp();
  const { zone, pref, proposals, entries } = useDiarist();
  const [routine, setRoutine] = useState<RoutineItem[]>(() =>
    loadRoutine(user.uid),
  );
  const [date, setDate] = useState(() => todayInZone(zone));
  const [states, setStates] = useState<Record<string, ItemState>>(() =>
    loadStates(user.uid, todayInZone(zone)),
  );
  const [, tick] = useState(0);

  useEffect(() => {
    const sync = () => {
      const d = todayInZone(zone);
      setDate(d);
      setRoutine(loadRoutine(user.uid));
      setStates(loadStates(user.uid, d));
    };
    sync();
    window.addEventListener(EVENT, sync);
    const t = setInterval(() => {
      sync();
      tick((n) => n + 1);
    }, 30_000);
    return () => {
      window.removeEventListener(EVENT, sync);
      clearInterval(t);
    };
  }, [user.uid, zone]);

  const items = buildDay({ uid: user.uid, zone, routine, pref, proposals });
  const visits = upcomingVisits(proposals, user.uid, zone);
  const next = nextUp(items, states, zone);
  const today = date;
  const todaysEntries = entries.filter(
    (e) => todayInZone(zone, new Date(e.recordedAt)) === today,
  );

  const mark = useCallback(
    (id: string, s: ItemState | null) => {
      setStates(setItemState(user.uid, todayInZone(zone), id, s));
      window.dispatchEvent(new Event(EVENT));
    },
    [user.uid, zone],
  );
  const add = (time: string, title: string) => {
    setRoutine(addRoutineItem(user.uid, time, title));
    window.dispatchEvent(new Event(EVENT));
  };
  const remove = (id: string) => {
    setRoutine(removeRoutineItem(user.uid, id));
    window.dispatchEvent(new Event(EVENT));
  };
  const recap = () =>
    dayRecap({
      name: user.displayName,
      zone,
      items,
      states,
      visits,
      todaysEntries,
    });

  return {
    items,
    states,
    next,
    visits,
    mark,
    add,
    remove,
    recap,
    todaysEntries,
  };
}

export function laterBy(minutes = 30): ItemState {
  return {
    status: "later",
    until: new Date(Date.now() + minutes * 60_000).toISOString(),
  };
}

/** Today's plan as time blocks. `compact` = preview on Today (no editing). */
export function DayBlocks({
  compact = false,
  editing = false,
}: {
  compact?: boolean;
  editing?: boolean;
}) {
  const { zone } = useDiarist();
  const { items, states, next, mark, remove } = useDay();
  const now = nowMinutes(zone);
  // On Today, show only what is still ahead (max 4).
  const shown = compact
    ? items
        .filter(
          (it) =>
            states[it.id]?.status !== "done" &&
            (toMinutes(it.time) >= now - 30 || it.id === next?.id),
        )
        .slice(0, 4)
    : items;
  if (compact && shown.length === 0)
    return (
      <div className="recite-bar">
        <span className="txt">
          Nothing else planned today
          <small>You can rest, or save a memory about your day.</small>
        </span>
      </div>
    );
  return (
    <ul
      className={`blocks ${compact ? "compact" : ""}`}
      aria-label="Today's plan"
    >
      {shown.map((it) => {
        const st = states[it.id];
        const done = st?.status === "done";
        const current = !done && next?.id === it.id;
        const past = !done && toMinutes(it.time) < now - 30 && !current;
        return (
          <li
            key={it.id}
            className={`block ${current ? "current" : ""} ${done ? "done" : ""}`}
          >
            <span className="time">{formatTime12(it.time)}</span>
            <span className="bi">
              <Icon name={iconFor(it)} />
            </span>
            <span className="bt">
              {it.title}
              <small>
                {done
                  ? "Done"
                  : past
                    ? "Earlier"
                    : (it.detail ?? (it.kind === "routine" ? "Every day" : ""))}
              </small>
            </span>
            <span className="row">
              <button
                type="button"
                className="tick"
                aria-pressed={done}
                aria-label={
                  done ? `Mark ${it.title} not done` : `Mark ${it.title} done`
                }
                onClick={() => mark(it.id, done ? null : { status: "done" })}
              >
                <Icon name="check" size={20} />
              </button>
              {it.kind === "routine" && editing && (
                <button
                  type="button"
                  className="tick"
                  aria-label={`Remove ${it.title}`}
                  onClick={() => remove(it.id)}
                >
                  <Icon name="trash" size={18} />
                </button>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default function MyDay() {
  const { zone } = useDiarist();
  const { states, next, mark, add, recap } = useDay();
  const [adding, setAdding] = useState(false);
  const [time, setTime] = useState("11:00");
  const [title, setTitle] = useState("");

  return (
    <>
      <div className="page-head">
        <h1>Today — {longDate(zone).replace(/ \d{4}$/, "")}</h1>
        <SpeakButton id="day-recap" text={recap} label="Read my day to me" />
      </div>

      <div className="split">
        <div className="stack">
          {next ? (
            <section className="next-up" aria-labelledby="next-title">
              <span className="label">
                <Icon name="clock" size={20} /> Next up
              </span>
              <p className="what" id="next-title">
                {next.title}
              </p>
              <p className="when">
                {formatTime12(next.time)}
                {next.detail ? ` · ${next.detail}` : ""}
                {states[next.id]?.status === "later" ? " · reminded later" : ""}
              </p>
              <div className="acts">
                <button
                  type="button"
                  onClick={() => mark(next.id, { status: "done" })}
                >
                  <Icon name="check" /> Done
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => mark(next.id, laterBy(30))}
                >
                  <Icon name="clock" /> Later
                </button>
              </div>
            </section>
          ) : (
            <section className="next-up">
              <span className="label">
                <Icon name="moon" size={20} /> All done
              </span>
              <p className="what">Nothing else today.</p>
              <p className="when">
                You can rest, or save a memory about your day.
              </p>
            </section>
          )}

          {adding ? (
            <form
              className="details"
              onSubmit={(e) => {
                e.preventDefault();
                if (!title.trim()) return;
                add(time, title);
                setTitle("");
              }}
            >
              <strong>Add to every day</strong>
              <div className="row">
                <label style={{ width: "9rem" }}>
                  Time
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    required
                  />
                </label>
                <label className="grow">
                  What
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Take tablets"
                  />
                </label>
              </div>
              <div className="action-bar">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setAdding(false)}
                >
                  Close
                </button>
                <button type="submit" disabled={!title.trim()}>
                  Add
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="secondary wide"
              onClick={() => setAdding(true)}
            >
              <Icon name="plus" /> Add or change items
            </button>
          )}
        </div>

        <section className="stack-sm">
          <h2 className="col-title">Plan for today</h2>
          <DayBlocks editing={adding} />
        </section>
      </div>
    </>
  );
}

export function iconFor(it: DayItem): IconName {
  return it.icon as IconName;
}
