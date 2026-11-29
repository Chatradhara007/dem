// "My day": the diarist's routine, kept in this browser per account, merged with
// shared plans (accepted family visits) and check-in times. Done / Later state is per day.
import type { CheckInPreference, Proposal } from "@contracts";
import { newId, todayInZone } from "./time";

export type DayIcon = "breakfast" | "book" | "walk" | "dinner" | "lunch" | "pill" | "people" | "chat" | "star" | "phone";

export interface RoutineItem {
  id: string;
  time: string; // "HH:MM" 24h
  title: string;
  icon: DayIcon;
}

export interface DayItem extends RoutineItem {
  kind: "routine" | "visit" | "checkin" | "event";
  detail?: string;
}

/** One-off things Rama told Anchor about: "I have a doctor's appointment today at 4 pm". */
export interface DayEvent {
  id: string;
  date: string; // YYYY-MM-DD in the person's zone
  time: string; // HH:MM 24h
  title: string;
  icon: DayIcon;
  sourceEntryId?: string;
}

export type ItemState = { status: "done" } | { status: "later"; until: string };

const DEFAULT_ROUTINE: RoutineItem[] = [
  { id: "r-breakfast", time: "08:00", title: "Breakfast", icon: "breakfast" },
  { id: "r-read", time: "10:30", title: "Read", icon: "book" },
  { id: "r-lunch", time: "13:00", title: "Lunch", icon: "lunch" },
  { id: "r-walk", time: "16:00", title: "Short walk", icon: "walk" },
  { id: "r-dinner", time: "19:00", title: "Dinner", icon: "dinner" },
];

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked */
  }
}

export function loadRoutine(uid: string): RoutineItem[] {
  return read(`anchor-routine-${uid}`, DEFAULT_ROUTINE);
}
export function saveRoutine(uid: string, items: RoutineItem[]) {
  write(`anchor-routine-${uid}`, items);
}
export function addRoutineItem(uid: string, time: string, title: string): RoutineItem[] {
  const icon: DayIcon = /walk/i.test(title)
    ? "walk"
    : /pill|medic|tablet/i.test(title)
      ? "pill"
      : /call|phone/i.test(title)
        ? "phone"
        : /read|book/i.test(title)
          ? "book"
          : /lunch/i.test(title)
            ? "lunch"
            : /dinner|supper/i.test(title)
              ? "dinner"
              : /breakfast/i.test(title)
                ? "breakfast"
                : "star";
  const next = [...loadRoutine(uid), { id: newId("r"), time, title: title.trim(), icon }];
  saveRoutine(uid, next);
  return next;
}
export function removeRoutineItem(uid: string, id: string): RoutineItem[] {
  const next = loadRoutine(uid).filter((i) => i.id !== id);
  saveRoutine(uid, next);
  return next;
}

export function loadEvents(uid: string): DayEvent[] {
  return read<DayEvent[]>(`anchor-events-${uid}`, []);
}
export function addEvent(uid: string, ev: Omit<DayEvent, "id" | "icon"> & { icon?: DayIcon }): DayEvent {
  const full: DayEvent = { ...ev, id: newId("ev"), icon: ev.icon ?? iconForTitle(ev.title) };
  // Same title on the same day replaces the old one (people often repeat themselves).
  const rest = loadEvents(uid).filter((e) => !(e.date === full.date && e.title.toLowerCase() === full.title.toLowerCase()));
  write(`anchor-events-${uid}`, [...rest, full]);
  return full;
}
export function removeEvent(uid: string, id: string) {
  write(
    `anchor-events-${uid}`,
    loadEvents(uid).filter((e) => `event-${e.id}` !== id && e.id !== id),
  );
}
export function iconForTitle(title: string): DayIcon {
  return /doctor|dentist|clinic|hospital|tablet|pill|medic/i.test(title)
    ? "pill"
    : /walk/i.test(title)
      ? "walk"
      : /call|phone/i.test(title)
        ? "phone"
        : /visit|come|meet|lunch with|tea with/i.test(title)
          ? "people"
          : /lunch/i.test(title)
            ? "lunch"
            : /dinner/i.test(title)
              ? "dinner"
              : /read|book/i.test(title)
                ? "book"
                : "star";
}

export function loadStates(uid: string, date: string): Record<string, ItemState> {
  return read(`anchor-day-${uid}-${date}`, {});
}
export function setItemState(uid: string, date: string, id: string, state: ItemState | null): Record<string, ItemState> {
  const all = loadStates(uid, date);
  if (state) all[id] = state;
  else delete all[id];
  write(`anchor-day-${uid}-${date}`, all);
  return all;
}

/** Today's items in time order: routine + check-ins + accepted visits for today. */
export function buildDay(opts: {
  uid: string;
  zone: string;
  routine: RoutineItem[];
  pref: CheckInPreference | null;
  proposals: Proposal[];
  events?: DayEvent[];
}): DayItem[] {
  const today = todayInZone(opts.zone);
  const items: DayItem[] = opts.routine.map((r) => ({ ...r, kind: "routine" }));
  if (opts.pref?.enabled && opts.pref.mode === "fixed") {
    for (const t of opts.pref.times ?? []) {
      items.push({ id: `checkin-${t}`, time: t, title: "Check-in", icon: "chat", kind: "checkin", detail: "A quick hello from Anchor" });
    }
  }
  for (const p of opts.proposals) {
    if (p.status === "accepted" && p.startDate === today && p.recipientId === opts.uid) {
      items.push({ id: `visit-${p.id}`, time: p.scheduledTime, title: p.title, icon: "people", kind: "visit", detail: "Family visit" });
    }
  }
  for (const e of opts.events ?? []) {
    if (e.date === today) items.push({ id: `event-${e.id}`, time: e.time, title: e.title, icon: e.icon, kind: "event", detail: "You told Anchor" });
  }
  return items.sort((a, b) => a.time.localeCompare(b.time));
}

/** Minutes since midnight in the zone. */
export function nowMinutes(zone: string, base = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(base);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}
export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** The item to show as "Next up": first not-done item from 30 min ago onward (snoozed ones come back after their time). */
export function nextUp(items: DayItem[], states: Record<string, ItemState>, zone: string, now = new Date()): DayItem | null {
  const mins = nowMinutes(zone, now);
  for (const it of items) {
    const st = states[it.id];
    if (st?.status === "done") continue;
    if (st?.status === "later" && Date.parse(st.until) > now.getTime()) continue;
    if (toMinutes(it.time) >= mins - 30 || st?.status === "later") return it;
  }
  return null;
}

/** Visits still ahead (today later, or future dates), soonest first. Pending ones included and marked. */
export function upcomingVisits(proposals: Proposal[], uid: string, zone: string, now = new Date()): Proposal[] {
  const today = todayInZone(zone, now);
  const mins = nowMinutes(zone, now);
  return proposals
    .filter((p) => p.recipientId === uid && p.status !== "rejected")
    .filter((p) => p.startDate > today || (p.startDate === today && toMinutes(p.scheduledTime) >= mins - 60))
    .sort((a, b) => (a.startDate + a.scheduledTime).localeCompare(b.startDate + b.scheduledTime));
}

export function inQuietHours(pref: CheckInPreference | null, zone: string, now = new Date()): boolean {
  if (!pref) return false;
  const m = nowMinutes(zone, now);
  const s = toMinutes(pref.quietHours.start);
  const e = toMinutes(pref.quietHours.end);
  return s <= e ? m >= s && m < e : m >= s || m < e;
}
