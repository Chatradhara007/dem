// My day: today's plan as time blocks, with a big "Next up" card (Done / Later).
import { useCallback, useEffect, useState } from "react";
import {
  addRoutineItem,
  addEvent as addEventStore,
  buildDay,
  loadEvents,
  loadRoutine,
  removeEvent,
  type DayEvent,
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
import { dayRecap } from "../../speech/recite";
import { getLang, localeOf, useLang, useT } from "../../i18n";
import { itemName, sayTime } from "../../services/assistantIndic";
import { useApp } from "../context";
import { Icon, type IconName } from "../icons";
import { SpeakButton } from "./parts";
import { useDiarist } from "./store";

const EVENT = "anchor-day-changed";

/** Today's items + Done/Later state, kept in sync across screens. */
export function useDay() {
  const { user } = useApp();
  const { zone, pref, proposals, entries } = useDiarist();
  const [events, setEvents] = useState<DayEvent[]>(() => loadEvents(user.uid));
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
      setEvents(loadEvents(user.uid));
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

  const items = buildDay({ uid: user.uid, zone, routine, pref, proposals, events });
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
    if (id.startsWith("event-")) {
      removeEvent(user.uid, id);
      setEvents(loadEvents(user.uid));
    } else setRoutine(removeRoutineItem(user.uid, id));
    window.dispatchEvent(new Event(EVENT));
  };
  const addEvent = (ev: Omit<DayEvent, "id" | "icon">) => {
    const e = addEventStore(user.uid, ev);
    setEvents(loadEvents(user.uid));
    window.dispatchEvent(new Event(EVENT));
    return e;
  };
  const recap = () => {
    const l = getLang();
    if (l !== "en") {
      const nowMin = nowMinutes(zone);
      const left = items.filter((i) => i.kind !== "checkin" && states[i.id]?.status !== "done" && toMinutes(i.time) >= nowMin - 30);
      const date = new Date().toLocaleDateString(localeOf(l), { weekday: "long", day: "numeric", month: "long", timeZone: zone });
      const head = l === "hi" ? `${user.displayName}, आज ${date} है।` : `${user.displayName}, ఈ రోజు ${date}.`;
      if (!left.length) return `${head} ${l === "hi" ? "आज और कुछ तय नहीं है।" : "ఈ రోజు ఇంకేమీ లేదు."}`;
      const list = left.slice(0, 4).map((i) => `${itemName(i, l)} ${sayTime(i.time, l)}`).join(", ");
      return `${head} ${l === "hi" ? "आगे" : "తరువాత"}: ${list}${l === "hi" ? "।" : "."}`;
    }
    return dayRecap({
      name: user.displayName,
      zone,
      items,
      states,
      visits,
      todaysEntries,
    });
  };

  return {
    items,
    states,
    next,
    visits,
    mark,
    add,
    remove,
    recap,
    events,
    addEvent,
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
  const lang = useLang();
  const tr = useT();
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
          <small>{tr("canRest")}</small>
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
              {itemName(it, lang)}
              <small>
                {done
                  ? tr("done")
                  : past
                    ? tr("earlier")
                    : it.kind === "routine"
                      ? tr("everyDay")
                      : it.kind === "event"
                        ? tr("youTold")
                        : it.kind === "visit"
                          ? tr("familyVisit")
                          : ""}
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
              {(it.kind === "routine" || it.kind === "event") && editing && (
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
  const lang = useLang();
  const tr = useT();
  const { states, next, mark, add, recap } = useDay();
  const [adding, setAdding] = useState(false);
  const [time, setTime] = useState("11:00");
  const [title, setTitle] = useState("");

  return (
    <>
      <div className="page-head">
        <h1>{new Date().toLocaleDateString(localeOf(lang), { weekday: "long", day: "numeric", month: "long", timeZone: zone })}</h1>
        <SpeakButton id="day-recap" text={recap} label={tr("readMyDay")} />
      </div>

      <div className="split">
        <div className="stack">
          {next ? (
            <section className="next-up" aria-labelledby="next-title">
              <span className="label">
                <Icon name="clock" size={20} /> {tr("next")}
              </span>
              <p className="what" id="next-title">
                {itemName(next, lang)}
              </p>
              <p className="when">
                {lang === "en" ? formatTime12(next.time) : sayTime(next.time, lang)}
                {next.detail ? ` · ${next.detail}` : ""}
                {states[next.id]?.status === "later" ? " · reminded later" : ""}
              </p>
              <div className="acts">
                <button
                  type="button"
                  onClick={() => mark(next.id, { status: "done" })}
                >
                  <Icon name="check" /> {tr("done")}
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => mark(next.id, laterBy(30))}
                >
                  <Icon name="clock" /> {tr("later")}
                </button>
              </div>
            </section>
          ) : (
            <section className="next-up">
              <span className="label">
                <Icon name="moon" size={20} /> {tr("allDone")}
              </span>
              <p className="what">{tr("nothingNext")}</p>
              <p className="when">
                {tr("canRest")}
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
              <strong>{tr("addEveryDay")}</strong>
              <div className="row">
                <label style={{ width: "9rem" }}>
                  {tr("timeLabel")}
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    required
                  />
                </label>
                <label className="grow">
                  {tr("whatLabel")}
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
                  {tr("close")}
                </button>
                <button type="submit" disabled={!title.trim()}>
                  {tr("add")}
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="secondary wide"
              onClick={() => setAdding(true)}
            >
              <Icon name="plus" /> {tr("editItems")}
            </button>
          )}
        </div>

        <section className="stack-sm">
          <h2 className="col-title">{tr("planToday")}</h2>
          <DayBlocks editing={adding} />
        </section>
      </div>
    </>
  );
}

export function iconFor(it: DayItem): IconName {
  return it.icon as IconName;
}
