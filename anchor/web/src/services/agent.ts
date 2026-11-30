// Anchor's brain. An AI model (Gemini Nano on this device, or Gemini online) reads what Rama said,
// the conversation so far, her day, her family's notes and the diary notes that matter, and decides
// what to say and what to do. The app then checks every action before doing it:
//   - places of things are always looked up in the diary on this device (never taken from the model),
//   - plans need a real date and time, ticks and cancels need an id that exists, calls need a family name.
// If no model answers in time, Talk falls back to the offline engine (assistant.ts).
import type { Lang } from "../i18n";
import type { AssistantCtx, Reply, ReplyAction } from "./assistant";
import { upcomingVisits } from "./dayPlan";
import { formatTime12, todayInZone } from "./time";
import { answerFromNotes, clearProblem, cloudJson, cloudUnderstandingAllowed, isNanoReady, nanoJson, nanoWarm, noteProblem } from "./understand";
import { detectIntentLocal, respond } from "./assistant";
import { mentionsRelation, spotPerson } from "./people";
import { aboutLabel, isAboutField, loadAbout, mentionsAbout, type AboutField } from "./profile";
import { isQuestion } from "./assistant";

export interface Turn { who: "me" | "anchor"; text: string }

const ACTION_TYPES = ["add_person", "save_note", "add_event", "add_routine", "mark_done", "cancel_event", "call", "find_item", "search_notes", "open", "stop"] as const;
type ActionType = (typeof ACTION_TYPES)[number];

const SCHEMA = {
  type: "object",
  properties: {
    reply: { type: "string" },
    actions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: [...ACTION_TYPES] },
          title: { type: "string" },
          date: { type: "string" },
          time: { type: "string" },
          id: { type: "string" },
          person: { type: "string" },
          relation: { type: "string" },
          about: { type: "string" },
          item: { type: "string" },
          query: { type: "string" },
          screen: { type: "string", enum: ["day", "people", "things", "diary"] },
        },
        required: ["type"],
      },
    },
    sure: { type: "boolean" },
    sources: { type: "array", items: { type: "string" } },
  },
  required: ["reply", "actions", "sure"],
} as const;

interface Action { type: ActionType; relation?: string; about?: string; title?: string; date?: string; time?: string; id?: string; person?: string; item?: string; query?: string; screen?: string }

const LANGUAGE: Record<Lang, string> = { en: "English", hi: "Hindi (Devanagari script)", te: "Telugu (Telugu script)" };

type Size = "cloud" | "full" | "compact" | "tiny";
const LIMITS: Record<Size, { notes: number; turns: number; family: number; plan: number; note: number }> = {
  // Gemini online has room for Rama's whole memory; Nano gets as much as fits.
  cloud: { notes: 80, turns: 8, family: 30, plan: 30, note: 300 },
  full: { notes: 40, turns: 8, family: 12, plan: 20, note: 240 },
  compact: { notes: 5, turns: 4, family: 5, plan: 12, note: 160 },
  tiny: { notes: 2, turns: 2, family: 2, plan: 8, note: 120 },
};

function buildPrompt(raw: string, ctx: AssistantCtx, history: Turn[], notesAll: { id: string; text: string; when: string }[] | null, now: Date, size: Size = "full") {
  const L = LIMITS[size];
  const notes = notesAll ? notesAll.slice(0, L.notes).map((n) => ({ ...n, text: n.text.slice(0, L.note) })) : null;
  const zone = ctx.zone;
  const lang = ctx.lang ?? "en";
  const today = todayInZone(zone, now);
  const clock = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone });
  const weekday = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: zone });
  const week = Array.from({ length: 8 }, (_, i) => {
    const d = new Date(now.getTime() + i * 864e5);
    return `${todayInZone(zone, d)} = ${d.toLocaleDateString("en-GB", { weekday: "long", timeZone: zone })}${i === 0 ? " (today)" : i === 1 ? " (tomorrow)" : ""}`;
  }).join("; ");
  const plan = ctx.items
    .filter((i) => i.kind !== "checkin")
    .slice(0, L.plan)
    .map((i) => `- id=${i.id} ${i.time} ${i.title}${i.kind === "routine" ? " (every day)" : ""}${ctx.states[i.id]?.status === "done" ? " [DONE]" : ""}`)
    .join("\n") || "- nothing";
  const events = ctx.events
    .filter((e) => e.date >= today)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .slice(0, 12)
    .map((e) => `- id=${e.id} ${e.date} ${e.time} ${e.title}`)
    .join("\n") || "- none";
  const visits = upcomingVisits(ctx.proposals, ctx.uid, zone, now)
    .slice(0, 6)
    .map((v) => `- ${v.startDate} ${v.scheduledTime} ${v.title}${v.status === "accepted" ? "" : " (not confirmed yet)"}`)
    .join("\n") || "- none";
  const familyNames = [...new Set([...ctx.members.filter((m) => m.uid !== ctx.uid).map((m) => m.displayName), ...ctx.family.map((f) => f.authorName)])];
  const aboutObj = loadAbout(ctx.uid);
  const about = Object.entries(aboutObj).map(([k, v]) => `- ${aboutLabel(k as AboutField)}: ${v}`).join("\n") || "- nothing yet (the family can add it in My People)";
  const people = (ctx.people ?? []).slice(0, 40).map((p) => `- ${p.name}: ${p.relation}${p.about ? `. ${p.about}` : ""}`).join("\n") || "- none yet";
  const family = ctx.family.slice(0, L.family).map((f) => `- (from ${f.authorName}) ${f.value}`).join("\n") || "- none";
  const things = ctx.entities.filter((e) => e.kind === "item").map((e) => e.displayName).slice(0, 20).join(", ") || "none yet";
  const convo = history.slice(-L.turns).map((t) => `${t.who === "me" ? ctx.name : "Anchor"}: ${t.text}`).join("\n") || "(this is the start)";
  const total = notesAll?.length ?? 0;
  const notesBlock = notes
    ? notes.length
      ? notes.map((n) => `- id=${n.id} (${n.when}) ${n.text}`).join("\n") + (total > notes.length ? `\n(${total - notes.length} older notes not shown)` : "")
      : "- none yet"
    : "- (not shared: use search_notes to look in the diary on the device)";

  const system = `You are Anchor, a warm, patient voice companion for ${ctx.name}, an older person living with memory loss.
${ctx.name} talks to you out loud. Your reply is read aloud, so:
- Reply in ${LANGUAGE[lang]}. One to three short, simple sentences. Use ${ctx.name}'s name sometimes. Be calm and kind.
- Say times like "4 PM" and days like "tomorrow" or "on Friday". No lists, no emojis, no markdown.
- Use ONLY the facts below. Never invent people, plans, places or memories. If you don't know, say so gently and offer what you can do.
- If ${ctx.name} seems scared, lost or confused: reassure them they are safe, say the day and what's next, and offer to call family.
- If something is missing (for example a plan with no time), ask one short question instead of guessing.

Actions (the app does them; only use them when ${ctx.name} clearly wants that):
- add_person {person, relation, about}: ${ctx.name} tells you who someone is ("Rakshit is my aunt's son", "Meena is my neighbour, she visits on Sundays"). relation in "your …" form ("your aunt's son"). The app asks ${ctx.name} to confirm before adding, so keep your reply empty. One person per action. Adding a family member, or saying who someone is, is ALWAYS add_person (never save_note).
- save_note: ${ctx.name} TELLS you something to remember (where a thing is, something that happened, a fact about a person). Your reply confirms it in a few words.
- add_event {title, date YYYY-MM-DD, time HH:MM 24h}: add a one-time plan or reminder. Title short, say "your" not "my" ("Walk with your friends"). A bare hour like "at 4" for an outing means 16:00.
- add_routine {title, time}: something done at that time EVERY day.
- mark_done {id}: ${ctx.name} says they did a planned thing. Use the id from the plan.
- cancel_event {id}: remove a one-time plan. Use the id from the plans.
- call {person}: phone a family member (the "Family who can be called" list).
- find_item {item}: ${ctx.name} asks where a thing is and the notes below don't say. The app searches the whole diary on the device. Leave reply empty.
- search_notes {query}: a question about the diary that the notes below don't answer. Leave reply empty.
- open {screen: day|people|things|diary}: show a screen if it helps.
- stop: ${ctx.name} is finished talking.
Asking about plans is NOT add_event. Questions get an answer, not save_note.

Check before you accept: if what ${ctx.name} says about a person clashes with what the family wrote or the people list
(e.g. "Anya is my daughter" but the family wrote she is the granddaughter), don't add or save it. Gently say what the
family wrote and ask which is right.
The plan shows what is PLANNED, not what happened. Only say ${ctx.name} did something if it is marked [DONE] or a diary
note says so. For "what did I do today", use today's diary notes and the [DONE] items.

Memory: the diary notes below are what ${ctx.name} told you, newest first. Answer from them like a friend who remembers:
"where are my glasses" -> the NEWEST note about the glasses wins ("You put them on the TV last night").
Combine notes when it helps (Rakshit is my aunt's son -> Rakshit's mother is your aunt). Words can differ (specs = glasses).
Put the ids of the notes you used in "sources". Never state a fact that isn't in the notes, the plan or the family notes.
"sure": true if you're confident the reply is right and complete; false if you'd be guessing or the answer may be in notes you can't see.
`;
  const user = `Family who can be called: ${familyNames.join(", ") || "nobody yet"}.
Now: ${weekday}, ${clock}. Dates: ${week}.
Today's plan (times are 24h):
${plan}
One-time plans:
${events}
Family visits:
${visits}
What the family wrote about people:
${family}
People ${ctx.name} told you about (confirmed):
${people}
About ${ctx.name}:
${about}
Things Anchor keeps track of: ${things}
Diary notes ${ctx.name} told you (newest first):
${notesBlock}

Conversation so far:
${convo}

${ctx.name} just said: "${raw}"
Return JSON {"reply": "...", "actions": [...], "sure": true|false, "sources": ["note ids"]}.`;
  return { system, user };
}

const okTime = (t?: string) => !!t && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
function okDate(d: string | undefined, today: string) {
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const x = Date.parse(d + "T00:00:00Z"), t = Date.parse(today + "T00:00:00Z");
  return Number.isFinite(x) && x >= t && x <= t + 366 * 864e5;
}
const clip = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/[*_#`]/g, "").trim().slice(0, n) : "");

/** Is this a question (then nothing gets added)? */
function asks(raw: string, lang: Lang): boolean {
  if (/[?？]\s*$/.test(raw)) return true;
  if (lang === "en") return isQuestion(raw);
  return /^(क्या|कौन|कब|कहाँ|कहां|किधर|कैसे|कितने)|\s(क्या|कौन|कब|कहाँ|कहां|किधर)\s|ఎవరు|ఎప్పుడు|ఎక్కడ|ఏమిటి|ఏంటి|ఎలా/.test(raw);
}

type Facts = { person?: { name: string; relation: string; about?: string }; about?: { field: AboutField; value: string } };

/**
 * One small, focused AI question, asked BEFORE the main reply when Rama states something about a
 * person or about herself: "who is the person and how are they related?" / "which basic fact is this?"
 * Narrow questions are answered far more reliably than picking the right action from a long list.
 * Every answer must be grounded in what was actually said.
 */
async function extractFacts(raw: string, ctx: AssistantCtx, lang: Lang): Promise<Facts | null> {
  const known = [...(ctx.people ?? []).map((p) => `${p.name} (${p.relation})`), ...ctx.members.filter((m) => m.uid !== ctx.uid).map((m) => m.displayName)].join(", ") || "none";
  const prompt = `${ctx.name} said: "${raw}"
1. Does it say who a person is, or ask to add a family member, friend, neighbour, doctor or carer? Then give that person's
NAME exactly as said, and their relation to ${ctx.name} from ${ctx.name}'s side: "your aunt's son", "your granddaughter",
or through someone already known: "Ravi's daughter". People already known: ${known}.
2. Does it tell a basic fact about ${ctx.name} themself? Then give the field (one of: birthday, address, phone, emergency,
doctor, medicines, allergies, blood_group, languages, other) and the value exactly as said.
Leave out anything that wasn't said. Questions are not facts.
JSON: {"person": "", "relation": "", "about_person": "", "field": "", "value": ""}`;
  const schema = { type: "object", properties: { person: { type: "string" }, relation: { type: "string" }, about_person: { type: "string" }, field: { type: "string" }, value: { type: "string" } }, required: ["person", "field"] };
  const parse = (j: unknown): Facts | null => {
    if (!j || typeof j !== "object") return null;
    const o = j as Record<string, unknown>;
    const said = raw.toLowerCase();
    const out: Facts = {};
    const name = clip(o.person, 40), relation = clip(o.relation, 80);
    // Grounding: the name must really be in what was said.
    if (name && relation && said.includes(name.toLowerCase().replace(/^(dr|mrs|mr|ms)\.?\s+/, ""))) {
      let rel = /^(your|my)\b/i.test(relation) || /['’]s\b/.test(relation) || lang !== "en" ? relation.replace(/^my\b/i, "your") : `your ${relation}`;
      const names = [...(ctx.people ?? []).map((p) => p.name), ...ctx.members.map((m) => m.displayName)];
      rel = rel.replace(/^([\p{L}.]+)(?=['’]s\b)/u, (w) => names.find((n) => n.toLowerCase() === w.toLowerCase()) ?? w.charAt(0).toUpperCase() + w.slice(1));
      out.person = { name: name.replace(/^\w/, (c) => c.toUpperCase()), relation: rel, about: clip(o.about_person, 160) || undefined };
    }
    const field = typeof o.field === "string" ? o.field.trim().toLowerCase() : "";
    const value = clip(o.value, 300);
    // Grounding: some word or number of the value must be in what was said.
    if (isAboutField(field) && value && value.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((w) => w.length >= 2 && said.includes(w))) out.about = { field, value };
    return out.person || out.about ? out : null;
  };
  // At most ~6 s in total: this is a quick check before the real reply.
  if (lang === "en" && (await isNanoReady())) {
    const f = parse(await nanoJson([prompt], schema, 3500));
    if (f) return f;
  }
  if (cloudUnderstandingAllowed()) return parse(await cloudJson(prompt, lang === "en" ? 3000 : 6000));
  return null;
}

/** Ask before adding: a person to the family tree, or a basic fact to "About you". */
function confirmFacts(f: Facts, ctx: AssistantCtx, lang: Lang): Reply {
  if (f.person) {
    const { name, relation, about } = f.person;
    const before = (ctx.people ?? []).find((p) => p.name.toLowerCase() === name.toLowerCase());
    return {
      intent: "remember",
      confirm: { type: "person", name, relation, about },
      text: lang === "hi"
        ? `${before ? `अभी ${name} ${before.relation} के रूप में हैं। ` : ""}क्या मैं ${name} को आपके परिवार में जोड़ दूँ — ${relation}? हाँ या नहीं बोलिए।`
        : lang === "te"
          ? `${before ? `ఇప్పుడు ${name} ${before.relation} అని ఉంది. ` : ""}${name}ని మీ కుటుంబంలో చేర్చనా — ${relation}? అవును లేదా కాదు అనండి.`
          : `${before ? `Right now I have ${name} as ${before.relation}. ` : ""}Shall I add ${name} to your family tree, as ${relation}${about ? ` (${about})` : ""}? Please say yes or no.`,
    };
  }
  const { field, value } = f.about!;
  const old = loadAbout(ctx.uid)[field];
  return {
    intent: "remember",
    confirm: { type: "about", field, value },
    text: lang === "hi"
      ? `क्या मैं याद रखूँ — ${aboutLabel(field)}: ${value}? हाँ या नहीं बोलिए।`
      : lang === "te"
        ? `${aboutLabel(field)}: ${value} — గుర్తుంచుకోనా? అవును లేదా కాదు అనండి.`
        : `${old ? `I have your ${aboutLabel(field).toLowerCase()} as ${old}. ` : ""}Shall I remember your ${aboutLabel(field).toLowerCase()} as ${value}? Please say yes or no.`,
  };
}

/** Called when Talk opens: Nano reads Anchor's instructions now, so the first answer is quicker. */
export function agentWarm(ctx: AssistantCtx) {
  if ((ctx.lang ?? "en") !== "en") return;
  void nanoWarm(buildPrompt("", ctx, [], [], ctx.now ?? new Date(), "full").system);
}

/** Questions the clock answers exactly: no model needed, no waiting. */
export async function instantAnswer(raw: string, ctx: AssistantCtx): Promise<Reply | null> {
  if ((ctx.lang ?? "en") !== "en" || raw.split(/\s+/).length > 9) return null;
  const q = raw.replace(/^\s*(hi|hello|hey|good (morning|afternoon|evening)|ok(ay)?|so)\b[,!.\s]*(anchor\b[,!.\s]*)?/i, "").trim() || raw;
  const i = detectIntentLocal(q);
  if (i !== "time" && i !== "date") return null;
  return respond(q, { ...ctx, understood: null });
}

/** The AI turn. Returns null when no model answered usefully; then the offline engine answers. */
export async function agentRespond(raw: string, ctx: AssistantCtx, history: Turn[]): Promise<Reply | null> {
  const started = Date.now();
  const lang = ctx.lang ?? "en";
  const now = ctx.now ?? new Date();
  const today = todayInZone(ctx.zone, now);

  // Rama is telling us about a person or about herself: ask to confirm that first.
  if (!asks(raw, lang) && (mentionsRelation(raw) || mentionsAbout(raw)) && (ctx.lang !== "en" || !/^(i |i'm |i am |i've )?(took|had|have taken|finished|done)\b/i.test(raw))) {
    const f = await extractFacts(raw, ctx, lang).catch(() => null);
    // "Doctor's appointment tomorrow at 4" is a plan, not a profile fact.
    const timed = /\b\d{1,2}(:\d{2})?\s*(a\.?m|p\.?m)\b|\bat \d{1,2}\b|\b(tomorrow|tonight|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week)\b|बजे|कल|परसों|గంటల|రేపు/i.test(raw);
    if (f && timed && !f.person) delete f.about;
    if (f && (f.person || f.about)) {
      const r = confirmFacts(f, ctx, lang);
      r.via = lang === "en" && (await isNanoReady()) ? "nano" : "cloud";
      return r;
    }
  }

  // Rama's whole memory, newest first. Nano gets as much as fits; Gemini online gets all of it.
  const entries = ctx.freshEntries ? await ctx.freshEntries().catch(() => ctx.entries) : ctx.entries;
  ctx = { ...ctx, entries };
  const notes = [...entries]
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    .map((e) => ({
      id: e.id,
      text: e.originalText.slice(0, 400),
      when: new Date(e.recordedAt).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: ctx.zone }),
    }));
  const noteIds = new Set(notes.map((n) => n.id));

  // A model answer is used only if it is well-formed, the model is sure, and any notes it cites exist.
  // Models sometimes write a note id as "id=entry-…" or "[entry-…]": accept those.
  const cleanId = (x: unknown) => String(x).replace(/^\W*(id\s*[=:]\s*)?/i, "").replace(/\W*$/, "");
  const usable = (j: unknown, final = false): j is { reply?: unknown; actions?: unknown; sure?: unknown; sources?: unknown } => {
    if (!j || typeof j !== "object") return false;
    const o = j as { reply?: unknown; actions?: unknown; sure?: unknown; sources?: unknown };
    if (Array.isArray(o.sources)) {
      const cited = o.sources.map(cleanId);
      o.sources = cited.filter((x) => noteIds.has(x));
      // It claims to quote notes that don't exist: an invented fact. Never use it.
      if (cited.length && !(o.sources as string[]).length) return false;
    }
    // Nano may say it isn't sure: then Gemini online gets a go. Gemini online sees everything,
    // so its honest "I don't know" is a better answer than the offline engine.
    if (o.sure === false && !final) return false;
    return typeof o.reply === "string" || Array.isArray(o.actions);
  };

  // Hybrid race: Nano (on this computer) starts first. If it hasn't answered well within a few
  // seconds, Gemini online starts too. The first good answer wins; Nano wins a tie.
  const P = (sz: Size) => buildPrompt(raw, ctx, history, notes, now, sz);
  const system = P("full").system;
  const nanoOn = lang === "en" && (await isNanoReady());
  const cloudOn = cloudUnderstandingAllowed();
  if (!nanoOn && !cloudOn) {
    noteProblem(lang === "en" ? "Gemini Nano isn't available on this computer, and Gemini online is switched off (turn it on in Settings)." : "Hindi and Telugu need Gemini online (Settings), because Gemini Nano doesn't speak them.");
    return null;
  }
  type Out = { json: unknown; source: "nano" | "cloud" } | null;
  const out: Out = await new Promise<Out>((resolve) => {
    let pending = 0, done = false, cloudStarted = false;
    const finish = (o: Out) => { if (!done && o) { done = true; resolve(o); } };
    // Hard limit: Rama never waits more than 12 s; then the offline engine answers.
    setTimeout(() => { if (!done) { done = true; noteProblem("The AI took longer than 12 seconds."); resolve(null); } }, Math.max(4000, 12000 - (Date.now() - started)));
    const settle = () => { if (--pending === 0 && !done) { done = true; resolve(null); } };
    const startCloud = () => {
      if (cloudStarted || !cloudOn || done) return;
      cloudStarted = true; pending++;
      const c = P("cloud");
      cloudJson(`${c.system}\n\n${c.user}`, 8500).then((j) => {
        if (usable(j, true)) finish({ json: j, source: "cloud" });
        else if (j) noteProblem("Gemini online gave an answer Anchor couldn't check, so it wasn't used.");
      }).finally(settle);
    };
    if (nanoOn) {
      pending++;
      nanoJson((["full", "compact", "tiny"] as Size[]).map((sz) => P(sz).user), SCHEMA, 11000, system).then((j) => {
        if (usable(j)) finish({ json: j, source: "nano" });
        else { if (j) noteProblem(cloudOn ? "Gemini Nano wasn't sure, so Gemini online was asked." : "Gemini Nano wasn't sure, and Gemini online is switched off."); startCloud(); }
      }).finally(settle);
      setTimeout(startCloud, 3500);
    } else startCloud();
  });
  if (!out) return null;
  clearProblem();
  const via = out.source;
  const o = out.json as { reply?: unknown; actions?: unknown; sources?: unknown };
  const cited = Array.isArray(o.sources) ? o.sources.map(String).filter((x) => noteIds.has(x)) : [];
  let text = clip(o.reply, 500);
  const actions: Action[] = Array.isArray(o.actions)
    ? (o.actions as Action[]).filter((a) => a && typeof a === "object" && ACTION_TYPES.includes(a.type)).slice(0, 4)
    : [];
  if (!text && !actions.some((a) => a.type === "find_item" || a.type === "search_notes" || a.type === "stop" || a.type === "add_person")) return null;

  let note: string | undefined;
  let entryId: string | undefined;
  let action: ReplyAction | undefined;
  let intent: Reply["intent"] = "question";
  let confirm: Reply["confirm"];
  const familyNames = [...new Set([...ctx.members.filter((m) => m.uid !== ctx.uid).map((m) => m.displayName), ...ctx.family.map((f) => f.authorName)])];

  for (const a of actions) {
    switch (a.type) {
      case "add_person": {
        const name = clip(a.person, 40);
        const relation = clip(a.relation, 80);
        if (!name || !relation) break;
        const about = clip(a.about, 160) || undefined;
        const before = (ctx.people ?? []).find((p) => p.name.toLowerCase() === name.toLowerCase());
        confirm = { type: "person", name, relation, about };
        intent = "remember";
        text = lang === "hi"
          ? `${before ? `अभी मेरे पास ${name} ${before.relation} के रूप में हैं। ` : ""}क्या मैं ${name} को आपके लोगों में जोड़ दूँ — ${relation}? हाँ या नहीं बोलिए।`
          : lang === "te"
            ? `${before ? `ఇప్పుడు ${name} ${before.relation} అని ఉంది. ` : ""}${name}ని మీ మనుషుల్లో చేర్చనా — ${relation}? అవును లేదా కాదు అనండి.`
            : `${before ? `Right now I have ${name} as ${before.relation}. ` : ""}Shall I add ${name} to your people, as ${relation}${about ? ` (${about})` : ""}? Please say yes or no.`;
        break;
      }
      case "save_note": {
        const saved = await ctx.remember(raw);
        entryId = saved.entryId;
        intent = "remember";
        if (!text) text = saved.text;
        break;
      }
      case "add_event": {
        const title = clip(a.title, 60);
        if (!title || !okTime(a.time) || !okDate(a.date, today)) {
          // Never claim a plan was added when it wasn't: ask for what's missing instead.
          if (title && !okTime(a.time)) {
            ctx.setPending?.({ title, date: okDate(a.date, today) ? a.date! : today });
            text = lang === "hi" ? `ठीक है। ${title} किस समय?` : lang === "te" ? `సరే. ${title} ఏ సమయానికి?` : `Okay. At what time should I put ${title}?`;
          } else {
            text = lang === "hi" ? "किस दिन और किस समय?" : lang === "te" ? "ఏ రోజు, ఏ సమయానికి?" : "Which day and what time should I put it?";
          }
          intent = "event";
          break;
        }
        const sourceEntryId = await ctx.saveNote(raw);
        ctx.addEvent({ date: a.date!, time: a.time!, title, sourceEntryId });
        entryId = sourceEntryId;
        intent = "event";
        action = { type: "open", screen: "day" };
        if (lang === "en") note ??= `${a.date === today ? "Today" : new Date(a.date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })} at ${formatTime12(a.time!)}. It's in My day.`;
        break;
      }
      case "add_routine": {
        const title = clip(a.title, 60);
        if (title && okTime(a.time) && ctx.addRoutine) {
          ctx.addRoutine(a.time!, title);
          intent = "routineAdd";
          action = { type: "open", screen: "day" };
        }
        break;
      }
      case "mark_done": {
        const item = ctx.items.find((i) => i.id === a.id);
        if (item) { ctx.markDone(item.id); intent = "done"; }
        else {
          // Not on today's plan, but Rama did it: write it in the diary so "did I…?" can be answered later.
          entryId = await ctx.saveNote(raw);
          intent = "done";
          const at = formatTime12(new Date(now).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: ctx.zone }));
          text = lang === "hi" ? `लिख लिया, ${ctx.name}। यह आज की योजना में नहीं था, पर मैंने ${at} पर नोट कर लिया।` : lang === "te" ? `రాసుకున్నాను, ${ctx.name}. ఇది ఈ రోజు ప్లాన్‌లో లేదు, కానీ ${at}కి నోట్ చేశాను.` : `I've written that down, ${ctx.name}: done at ${at}. It wasn't on today's plan, so I noted it in your diary.`;
        }
        break;
      }
      case "cancel_event": {
        const ev = ctx.events.find((e) => e.id === a.id);
        if (ev) { ctx.removeEvent(ev.id); intent = "cancel"; action = { type: "open", screen: "day" }; }
        else text = lang === "hi" ? "मुझे वह योजना नहीं मिली। कुछ नहीं हटाया।" : lang === "te" ? "ఆ ప్లాన్ కనిపించలేదు. ఏదీ తీసివేయలేదు." : "I couldn't find that plan, so nothing was removed. Your family can change visits for you.";
        break;
      }
      case "call": {
        const who = familyNames.find((n) => a.person && n.toLowerCase() === a.person.toLowerCase().trim()) ?? familyNames.find((n) => a.person && a.person.toLowerCase().includes(n.toLowerCase()));
        if (who) {
          const m = ctx.members.find((x) => x.displayName === who);
          action = { type: "call", name: who, uid: m?.uid };
          intent = "call";
        } else {
          const list = familyNames.join(", ");
          text = lang === "en"
            ? `I can't call ${clip(a.person, 30) || "them"} from here, ${ctx.name}.${list ? ` I can call ${list}.` : ""}`
            : lang === "hi" ? `मैं ${clip(a.person, 30)} को फ़ोन नहीं कर सकता।${list ? ` मैं ${list} को फ़ोन कर सकता हूँ।` : ""}` : `నేను ${clip(a.person, 30)}కి ఫోన్ చేయలేను.${list ? ` ${list}కి చేయగలను.` : ""}`;
        }
        break;
      }
      case "find_item": {
        // Where things are always comes from the diary on this device, never from the model.
        const r = await ctx.recallItem(a.item ? `Where is my ${clip(a.item, 40)}?` : raw);
        intent = "where";
        if (r.status === "found" || r.status === "ambiguous") {
          text = r.answerText;
          entryId = r.fact?.sourceEntryId;
          note = r.sourceQuote ? `You told me this ${new Date(r.sourceQuote.recordedAt).toLocaleString("en-GB", { weekday: "long", hour: "numeric", minute: "2-digit", hour12: true, timeZone: ctx.zone })}.` : undefined;
        } else {
          const found = await ctx.search(a.item || raw).catch(() => []);
          if (found.length) { text = `Here is what you told me: “${found[0].originalText}”`; entryId = found[0].id; }
          else text = lang === "en" ? `I don't know yet, ${ctx.name}. When you find it, just tell me where it is, and I'll remember.` : text || "";
        }
        break;
      }
      case "search_notes": {
        const r = await answerFromNotes(clip(a.query, 200) || raw, notes, ctx.name, lang).catch(() => null);
        if (r) { text = r.text; entryId = r.entryId; note = "From what you told me."; }
        else {
          const found = await ctx.search(clip(a.query, 200) || raw).catch(() => []);
          if (found.length) { text = `Here is what you told me: “${found[0].originalText}”`; entryId = found[0].id; }
          else if (!text) text = lang === "en" ? "I don't have that in your diary yet." : "";
        }
        break;
      }
      case "open":
        if (["day", "people", "things", "diary"].includes(a.screen ?? "")) action ??= { type: "open", screen: a.screen as "day" };
        break;
      case "stop":
        action = { type: "stop" };
        intent = "stop";
        if (!text) text = `Okay, ${ctx.name}. I'm here whenever you need me.`;
        break;
    }
  }
  // The AI saved "Rakshit is my aunt's son" as a plain note: still offer to add Rakshit to People.
  if (!confirm && !asks(raw, lang) && mentionsRelation(raw)) {
    const spotted = lang === "en" ? spotPerson(raw) : null;
    const known = (ctx.people ?? []).some((p) => spotted && p.name.toLowerCase() === spotted.name.toLowerCase() && p.relation.toLowerCase() === spotted.relation.toLowerCase());
    if (spotted && !known) {
      ctx.setPending?.(null);
      confirm = { type: "person", ...spotted };
      intent = "remember";
      text = lang === "hi"
        ? `क्या मैं ${spotted.name} को आपके परिवार में जोड़ दूँ — ${spotted.relation}? हाँ या नहीं बोलिए।`
        : lang === "te"
          ? `${spotted.name}ని మీ కుటుంబంలో చేర్చనా — ${spotted.relation}? అవును లేదా కాదు అనండి.`
          : `Shall I add ${spotted.name} to your family tree, as ${spotted.relation}? Please say yes or no.`;
    }
  }
  if (!text) return null;
  entryId ??= cited[0];
  if (cited.length && !note && intent === "question") note = lang === "hi" ? "आपने मुझे यह बताया था।" : lang === "te" ? "మీరు నాకు ఇది చెప్పారు." : "From what you told me.";
  return { intent, text, note, entryId, action, via, confirm };
}
