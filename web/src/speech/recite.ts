// What Anchor says out loud. Short sentences, one idea each, names before pronouns:
// easier to follow for someone living with memory loss.
import type { DiaryEntry, Proposal, SharedMemory } from "@shared/contracts/types";
import { nowMinutes, toMinutes, type DayItem, type ItemState } from "../services/dayPlan";
import { formatTime12, todayInZone } from "../services/time";

export function partOfDay(zone: string, now = new Date()): "morning" | "afternoon" | "evening" | "night" {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hour12: false }).format(now)) % 24;
  if (h < 5) return "night";
  if (h < 12) return "morning";
  if (h < 17) return "afternoon";
  if (h < 21) return "evening";
  return "night";
}

export function longDate(zone: string, now = new Date()): string {
  return now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: zone });
}

export function spokenTime(zone: string, now = new Date()): string {
  return now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone });
}

export function relativeDay(isoDate: string, zone: string, now = new Date()): string {
  const today = todayInZone(zone, now);
  const tomorrow = todayInZone(zone, new Date(now.getTime() + 86400000));
  if (isoDate === today) return "today";
  if (isoDate === tomorrow) return "tomorrow";
  const [y, m, d] = isoDate.split("-").map(Number);
  return "on " + new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}

export function visitSentence(p: Proposal, zone: string): string {
  const when = `${relativeDay(p.startDate, zone)} at ${formatTime12(p.scheduledTime)}`;
  return p.status === "accepted" ? `${p.title} ${when}.` : `${p.title} ${when}. This is not confirmed yet.`;
}

/** Keep people's names capitalised; lower-case ordinary activities mid-sentence. */
function said(i: DayItem): string {
  return i.kind === "visit" ? i.title : i.title.toLowerCase();
}

/** Morning / evening recap: date, what's next, visits, today's notes. */
export function dayRecap(opts: {
  name: string;
  zone: string;
  items: DayItem[];
  states: Record<string, ItemState>;
  visits: Proposal[];
  todaysEntries: DiaryEntry[];
  now?: Date;
}): string {
  const now = opts.now ?? new Date();
  const lines: string[] = [];
  lines.push(`Good ${partOfDay(opts.zone, now) === "night" ? "evening" : partOfDay(opts.zone, now)}, ${opts.name}.`);
  lines.push(`Today is ${longDate(opts.zone, now)}. It is ${spokenTime(opts.zone, now)}.`);
  const left = opts.items.filter((i) => opts.states[i.id]?.status !== "done");
  const nowMin = nowMinutes(opts.zone, now);
  const ahead = left.filter((i) => toMinutes(i.time) >= nowMin - 30);
  if (ahead.length) {
    lines.push(`Next is ${said(ahead[0])} at ${formatTime12(ahead[0].time)}.`);
    const rest = ahead.slice(1).filter((i) => i.kind !== "visit" || !opts.visits.length);
    if (rest.length) lines.push(`After that: ${rest.slice(0, 3).map((i) => `${said(i)} at ${formatTime12(i.time)}`).join(", ")}.`);
  } else {
    lines.push("Nothing else is planned for today. You can rest.");
  }
  if (opts.visits.length && ahead[0]?.id !== `visit-${opts.visits[0].id}`) lines.push(visitSentence(opts.visits[0], opts.zone));
  const done = opts.items.filter((i) => opts.states[i.id]?.status === "done");
  if (done.length) lines.push(`You have already done: ${done.map(said).join(", ")}.`);
  if (opts.todaysEntries.length) {
    lines.push(`Today you wrote ${opts.todaysEntries.length === 1 ? "one note" : `${opts.todaysEntries.length} notes`}.`);
    lines.push(`The latest one says: ${opts.todaysEntries[0].originalText}`);
  }
  return lines.join(" ");
}

/** "Help me": calm orientation. Who you are, when it is, who your family are, what's next. */
export function orientation(opts: {
  name: string;
  zone: string;
  family: SharedMemory[];
  next?: DayItem | null;
  visits: Proposal[];
  now?: Date;
}): string {
  const now = opts.now ?? new Date();
  const lines = [
    `Hello ${opts.name}. You are safe.`,
    `Today is ${longDate(opts.zone, now)}. It is ${partOfDay(opts.zone, now)}, ${spokenTime(opts.zone, now)}.`,
  ];
  for (const m of opts.family.slice(0, 3)) lines.push(m.value);
  if (opts.visits.length) lines.push(visitSentence(opts.visits[0], opts.zone));
  if (opts.next) lines.push(`Next is ${said(opts.next)} at ${formatTime12(opts.next.time)}.`);
  lines.push("If you want, you can call your family from this screen.");
  return lines.join(" ");
}

export function reminderLine(name: string, item: DayItem): string {
  if (item.kind === "checkin") return `Hello ${name}. It is ${formatTime12(item.time)}. Would you like to save a memory, or hear about your day?`;
  if (item.kind === "visit") return `${name}, ${item.title} at ${formatTime12(item.time)}.`;
  return `${name}, it is ${formatTime12(item.time)}. Time for ${said(item)}.`;
}
