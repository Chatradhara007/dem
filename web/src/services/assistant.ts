// The conversation brain for "Talk to Anchor".
// Written for someone living with memory loss: short sentences, one idea each, names instead of
// pronouns, always say when something was said, never guess, and offer a next step.
// Everything here runs on this device. The only model calls go through ctx (on-device only).
import type { DiaryEntry, Entity, Member, Proposal, RecallAnswer, SharedMemory } from "@contracts";
import { nowMinutes, toMinutes, upcomingVisits, type DayEvent, type DayItem, type ItemState } from "./dayPlan";
import type { Lang } from "../i18n";
import { respondIndic } from "./assistantIndic";
import { formatTime12, todayInZone } from "./time";

export interface AssistantCtx {
  /** Language Rama speaks and hears. Default English. */
  lang?: Lang;
  name: string;
  uid: string;
  zone: string;
  now?: Date;
  items: DayItem[];
  states: Record<string, ItemState>;
  proposals: Proposal[];
  family: SharedMemory[]; // approved shared memories for this person
  members: Member[];
  entries: DiaryEntry[];
  entities: Entity[];
  lastReply?: string;
  recallItem(question: string): Promise<RecallAnswer>;
  search(question: string): Promise<DiaryEntry[]>;
  remember(text: string): Promise<{ text: string; entryId?: string }>;
  /** Save the words only (no "where is it" guessing) and return the entry id. */
  saveNote(text: string): Promise<string | undefined>;
  events: DayEvent[];
  addEvent(ev: Omit<DayEvent, "id" | "icon">): void;
  removeEvent(id: string): void;
  /** Save "item is at place" (used by Telugu/Hindi, where the sentence is already parsed). */
  saveItem?(text: string, item: string, place: string): Promise<{ entryId?: string }>;
  markDone(itemId: string): void;
}

export type ReplyAction =
  | { type: "call"; name: string; uid?: string }
  | { type: "open"; screen: "day" | "people" | "things" | "diary" }
  | { type: "stop" };

export interface Reply {
  text: string;
  note?: string;
  entryId?: string;
  action?: ReplyAction;
  intent: Intent;
}

export type Intent =
  | "stop"
  | "repeat"
  | "greeting"
  | "thanks"
  | "time"
  | "date"
  | "help"
  | "call"
  | "done"
  | "checkDone"
  | "event"
  | "todo"
  | "cancel"
  | "feeling"
  | "self"
  | "visitors"
  | "tomorrow"
  | "dayFor"
  | "plans"
  | "who"
  | "happened"
  | "where"
  | "question"
  | "remember";

/** Common speech/typing slips, so "plans for tommorow" still means tomorrow. */
export function fixTypos(t: string): string {
  return t
    .replace(/\bto?m+o+r+o+w+\b/gi, "tomorrow")
    .replace(/\btmrw\b|\btmr\b/gi, "tomorrow")
    .replace(/\bto ?day\b/gi, "today")
    .replace(/\bwhere'?s\b/gi, "where is")
    .replace(/\bwhats\b/gi, "what is")
    .replace(/\bspecks\b/gi, "specs")
    .replace(/\bapointment|appoinment|appointmnet\b/gi, "appointment");
}

/** Escape text before putting it inside a RegExp (titles and names come from people). */
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const clean = (t: string) =>
  fixTypos(t)
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^\w\s':?]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function detectIntent(raw: string): Intent {
  const t = clean(raw);
  const q = isQuestion(raw);
  if (/^(stop|quiet|be quiet|shh+|that's all|that is all|goodbye|bye|good night|no thank you|nothing)\b/.test(t)) return "stop";
  if (/\b(say (that|it) again|repeat( that)?|what did you say|pardon|come again|didn't hear|did not hear|didn't catch|what was that)\b/.test(t) || /^(what|sorry|huh|eh)$/.test(t))
    return "repeat";
  if (/^(thanks|thank you|ok thank you|okay thank you)\b/.test(t)) return "thanks";
  if (/^(hi|hello|hey|good (morning|afternoon|evening))( anchor)?$/.test(t)) return "greeting";
  if (/\b(what time|the time|time is it)\b/.test(t)) return "time";
  if (/\b(what day|which day|what('s| is) the date|today's date|what date|what month|which month|what year|which year|what is today|morning or|evening or|day or night|is it (morning|afternoon|evening|night))\b/.test(t)) return "date";
  if (/\b(help me|i need help|i('m| am) (lost|confused|scared|worried|frightened|afraid)|where am i|who am i|i don't know where|i'm not sure where)\b/.test(t) || t === "help") return "help";
  if (/\b(what('s| is) my name|my name|where do i live|my address|how old am i)\b/.test(t) && q) return "self";
  if (/^(please )?(call|phone|ring|dial)\b/.test(t) || /\b(talk to|speak to|speak with|call) (\w+)\b/.test(t) && /\b(want|like|can i|could i|let me|please)\b/.test(t)) return "call";
  if (/^(i (feel|am feeling|'m feeling)|i'm (lonely|sad|hungry|tired|thirsty|bored|cold|hot|sleepy|in pain|unwell|sick|upset|happy)|i am (lonely|sad|hungry|tired|thirsty|bored|cold|hot|sleepy|unwell|sick|upset|happy))\b/.test(t) || /^what should i (eat|have)\b/.test(t))
    return "feeling";
  if (/^(cancel|delete|remove|forget)\b.*\b(appointment|reminder|plan|visit|meeting|doctor|dentist|\w+)\b/.test(t) && !/\bforget it\b/.test(t)) return "cancel";
  if (/^(did i|have i|had i)\b.*\b(take|taken|had|have|eat|eaten|do|done|go|gone|finish|finished)\b/.test(t)) return "checkDone";
  if (/^(i('ve| have)?( already)? ?(had|taken|took|finished|done|did|ate|eaten|went for|completed)|done with|finished|i already|i just (had|took|finished|ate))\b/.test(t)) return "done";
  if (!q && parseClock(raw) && EVENT_WORDS.test(t)) return "event";
  if (!q && /\b(need to|have to|must|got to|remember to|don't forget to|do not forget to|remind me to)\b/.test(t)) return "todo";
  if (/\b(who('s| is) (coming|visiting)|anyone (coming|visiting)|any(one|body) visiting|visitors?|when (is|will|does) \w+ (come|coming|visit|visiting)|is \w+ coming|coming to see me)\b/.test(t)) return "visitors";
  if (/\b(what did i (do|say)|what happened|what have i (done|said)|what did i tell you)\b/.test(t)) return "happened";
  if (
    /\b(tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/.test(t) &&
    !/\bwhere\b/.test(t) &&
    (q || /\b(plan|plans|planned|schedule|anything|happening|doing|what|tell me|what about)\b/.test(t))
  )
    return "dayFor";
  if (q && parseClock(raw) && /\b(do|have|planned|happening|on|anything|something)\b/.test(t) && !/\bwhere\b/.test(t)) return "plans";
  if (/\b(plan|plans|schedule|do today|doing today|what('s| is) next|what now|need to do|have to do|what's on|what is on|my day|should i do|next task|happening today|doing this|doing tonight|this (morning|afternoon|evening)|anything (to do|planned|today))\b/.test(t))
    return "plans";
  if (/^(who('s| is)|tell me about) \w+/.test(t) && !/\b(coming|visiting)\b/.test(t)) return "who";
  if (/\b(where|find my|lost my|can't find|cannot find|have you seen|misplaced)\b/.test(t)) return "where";
  if (q) return "question";
  return "remember";
}

export function isQuestion(t: string): boolean {
  const s = fixTypos(t)
    .trim()
    .toLowerCase()
    .replace(/^((so|and|ok|okay|please|anchor|hey|um+|uh+|well|now|then|hmm+)[,\s]+)+/, "");
  return (
    s.endsWith("?") ||
    /^(where|when|who|what|which|how|why|did|do|does|have|has|is|are|was|were|can|could|tell me)\b/.test(s)
  );
}

// ---------------- times, days and appointments ----------------
const EVENT_WORDS =
  /\b(coming|visiting|arriving|appointment|doctor|dentist|clinic|hospital|meeting|visit|class|call|remind|have to|need to|going to|got to|bank|temple|church|mosque|party|lunch|dinner|tea|walk|tablets?|pills?|medicine|checkup|check-up|physio|haircut|shopping|market)\b/;

/** "4 pm", "4:30pm", "at 4", "noon" -> { time: "16:00", guessed } */
export function parseClock(raw: string): { time: string; guessed: boolean } | null {
  const t = raw.toLowerCase().replace(/\./g, "");
  if (/\bnoon\b|\bmidday\b/.test(t)) return { time: "12:00", guessed: false };
  if (/\bmidnight\b/.test(t)) return { time: "00:00", guessed: false };
  let m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (m) {
    let h = Number(m[1]) % 12;
    if (m[3] === "pm") h += 12;
    if (h > 23 || Number(m[2] ?? 0) > 59) return null;
    return { time: `${String(h).padStart(2, "0")}:${m[2] ?? "00"}`, guessed: false };
  }
  m = t.match(/\b(?:at|by|around|before)\s+(\d{1,2})(?::(\d{2}))?(?:\s*o'?clock)?\b/) ?? t.match(/\b(\d{1,2})(?::(\d{2}))?\s*o'?clock\b/);
  if (!m) return null;
  let h = Number(m[1]);
  if (h > 23 || Number(m[2] ?? 0) > 59) return null;
  const mins = m[2] ?? "00";
  if (h <= 12) {
    if (/\b(morning)\b/.test(t)) h = h % 12;
    else if (/\b(afternoon|evening|tonight|night)\b/.test(t)) h = (h % 12) + 12;
    else {
      // No am/pm said: daytime is the likely meaning (1-7 -> afternoon, 8-11 -> morning).
      h = h === 12 ? 12 : h <= 7 ? h + 12 : h;
      return { time: `${String(h).padStart(2, "0")}:${mins}`, guessed: true };
    }
  }
  return { time: `${String(h).padStart(2, "0")}:${mins}`, guessed: false };
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
/** today / tomorrow / day after tomorrow / a weekday name -> YYYY-MM-DD in the zone (default today). */
export function parseDay(raw: string, zone: string, now = new Date()): string {
  const t = raw.toLowerCase();
  const plus = (d: number) => todayInZone(zone, new Date(now.getTime() + d * 86400000));
  if (/\bday after tomorrow\b/.test(t)) return plus(2);
  if (/\btomorrow\b/.test(t)) return plus(1);
  const wd = WEEKDAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(t));
  if (wd >= 0) {
    const todayIdx = WEEKDAYS.indexOf(new Date(now).toLocaleDateString("en-US", { weekday: "long", timeZone: zone }).toLowerCase());
    let diff = (wd - todayIdx + 7) % 7;
    if (diff === 0 && /\bnext\b/.test(t)) diff = 7;
    return plus(diff);
  }
  return plus(0);
}

/** "I want you to remember that I have a doctor's appointment today at 4 pm" -> "Doctor's appointment" */
export function eventTitle(raw: string): string {
  let t = raw
    .trim()
    .replace(/^(please\s+)?(i want you to |can you |could you )?(remember|note|know|don't forget|do not forget)( that| to)?\s+/i, "")
    .replace(/^(ok(ay)?|so|and|also|anchor)[, ]+/i, "");
  // Drop time and day words wherever they are: "remind me at 6 to call Anya" -> "remind me to call Anya".
  t = t
    .replace(/\b(at|by|around|before)\s+\d{1,2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?|o'?clock)?/gi, "")
    .replace(/\b\d{1,2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?)/gi, "")
    .replace(/\b(on\s+)?(today|tomorrow|tonight|this (morning|afternoon|evening)|day after tomorrow|(next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  const m = t.match(
    /\b(?:i need to go to|i have to go to|i've got to go to|remind me to|remind me about|i have got|i've got|i need to|i have to|i must|i've to|i'm going to|i am going to|i have|there is|there's)\s+(?:a |an |my |the )?(.+?)(?=[.,!?]|$)/i,
  );
  if (m) t = /^(i need to go to|i have to go to|i've got to go to)/i.test(m[0]) ? `Go to ${m[0].replace(/^.*?go to\s+/i, "")}` : m[1];
  t = t.replace(/^to\s+/i, "");
  t = t.replace(/[,.]?\s*(and\s+)?(please\s+)?(keep|set|make|give me|add)\s+(a\s+)?reminder.*$/i, "").replace(/\s*(please\s+)?remind me.*$/i, "").trim();
  t = t.replace(/^(a|an|the)\s+/i, "").trim();
  // Said back to the person, so first person becomes second person.
  t = t.replace(/\bmy\b/gi, "your").replace(/\bme\b/gi, "you").replace(/\bmyself\b/gi, "yourself");
  if (!t || t.length > 60) t = "Appointment";
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// ---------------- helpers ----------------
function partOfDay(zone: string, now: Date) {
  const h = Math.floor(nowMinutes(zone, now) / 60);
  return h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night";
}
const said = (i: DayItem) =>
  i.kind === "visit" ? i.title : i.kind === "event" ? i.title.charAt(0).toLowerCase() + i.title.slice(1) : i.title.toLowerCase();
function dayWord(isoDate: string, zone: string, now: Date): string {
  const today = todayInZone(zone, now);
  const tomorrow = todayInZone(zone, new Date(now.getTime() + 86400000));
  if (isoDate === today) return "today";
  if (isoDate === tomorrow) return "tomorrow";
  const [y, m, d] = isoDate.split("-").map(Number);
  return "on " + new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}
export function toldWhen(iso: string, zone: string, now = new Date()): string {
  const key = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const time = new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone });
  return `You told me this ${dayWord(key, zone, now)} at ${time}.`;
}
function visitLine(p: Proposal, zone: string, now: Date): string {
  const when = `${dayWord(p.startDate, zone, now)} at ${formatTime12(p.scheduledTime)}`;
  return p.status === "accepted" ? `${p.title} ${when}.` : `${p.title} ${when}. That is not confirmed yet.`;
}
function nameIn(text: string, names: string[]): string | undefined {
  const t = clean(text);
  return names.find((n) => n && new RegExp(`\\b${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(t));
}
const ICON_WORDS: Record<string, string[]> = {
  breakfast: ["breakfast"],
  lunch: ["lunch"],
  dinner: ["dinner", "supper"],
  walk: ["walk", "stroll"],
  book: ["read", "reading", "book"],
  pill: ["tablet", "tablets", "pill", "pills", "medicine", "medicines", "medication"],
};
/** Which plan item does this sentence talk about? ("I took my medicine" -> Take tablets) */
function itemFor(text: string, items: DayItem[]): DayItem | undefined {
  const t = clean(text);
  return items.find((i) => {
    const words = [...(ICON_WORDS[i.icon] ?? []), ...i.title.toLowerCase().split(/\s+/).filter((w) => w.length > 3 && !["take", "have", "your", "with"].includes(w))];
    return words.some((w) => new RegExp(`\\b${esc(w)}\\b`).test(t));
  });
}

// ---------------- the brain ----------------
export async function respond(raw: string, ctx: AssistantCtx): Promise<Reply> {
  if (ctx.lang === "te" || ctx.lang === "hi") return respondIndic(raw, ctx, ctx.lang);
  raw = fixTypos(raw);
  const now = ctx.now ?? new Date();
  const intent = detectIntent(raw);
  const { zone, name } = ctx;
  const mins = nowMinutes(zone, now);
  // Check-ins are Anchor's own nudges, not something to do, so they're left out of spoken plans.
  const plan = ctx.items.filter((i) => i.kind !== "checkin");
  const ahead = plan.filter((i) => ctx.states[i.id]?.status !== "done" && toMinutes(i.time) >= mins - 30);
  const visits = upcomingVisits(ctx.proposals, ctx.uid, zone, now);
  const familyNames = [...new Set([...ctx.members.filter((m) => m.uid !== ctx.uid).map((m) => m.displayName), ...ctx.family.map((f) => f.authorName)])];

  switch (intent) {
    case "stop":
      return { intent, text: `Okay, ${name}. I'm here whenever you need me.`, action: { type: "stop" } };

    case "repeat":
      return { intent, text: ctx.lastReply ?? "I haven't said anything yet. You can ask me anything." };

    case "thanks":
      return { intent, text: `You're welcome, ${name}.` };

    case "greeting":
      return { intent, text: `Good ${partOfDay(zone, now) === "night" ? "evening" : partOfDay(zone, now)}, ${name}. How can I help you?` };

    case "time":
      return {
        intent,
        text: `It is ${now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone })}, in the ${partOfDay(zone, now) === "night" ? "night" : partOfDay(zone, now)}.`,
      };

    case "date":
      if (/\b(morning or|evening or|day or night|is it (morning|afternoon|evening|night))\b/.test(clean(raw)))
        return { intent, text: `It is ${partOfDay(zone, now) === "night" ? "night" : partOfDay(zone, now)}. The time is ${now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone })}.` };
      return { intent, text: `Today is ${now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: zone })}.` };

    case "help": {
      const lines = [`You are safe, ${name}.`, `Today is ${now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: zone })}. It is ${partOfDay(zone, now)}.`];
      const person = ctx.family.find((f) => f.category === "person");
      if (person) lines.push(person.value);
      if (ahead[0]) lines.push(`Next is ${said(ahead[0])} at ${formatTime12(ahead[0].time)}.`);
      const who = familyNames[0];
      if (who) lines.push(`Would you like to call ${who}? Just say: call ${who}.`);
      return { intent, text: lines.join(" ") };
    }

    case "call": {
      const who = nameIn(raw, familyNames) ?? familyNames[0];
      if (!who) return { intent, text: "I don't have anyone to call yet. Your family can add themselves in Anchor." };
      const m = ctx.members.find((x) => x.displayName === who);
      return { intent, text: `Okay. Calling ${who}.`, action: { type: "call", name: who, uid: m?.uid } };
    }

    case "done": {
      const hit = itemFor(raw, plan);
      if (hit) {
        ctx.markDone(hit.id);
        const next = ahead.find((i) => i.id !== hit.id);
        return {
          intent,
          text: `Well done, ${name}. I've ticked off ${said(hit)}.`,
          note: next ? `Next is ${said(next)} at ${formatTime12(next.time)}.` : "That's everything for today.",
        };
      }
      const saved = await ctx.remember(raw);
      return { intent, text: "Okay, I've noted that in your diary.", entryId: saved.entryId };
    }

    case "event": {
      const clock = parseClock(raw)!;
      const date = parseDay(raw, zone, now);
      const title = eventTitle(raw);
      const entryId = await ctx.saveNote(raw);
      ctx.addEvent({ date, time: clock.time, title, sourceEntryId: entryId });
      const when = `${dayWord(date, zone, now)} at ${formatTime12(clock.time)}`;
      const past = date === todayInZone(zone, now) && toMinutes(clock.time) < mins;
      return {
        intent,
        text: `Okay, ${name}. ${title}, ${when}. I'll remind you.`,
        note: past
          ? "That time has already passed today. If you meant another day, just tell me again."
          : clock.guessed
            ? `If you meant ${formatTime12(clock.time).includes("PM") ? "the morning" : "the evening"}, just tell me again.`
            : "It's in My day.",
        entryId,
        action: { type: "open", screen: "day" },
      };
    }

    case "visitors": {
      const person = nameIn(raw, familyNames);
      const list = person ? visits.filter((v) => v.title.toLowerCase().includes(person.toLowerCase())) : visits;
      if (list.length === 0) {
        const who = person ?? familyNames[0];
        return {
          intent,
          text: person ? `${person} has no visit planned right now.` : "No visits are planned right now.",
          note: who ? `Would you like to call ${who}?` : undefined,
        };
      }
      const askedDay = /\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(raw) ? parseDay(raw, zone, now) : null;
      if (askedDay && !list.some((v) => v.startDate === askedDay)) {
        return { intent, text: `Not ${dayWord(askedDay, zone, now).replace(/^on /, "on ")}. ${visitLine(list[0], zone, now)}`, action: { type: "open", screen: "day" } };
      }
      const shown = askedDay ? list.filter((v) => v.startDate === askedDay) : list;
      return { intent, text: shown.slice(0, 2).map((v) => visitLine(v, zone, now)).join(" "), action: { type: "open", screen: "day" } };
    }

    case "checkDone": {
      const hit = itemFor(raw, plan);
      if (!hit) {
        const found = await ctx.search(raw);
        if (found.length) return { intent, text: `Here is what you told me: “${found[0].originalText}”`, note: toldWhen(found[0].recordedAt, zone, now), entryId: found[0].id };
        return { intent, text: "I don't know. You didn't tell me about that today." };
      }
      if (ctx.states[hit.id]?.status === "done") return { intent, text: `Yes. ${hit.title} is ticked off for today.` };
      if (toMinutes(hit.time) > mins) return { intent, text: `Not yet. ${hit.title} is at ${formatTime12(hit.time)}.` };
      return {
        intent,
        text: `${hit.title} isn't ticked off yet. It was planned for ${formatTime12(hit.time)}.`,
        note: `If you've done it, just say: I've had ${said(hit).replace(/^take /, "")}.`,
      };
    }

    case "todo": {
      const entryId = await ctx.saveNote(raw);
      const what = eventTitle(raw);
      const day = /\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(raw) ? ` ${dayWord(parseDay(raw, zone, now), zone, now)}` : "";
      return { intent, text: `Okay, I'll remember: ${what.charAt(0).toLowerCase() + what.slice(1)}${day}.`, note: "If you tell me a time, I'll remind you too.", entryId };
    }

    case "cancel": {
      const t = clean(raw).replace(/^(cancel|delete|remove|forget)\s+(my |the |that )?/, "");
      const words = t.split(/\s+/).filter((w) => w.length > 2 && !["appointment", "reminder", "plan", "today", "tomorrow"].includes(w));
      const ev =
        ctx.events.find((e) => words.some((w) => e.title.toLowerCase().includes(w))) ??
        (words.length === 0 ? [...ctx.events].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0] : undefined);
      if (!ev) return { intent, text: "I couldn't find that in your plans. Your family can change visits for you." };
      ctx.removeEvent(ev.id);
      return { intent, text: `Okay. I've removed ${ev.title.toLowerCase()} ${dayWord(ev.date, zone, now)} at ${formatTime12(ev.time)}.`, action: { type: "open", screen: "day" } };
    }

    case "feeling": {
      const t = clean(raw);
      const who = familyNames[0];
      const meal = plan.find((i) => ["breakfast", "lunch", "dinner"].includes(i.icon) && ctx.states[i.id]?.status !== "done" && toMinutes(i.time) >= mins - 60);
      if (/\b(hungry|eat|have)\b/.test(t))
        return { intent, text: meal ? `${meal.title} is at ${formatTime12(meal.time)}.` : "Maybe have a small snack and a glass of water.", note: "If you're unsure, you can ask your family." };
      if (/\bthirsty\b/.test(t)) return { intent, text: "Please have a glass of water." };
      if (/\b(tired|sleepy)\b/.test(t)) return { intent, text: `It's okay to rest, ${name}. Sit somewhere comfortable.`, note: ahead[0] ? `Next is ${said(ahead[0])} at ${formatTime12(ahead[0].time)}. I'll remind you.` : undefined };
      if (/\b(lonely|sad|upset|bored)\b/.test(t))
        return { intent, text: `I'm here with you, ${name}.${who ? ` Would you like to call ${who}? Just say: call ${who}.` : ""}`, note: visits[0] ? visitLine(visits[0], zone, now) : undefined };
      if (/\b(pain|unwell|sick)\b/.test(t))
        return { intent, text: `I'm sorry you don't feel well, ${name}.${who ? ` Let's tell ${who}. Just say: call ${who}.` : ""}`, note: "If it is serious, please call for help straight away." };
      if (/\bcold\b/.test(t)) return { intent, text: "Maybe put on a warm cardigan or a blanket." };
      if (/\bhot\b/.test(t)) return { intent, text: "Please have some water and sit somewhere cool." };
      if (/\bhappy\b/.test(t)) return { intent, text: `That's lovely to hear, ${name}.` };
      return { intent, text: `Thank you for telling me, ${name}. I'm here with you.` };
    }

    case "self": {
      if (/\bname\b/.test(clean(raw))) return { intent, text: `Your name is ${name}.` };
      return { intent, text: "I don't have that written down yet. Your family can add it to your memory book." };
    }

    case "tomorrow":
    case "dayFor": {
      const target = /\b(tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(raw) ? parseDay(raw, zone, now) : todayInZone(zone, new Date(now.getTime() + 86400000));
      const tomorrow = target;
      const v = visits.filter((p) => p.startDate === tomorrow);
      const routine = plan.filter((i) => i.kind === "routine").slice(0, 3);
      const evs = ctx.events.filter((e) => e.date === tomorrow).sort((a, b) => a.time.localeCompare(b.time));
      const parts = [...evs.map((e) => `${e.title} at ${formatTime12(e.time)}.`), ...v.map((p) => visitLine(p, zone, now))];
      if (!v.length && !evs.length) parts.push(`Nothing special is planned ${dayWord(target, zone, now)}.`);
      if (routine.length) parts.push(`Your usual day stays the same: ${routine.map((i) => `${said(i)} at ${formatTime12(i.time)}`).join(", ")}.`);
      return { intent, text: parts.join(" ") };
    }

    case "plans": {
      const asked = parseClock(raw);
      if (asked) {
        const at = plan.filter((i) => Math.abs(toMinutes(i.time) - toMinutes(asked.time)) <= 30);
        return at.length
          ? { intent, text: `At ${formatTime12(at[0].time)}: ${said(at[0])}.${at[1] ? ` Also ${said(at[1])} at ${formatTime12(at[1].time)}.` : ""}`, action: { type: "open", screen: "day" } }
          : { intent, text: `Nothing is planned around ${formatTime12(asked.time)} today.` };
      }
      if (ahead.length === 0) {
        return { intent, text: "Nothing else is planned for today. You can rest.", note: visits[0] ? visitLine(visits[0], zone, now) : undefined };
      }
      const [first, ...rest] = ahead;
      const lines = [
        toMinutes(first.time) <= mins ? `Now it's time for ${said(first)}. It was planned for ${formatTime12(first.time)}.` : `Next is ${said(first)} at ${formatTime12(first.time)}.`,
      ];
      if (rest.length) lines.push(`After that: ${rest.slice(0, 3).map((i) => `${said(i)} at ${formatTime12(i.time)}`).join(", ")}.`);
      const visitToday = visits.find((p) => p.startDate === todayInZone(zone, now) && !rest.some((i) => i.id === `visit-${p.id}`) && first.id !== `visit-${p.id}`);
      if (visitToday) lines.push(visitLine(visitToday, zone, now));
      return { intent, text: lines.join(" "), action: { type: "open", screen: "day" } };
    }

    case "who": {
      const t = clean(raw);
      const asked = t.replace(/^(who('s| is)|tell me about)\s+/, "").replace(/\?$/, "").trim();
      if (/\b(my )?family\b/.test(asked)) {
        const lines = familyNames.map((n) => ctx.family.find((f) => f.value.toLowerCase().includes(n.toLowerCase()))?.value.split(/(?<=\.)\s/)[0] ?? `${n} is part of your family.`);
        return lines.length
          ? { intent, text: lines.join(" "), action: { type: "open", screen: "people" } }
          : { intent, text: "Your family hasn't added themselves yet." };
      }
      const rel = asked.replace(/^my\s+/, "");
      if (/^my\s+/.test(asked)) {
        const byRel = ctx.family.find((f) => new RegExp(`\\b${esc(rel)}\\b`, "i").test(f.value));
        const ent = ctx.entities.find((e) => e.kind === "person" && e.relationship?.toLowerCase() === rel);
        if (byRel) return { intent, text: byRel.value, action: { type: "open", screen: "people" } };
        if (ent) return { intent, text: `Your ${rel} is ${ent.displayName}.` };
        return { intent, text: `I don't know who your ${rel} is yet. Your family can add them to your memory book.` };
      }
      const person = nameIn(raw, [...familyNames, ...ctx.entities.filter((e) => e.kind === "person").flatMap((e) => [e.displayName, ...e.aliases])]) ?? asked;
      const mems = ctx.family.filter((f) => f.value.toLowerCase().includes(person.toLowerCase()));
      const ent = ctx.entities.find((e) => e.kind === "person" && [e.displayName, ...e.aliases].some((n) => n.toLowerCase() === person.toLowerCase()));
      const lines: string[] = mems.slice(0, 2).map((m) => m.value);
      if (!lines.length && ent?.relationship) lines.push(`${ent.displayName} is your ${ent.relationship}.`);
      const note = ctx.entries.find((e) => e.originalText.toLowerCase().includes(person.toLowerCase()));
      if (!lines.length && !note) return { intent, text: `I don't know ${person} yet. Your family can add them to your memory book.` };
      if (!lines.length && note) return { intent, text: `You told me: “${note.originalText}”`, note: toldWhen(note.recordedAt, zone, now), entryId: note.id };
      return { intent, text: lines.join(" "), action: { type: "open", screen: "people" } };
    }

    case "happened": {
      const day = /\byesterday\b/i.test(raw) ? todayInZone(zone, new Date(now.getTime() - 86400000)) : todayInZone(zone, now);
      const list = ctx.entries.filter((e) => todayInZone(zone, new Date(e.recordedAt)) === day).slice(0, 3);
      const which = /\byesterday\b/i.test(raw) ? "yesterday" : "today";
      if (!list.length) return { intent, text: `You didn't tell me anything ${which}. You can tell me now.` };
      return {
        intent,
        text: `${which === "today" ? "Today" : "Yesterday"} you told me ${list.length === 1 ? "one thing" : `${list.length} things`}. ${list.map((e) => `“${e.originalText}”`).join(" And ")}`,
        action: { type: "open", screen: "diary" },
      };
    }

    case "where": {
      const a = await ctx.recallItem(raw);
      if (a.status === "found") return { intent, text: a.answerText, note: a.sourceQuote ? toldWhen(a.sourceQuote.recordedAt, zone, now) : undefined, entryId: a.fact?.sourceEntryId };
      if (a.status === "ambiguous") return { intent, text: a.answerText };
      const found = await ctx.search(raw);
      if (found.length) return { intent, text: `Here is what you told me: “${found[0].originalText}”`, note: toldWhen(found[0].recordedAt, zone, now), entryId: found[0].id };
      return { intent, text: "I don't know yet. When you find it, just tell me where it is, and I'll remember." };
    }

    case "question": {
      const found = await ctx.search(raw);
      if (found.length) return { intent, text: `Here is what you told me: “${found[0].originalText}”`, note: toldWhen(found[0].recordedAt, zone, now), entryId: found[0].id };
      return { intent, text: "I'm not sure about that. You can ask me about your plans, your family, or where you put something." };
    }

    case "remember":
    default: {
      // A two-word fragment ("No I", "the") is almost always speech cut short: ask, don't save.
      if (clean(raw).split(" ").filter(Boolean).length < 3 && !/\b(in|on|under|at)\b/.test(clean(raw)))
        return { intent: "repeat", text: `Sorry ${name}, I didn't catch all of that. Could you say it again?` };
      const saved = await ctx.remember(raw);
      return { intent: "remember", text: saved.text, entryId: saved.entryId };
    }
  }
}
