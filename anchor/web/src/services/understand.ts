// Understanding: turn whatever Rama says into one structured command.
//   1. Gemini Nano in Chrome (on this device, English) — nothing leaves the device.
//   2. Cloud Gemini through Firebase AI Logic — only if Rama's family switched on "Smarter
//      understanding". Only the one sentence and today's date are sent. Never the diary.
//   3. Otherwise null: the on-device meaning matcher and rules take over (see semantic.ts).
// The model only decides WHAT was meant. Answers still come from the diary and the day plan,
// so the model can never invent where the glasses are.
import type { Intent } from "./assistant";
import type { Lang } from "../i18n";
import { todayInZone } from "./time";

export interface Understood {
  intent: Intent;
  item?: string;
  place?: string;
  negated?: boolean;
  title?: string;
  date?: string; // YYYY-MM-DD
  time?: string; // HH:MM, 24 h
  person?: string;
  confidence?: number;
  source: "nano" | "cloud";
}

export const INTENTS: Intent[] = [
  "where", "remember", "plans", "dayFor", "visitors", "who", "self", "time", "date", "help", "feeling",
  "done", "checkDone", "event", "routineAdd", "itemTime", "todo", "cancel", "call", "happened",
  "repeat", "thanks", "greeting", "stop", "question",
];

const GUIDE = `You help an older person who lives with memory loss. They speak to their diary assistant.
Turn ONE sentence into a JSON command. Never answer the sentence. Never invent facts.
Intents:
- where: asks where a thing is, or says a thing is lost/missing ("my keys are missing", "glasses?")
- remember: tells where a thing is, or tells something that happened (a diary note)
- plans: ASKS what to do now / today / next / what's left (a question, nothing to add)
- dayFor: asks about plans on another day (tomorrow, Monday…)
- visitors: asks who is coming / when someone will visit
- who: asks who a person is, or how people are related ("who is Rakshit's mom?")
- self: asks own name, address or age
- time: asks the time. date: asks the day, date, month, year, weekend, morning or night
- help: scared, lost, confused, doesn't know where they are, needs someone
- feeling: says how they feel (sad, lonely, hungry, tired, pain, cold, headache…) or asks what to eat
- done: says they finished something (had lunch, took tablets, walk done)
- checkDone: asks whether they already did something
- event: wants a one-time plan or reminder ADDED. If they ask you to add, put, set, book, plan or remind,
  it is event even when the sentence contains the word "plan" or "today" (appointment, visit, meeting, "remind me at 6 to…")
- routineAdd: tells a thing they do at a time EVERY day ("I usually have lunch around 1")
- itemTime: asks the usual time of a daily thing ("when is lunch?", "what time do I sleep?")
- todo: something to do with no time ("I need to buy milk")
- cancel: remove a plan ("scrap the dentist", "I'm not going to the bank anymore")
- call: wants to phone or talk to someone
- happened: asks what they did or said today/yesterday
- repeat, thanks, greeting, stop (finished talking): conversation
- question: any other question
Fields (leave out what was not said):
item: the thing (e.g. "glasses"); place: where it is, with its preposition (e.g. "on the table");
negated: true if they say it is NOT there; title: short plan or thing name, say "your" not "my"
(e.g. "Doctor's appointment", "Meet your friend", "Lunch"); date: YYYY-MM-DD; time: HH:MM 24-hour
(a bare "at 4" for a visit or appointment means 16:00; for waking or breakfast it means 04:00 only if they say am);
person: a person's name or relation. Write item, place and title in the same language the person used.
confidence: 0 to 1.`;

const SCHEMA = {
  type: "object",
  properties: {
    intent: { type: "string", enum: INTENTS },
    item: { type: "string" },
    place: { type: "string" },
    negated: { type: "boolean" },
    title: { type: "string" },
    date: { type: "string" },
    time: { type: "string" },
    person: { type: "string" },
    confidence: { type: "number" },
  },
  required: ["intent"],
} as const;

const EXAMPLES: [string, Record<string, unknown>][] = [
  ["Can you add another plan for today at 9 pm to go for a walk with my friends", { intent: "event", title: "Walk with your friends", date: "<today>", time: "21:00", confidence: 0.95 }],
  ["what's my plan at 9 pm", { intent: "plans", time: "21:00", confidence: 0.9 }],
  ["who is Rakshit's mom", { intent: "who", person: "Rakshit", confidence: 0.9 }],
  ["Rakshit is my aunt's son", { intent: "remember", confidence: 0.9 }],
  ["where on earth did my spectacles go", { intent: "where", item: "glasses", confidence: 0.95 }],
  ["kept the keys on the hook by the door", { intent: "remember", item: "keys", place: "on the hook by the door", confidence: 0.95 }],
  ["my purse isn't in the cupboard", { intent: "remember", item: "purse", place: "in the cupboard", negated: true, confidence: 0.9 }],
  ["got a dentist thing on monday at 10", { intent: "event", title: "Dentist", date: "<monday>", time: "10:00", confidence: 0.9 }],
  ["I tend to have lunch around 1", { intent: "routineAdd", title: "Lunch", time: "13:00", confidence: 0.9 }],
  ["is Anya dropping by", { intent: "visitors", person: "Anya", confidence: 0.9 }],
  ["get Anya on the phone", { intent: "call", person: "Anya", confidence: 0.95 }],
  ["medicines done", { intent: "done", title: "medicine", confidence: 0.9 }],
  ["how does my day look", { intent: "plans", confidence: 0.9 }],
  ["I don't recognise this place", { intent: "help", confidence: 0.95 }],
];

// ---------------- validation: the model's output is never trusted as-is ----------------
const short = (v: unknown, n = 80) => (typeof v === "string" && v.trim() && v.length <= n ? v.trim() : undefined);

export function validate(raw: unknown, source: Understood["source"], todayIso: string): Understood | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const intent = o.intent as Intent;
  if (!INTENTS.includes(intent)) return null;
  const u: Understood = { intent, source };
  u.item = short(o.item, 40);
  u.place = short(o.place, 80);
  u.title = short(o.title, 60);
  u.person = short(o.person, 40);
  if (o.negated === true) u.negated = true;
  if (typeof o.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(o.time)) u.time = o.time;
  if (typeof o.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.date)) {
    const d = Date.parse(o.date + "T00:00:00Z"), t = Date.parse(todayIso + "T00:00:00Z");
    if (Number.isFinite(d) && d >= t - 7 * 864e5 && d <= t + 366 * 864e5) u.date = o.date;
  }
  if (typeof o.confidence === "number") u.confidence = Math.max(0, Math.min(1, o.confidence));
  // Commands that need details they don't have are handed back to the rules.
  if (intent === "event" && !u.title) return null;
  if (intent === "routineAdd" && (!u.title || !u.time)) return null;
  if (intent === "remember" && u.item && !u.place) delete u.item;
  if ((u.confidence ?? 1) < 0.5) return null;
  return u;
}

// ---------------- settings ----------------
const CLOUD_KEY = "anchor-gemini-online";
/**
 * Hybrid by default: Gemini Nano on this computer answers when it can; Gemini online (Firebase AI
 * Logic) takes over when Nano can't. Switching this off keeps everything on this computer.
 */
export function cloudUnderstandingAllowed(): boolean {
  try { return localStorage.getItem(CLOUD_KEY) !== "0"; } catch { return true; }
}
export function setCloudUnderstandingAllowed(on: boolean) {
  try { on ? localStorage.removeItem(CLOUD_KEY) : localStorage.setItem(CLOUD_KEY, "0"); } catch { /* private mode */ }
}

const NOTES_KEY = "anchor-cloud-notes";
/** One switch now: when Gemini online is allowed, it may read the notes it needs to answer. */
export function cloudNotesAllowed(): boolean {
  void NOTES_KEY;
  return cloudUnderstandingAllowed();
}
export function setCloudNotesAllowed(on: boolean) {
  try { on ? localStorage.setItem(NOTES_KEY, "1") : localStorage.removeItem(NOTES_KEY); } catch { /* private mode */ }
}

export interface Reasoned { text: string; entryId?: string; source: "nano" | "cloud" }
export interface NoteIn { id: string; text: string; when: string }

const ANSWER_SCHEMA = {
  type: "object",
  properties: { known: { type: "boolean" }, answer: { type: "string" }, note: { type: "integer" } },
  required: ["known"],
} as const;

function reasonPrompt(question: string, notes: NoteIn[], name: string, lang: Lang) {
  const language = lang === "hi" ? "Hindi" : lang === "te" ? "Telugu" : "English";
  return `You are Anchor, a kind diary companion for ${name}, who lives with memory loss.
Answer ${name}'s question using ONLY the notes below, which ${name} told you. In the notes "I", "me" and "my" mean ${name}.
You may combine notes and reason simply (for example: if "Rakshit is my aunt's son", then Rakshit's mother is ${name}'s aunt).
Never guess or add anything the notes don't say. If the notes don't answer it, set known to false.
Speak to ${name} as "you", in ${language}, in one or two short sentences.
Return JSON: {"known": true|false, "answer": "...", "note": number of the note you used most}.
Notes:
${notes.map((n, i) => `${i + 1}. (${n.when}) ${n.text}`).join("\n")}
Question: ${question}
JSON:`;
}

/** Answer a question from a few of Rama's own notes. On this device with Nano; online only if allowed. */
export async function answerFromNotes(question: string, notes: NoteIn[], name: string, lang: Lang): Promise<Reasoned | null> {
  if (!notes.length) return null;
  const p = reasonPrompt(question, notes.slice(0, 8), name, lang);
  const check = (o: unknown, source: Reasoned["source"]): Reasoned | null => {
    if (!o || typeof o !== "object") return null;
    const r = o as { known?: unknown; answer?: unknown; note?: unknown };
    const text = short(r.answer, 300);
    if (r.known !== true || !text) return null;
    const i = typeof r.note === "number" ? r.note - 1 : -1;
    return { text, entryId: notes[i]?.id ?? notes[0].id, source };
  };
  if (lang === "en" && (await nanoReady())) {
    const r = await withTimeout(
      nanoPrompt(p, ANSWER_SCHEMA),
      6000,
    );
    const a = check(r, "nano");
    if (a) return a;
  }
  if (!cloudNotesAllowed()) return null;
  const m = await getCloudModel();
  if (!m) return null;
  const r = await withTimeout(m.generateContent(p).then((x) => parseJson(x.response.text())), 6000);
  return check(r, "cloud");
}

function prompt(text: string, lang: Lang, zone: string, now: Date) {
  const today = todayInZone(zone, now);
  const weekday = now.toLocaleDateString("en-GB", { weekday: "long", timeZone: zone });
  const monday = nextWeekday(today, 1);
  const ex = EXAMPLES.map(([s, j]) => `Sentence: ${s}\nJSON: ${JSON.stringify(j).replace("<monday>", monday).replace("<today>", today)}`).join("\n");
  const language = lang === "hi" ? "Hindi" : lang === "te" ? "Telugu" : "English";
  return `${GUIDE}\nToday is ${weekday}, ${today}.\n${ex}\nThe next sentence is in ${language}.\nSentence: ${text}\nJSON:`;
}

function nextWeekday(todayIso: string, dow: number) {
  const d = new Date(todayIso + "T12:00:00Z");
  const add = ((dow - d.getUTCDay() + 7) % 7) || 7;
  return new Date(d.getTime() + add * 864e5).toISOString().slice(0, 10);
}

function parseJson(s: string): unknown {
  const m = s.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

// ---------------- 1. Gemini Nano (Chrome Prompt API) ----------------
// Web pages get Nano from Chrome 148 (or with chrome://flags on older Chrome). The model downloads
// once per site, and only after a tap (user activation). Web pages don't take temperature/topK.
type LMSession = {
  prompt(t: string, o?: unknown): Promise<string>;
  clone?(): Promise<LMSession>;
  destroy?(): void;
  // Chrome renamed these over time; support both.
  contextWindow?: number; inputQuota?: number; contextUsage?: number; inputUsage?: number;
  measureContextUsage?(t: string, o?: unknown): Promise<number>; measureInputUsage?(t: string, o?: unknown): Promise<number>;
};
type LMApi = { availability(o?: unknown): Promise<string>; create(o?: unknown): Promise<LMSession> };
const lm = () => (globalThis as unknown as { LanguageModel?: LMApi }).LanguageModel;
const LANG_OPTS = { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] };
let nanoBase: Promise<LMSession | null> | null = null;
let nanoReadyAt = 0;
let nanoOk = false;
let nanoState = "unknown";
let lastProblem = "";

function problem(msg: string) {
  if (msg !== lastProblem) console.warn("[anchor] AI:", msg);
  lastProblem = msg;
}
/** Why the last AI attempt didn't answer, in plain words (empty if it did). */
export function aiProblem(): string { return lastProblem; }

export function nanoExplain(state: string): string {
  switch (state) {
    case "available": return "Gemini Nano is ready on this computer.";
    case "no-api": return "This Chrome doesn't offer Gemini Nano to web pages. Update Chrome to version 148 or newer (or turn on chrome://flags/#prompt-api-for-gemini-nano and #optimization-guide-on-device-model, then relaunch).";
    case "downloadable": return "Gemini Nano isn't downloaded for Anchor yet. Press “Get Gemini Nano” in Settings once.";
    case "downloading": return "Gemini Nano is downloading. Keep Chrome open; it can take a while.";
    case "unavailable": return "This computer can't run Gemini Nano. It needs 16 GB RAM and 4+ cores (or a GPU with more than 4 GB), and 22 GB free disk. chrome://on-device-internals shows the exact reason.";
    default: return `Gemini Nano check: ${state}`;
  }
}

export async function nanoStatus(): Promise<string> {
  const api = lm();
  if (!api) return (nanoState = "no-api");
  try { nanoState = (await withTimeout(api.availability(LANG_OPTS), 3000)) ?? "timeout"; }
  catch (e) { nanoState = `error: ${(e as Error).message}`; }
  return nanoState;
}

async function nanoReady(): Promise<boolean> {
  if (Date.now() - nanoReadyAt < 30_000) return nanoOk;
  nanoReadyAt = Date.now();
  const s = await nanoStatus();
  nanoOk = s === "available";
  if (!nanoOk) problem(nanoExplain(s));
  return nanoOk;
}

async function nanoSession(): Promise<LMSession | null> {
  nanoBase ??= lm()!
    .create(LANG_OPTS)
    .catch((e: Error) => { problem(`Gemini Nano couldn't start: ${e.name}: ${e.message}`); return null; });
  const base = await nanoBase;
  if (!base) { nanoBase = null; return null; }
  return base.clone ? base.clone().catch(() => base) : base;
}

/** Pick the longest prompt that fits Nano's context window (prompts are ordered longest first). */
async function fitting(session: LMSession, texts: string[], schema: object): Promise<string | null> {
  const win = (session.contextWindow ?? session.inputQuota ?? 0) - (session.contextUsage ?? session.inputUsage ?? 0);
  const measure = session.measureContextUsage ?? session.measureInputUsage;
  if (!win || win <= 0 || !measure) return texts[0];
  for (const t of texts) {
    try {
      const used = await measure.call(session, t, { responseConstraint: schema, omitResponseConstraintInput: true });
      if (used <= win * 0.85) return t;
    } catch { return texts[texts.length - 1]; }
  }
  problem(`What Anchor needs to tell Gemini Nano is too long for it (window ${win}).`);
  return null;
}

// Sessions that have already read a fixed system prompt. Cloning one keeps what it has read,
// so each turn only processes the new part. This is what makes Nano fast enough to talk to.
const nanoSystems = new Map<string, Promise<LMSession | null>>();
function nanoBaseFor(system: string): Promise<LMSession | null> {
  let p = nanoSystems.get(system);
  if (!p) {
    p = lm()!
      .create({ ...LANG_OPTS, initialPrompts: [{ role: "system", content: system }] })
      .catch((e: Error) => { problem(`Gemini Nano couldn't start: ${e.name}: ${e.message}`); nanoSystems.delete(system); return null; });
    nanoSystems.set(system, p);
    if (nanoSystems.size > 4) nanoSystems.delete(nanoSystems.keys().next().value!);
  }
  return p;
}
/** Let Nano read Anchor's instructions ahead of time (call when Talk opens). */
export async function nanoWarm(system: string): Promise<void> {
  if (await nanoReady()) await nanoBaseFor(system);
}

async function nanoPrompt(textOrList: string | string[], schema: object, system?: string): Promise<unknown> {
  let session: LMSession | null;
  if (system) {
    const base = await nanoBaseFor(system);
    session = base ? (base.clone ? await base.clone().catch(() => null) : null) : null;
    if (!session) return null;
  } else session = await nanoSession();
  if (!session) return null;
  const text = await fitting(session, Array.isArray(textOrList) ? textOrList : [textOrList], schema);
  if (!text) return null;
  try {
    const out = await session.prompt(text, { responseConstraint: schema, omitResponseConstraintInput: true });
    const j = parseJson(out);
    if (!j) problem(`Gemini Nano answered, but not in the expected format: ${out.slice(0, 120)}`);
    return j;
  } catch (e) {
    problem(`Gemini Nano failed: ${(e as Error).name}: ${(e as Error).message}`);
    nanoBase = null;
    return null;
  } finally {
    if (system) session.destroy?.();
    else nanoBase?.then((b) => { if (b && session !== b) session.destroy?.(); });
  }
}

/** Download / start Gemini Nano. Call it from a tap: Chrome only downloads after user activation. */
export async function nanoPrepare(onProgress?: (pct: number) => void): Promise<string> {
  const api = lm();
  if (!api) return nanoExplain("no-api");
  try {
    const s = await api.create({
      ...LANG_OPTS,
      monitor(m: EventTarget) {
        m.addEventListener("downloadprogress", (e) => onProgress?.(Math.round(((e as unknown as { loaded: number }).loaded ?? 0) * 100)));
      },
    });
    s.destroy?.();
  } catch (e) {
    return `Couldn't get Gemini Nano: ${(e as Error).name}: ${(e as Error).message}`;
  }
  nanoReadyAt = 0;
  return nanoExplain(await nanoStatus());
}

/** One tiny prompt, to prove Nano really answers on this computer. */
export async function nanoTry(): Promise<string> {
  if (!(await nanoReady())) return nanoExplain(nanoState);
  const t0 = Date.now();
  const j = await withTimeout(nanoPrompt('Say hello to Rama in five words. JSON: {"reply": "..."}', { type: "object", properties: { reply: { type: "string" } }, required: ["reply"] }), 20000);
  const ms = Date.now() - t0;
  const r = j && typeof j === "object" ? (j as { reply?: string }).reply : null;
  return r ? `Gemini Nano answered in ${(ms / 1000).toFixed(1)} s: “${r}”` : `Gemini Nano didn't answer: ${lastProblem || "timed out"}`;
}

async function viaNano(text: string, zone: string, now: Date): Promise<unknown> {
  if (!(await nanoReady())) return null;
  return nanoPrompt(prompt(text, "en", zone, now), SCHEMA);
}

// ---------------- 2. Cloud Gemini (opt-in) ----------------
const firebaseModules = import.meta.glob("../firebase/init.ts");
type CloudModel = { generateContent(p: string): Promise<{ response: { text(): string } }> };
let cloudModel: Promise<CloudModel | null> | null = null;
const cloudModels = new Map<string, Promise<CloudModel | null>>();

/** Your chosen model first; if Google says it's overloaded, these step in. */
export function cloudModelChain(): string[] {
  // Flash-Lite first: it answers in a second or two. A slower model only if you picked one.
  const chosen = (import.meta.env?.VITE_CLOUD_MODEL as string | undefined) || "gemini-3.5-flash-lite";
  return [...new Set(["gemini-3.5-flash-lite", chosen, "gemini-3.5-flash"])];
}
let lowThinking = true; // switched off automatically if a model refuses the setting

async function getCloudModel(name?: string): Promise<CloudModel | null> {
  // Browser tests put a stand-in model here; the real app never sets it.
  const stand = (globalThis as unknown as { __anchorTestCloud?: Awaited<typeof cloudModel> }).__anchorTestCloud;
  if (stand) return stand;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
  const load = firebaseModules["../firebase/init.ts"];
  if (!load) { problem("Gemini online: src/firebase/init.ts is missing."); return null; }
  const model = name ?? cloudModelChain()[0];
  if (!cloudModels.has(model)) cloudModels.set(model, (async () => {
    try {
      const [{ ai }, fai] = (await Promise.all([load(), import("firebase/ai")])) as [{ ai: unknown }, typeof import("firebase/ai")];
      // Plain cloud model: works in every firebase/ai version (no hybrid "mode" needed here,
      // because Anchor itself decides when to use Nano and when to go online).
      // Low thinking: a talking companion needs a quick answer, not long deliberation.
      const thinking = lowThinking ? { thinkingConfig: { thinkingLevel: (fai as unknown as { ThinkingLevel?: { LOW?: string } }).ThinkingLevel?.LOW ?? "LOW" } } : {};
      return fai.getGenerativeModel(ai as never, { model, generationConfig: { temperature: 0.2, responseMimeType: "application/json", ...thinking } } as never) as never;
    } catch (e) {
      problem(`Gemini online couldn't start: ${(e as Error).message}`);
      return null;
    }
  })());
  const m = await cloudModels.get(model)!;
  if (!m) cloudModels.delete(model);
  void cloudModel;
  return m;
}

async function viaCloud(text: string, lang: Lang, zone: string, now: Date): Promise<unknown> {
  if (!cloudUnderstandingAllowed()) return null;
  const m = await getCloudModel();
  if (!m) return null;
  const r = await m.generateContent(prompt(text, lang, zone, now));
  return parseJson(r.response.text());
}

/** Gemini Nano only (English). Tries the prompts longest-first and uses the first that fits. */
export async function nanoJson(texts: string[], schema: object, timeoutMs: number, system?: string): Promise<unknown> {
  if (!(await nanoReady())) return null;
  const t0 = Date.now();
  const r = await withTimeout(nanoPrompt(texts, schema, system), timeoutMs);
  if (r) return r;
  if (Date.now() - t0 >= timeoutMs - 100) { problem(`Gemini Nano took longer than ${timeoutMs / 1000} s`); nanoOk = false; nanoReadyAt = Date.now() + 30_000; }
  return null;
}

/** Gemini online via Firebase AI Logic. */
export async function cloudJson(text: string, timeoutMs: number): Promise<unknown> {
  const deadline = Date.now() + timeoutMs;
  for (const name of cloudModelChain()) {
    const m = await getCloudModel(name);
    if (!m) { if (!lastProblem.startsWith("Gemini online")) problem("Gemini online isn't connected: check the Firebase settings in .env.local (and App Check)."); return null; }
    let busy = false;
    const r = await withTimeout(
      m.generateContent(text).then((x) => parseJson(x.response.text())).catch((e: Error) => {
        if (lowThinking && /thinking/i.test(e.message)) { lowThinking = false; cloudModels.clear(); busy = true; }
        else busy = /\b(500|503|429)\b|high demand|overloaded|unavailable|exhausted/i.test(e.message);
        problem(`Gemini online (${name}) failed: ${e.message}`);
        return null;
      }),
      // Each model gets a fair slot; a model that hangs is swapped for the next one.
      Math.max(2000, Math.min(8000, deadline - Date.now())),
    );
    if (r) return r;
    if (Date.now() >= deadline) break;
    if (!busy) console.info(`[anchor] ${name} was slow, trying the next model`);
    console.info(`[anchor] ${name} is busy, trying the next model`);
  }
  if (!lastProblem.startsWith("Gemini online")) problem(`Gemini online didn't answer within ${timeoutMs / 1000} s.`);
  return null;
}

export function noteProblem(msg: string) { problem(msg); }
export async function isNanoReady(): Promise<boolean> { return nanoReady(); }
export function clearProblem() { lastProblem = ""; }

/** Run one prompt that must return JSON: Gemini Nano on this device first (English), then Gemini online. */
export async function generateJson(
  text: string | string[],
  schema: object,
  lang: Lang,
  opts: { timeoutMs: number; cloud: boolean },
): Promise<{ json: unknown; source: "nano" | "cloud" } | null> {
  if (lang === "en" && (await nanoReady())) {
    const t0 = Date.now();
    const r = await withTimeout(
      nanoPrompt(text, schema),
      opts.timeoutMs,
    );
    if (r) { lastProblem = ""; return { json: r, source: "nano" }; }
    if (Date.now() - t0 >= opts.timeoutMs - 100) { problem(`Gemini Nano took longer than ${opts.timeoutMs / 1000} s`); nanoOk = false; nanoReadyAt = Date.now() + 30_000; }
  }
  if (!opts.cloud) return null;
  const m = await getCloudModel();
  if (!m) { if (!lastProblem) problem("Gemini online isn't connected (Firebase not set up)."); return null; }
  const r = await withTimeout(
    m.generateContent(Array.isArray(text) ? text[0] : text).then((x) => parseJson(x.response.text())).catch((e: Error) => { problem(`Gemini online failed: ${e.message}`); return null; }),
    opts.timeoutMs + 2000,
  );
  if (r) lastProblem = "";
  return r ? { json: r, source: "cloud" } : null;
}

/** Best structured reading of what was said, or null when no model is available in time. */
export async function understand(text: string, lang: Lang, zone: string, now = new Date()): Promise<Understood | null> {
  const s = text.trim();
  if (!s || s.length > 300) return null;
  const today = todayInZone(zone, now);
  if (lang === "en") {
    const t0 = Date.now();
    const r = await withTimeout(viaNano(s, zone, now), 4000);
    // Too slow (busy or still loading): don't make Rama wait on it again for a minute.
    if (r === null && Date.now() - t0 >= 3900) { nanoOk = false; nanoReadyAt = Date.now() + 30_000; }
    const u = validate(r, "nano", today);
    if (u) return u;
  }
  const c = await withTimeout(viaCloud(s, lang, zone, now), 5000);
  return validate(c, "cloud", today);
}

/** For Settings: what will understand Rama right now. */
export async function understandingMode(lang: Lang): Promise<"nano" | "cloud" | "device"> {
  if (lang === "en" && (await nanoReady())) return "nano";
  if (cloudUnderstandingAllowed()) return "cloud";
  return "device";
}
