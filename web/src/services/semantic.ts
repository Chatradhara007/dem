// On-device meaning matcher. No model, no network: it compares what Rama said with a few hundred
// example sentences by meaning-bearing words and word pieces (so typos and Hindi/Telugu word
// endings still match), and votes among the closest examples. Used when no AI model is ready.
import type { Intent } from "./assistant";
import type { Lang } from "../i18n";
import { EN, HI, TE } from "./examples";

// Everyday words that mean the same thing for our purposes.
const SYNONYMS: [RegExp, string][] = [
  [/\b(spectacles|specs|eyeglasses|reading glasses|eye glasses)\b/g, "glasses"],
  [/\b(mobile|cell ?phone|smartphone)\b/g, "phone"],
  [/\b(car keys|house keys|door keys)\b/g, "keys"],
  [/\b(frightened|afraid|terrified|nervous|anxious|panicking|panicky)\b/g, "scared"],
  [/\b(don't|do not|can't|cannot) recogni[sz]e\b/g, "don't know where"],
  [/\b(down|low|blue|miserable|gloomy)\b(?! (the|to|by|in|on|there))/g, "sad"],
  [/\b(alone)\b/g, "lonely"],
  [/\b(drop(ping)? (by|in)|pop(ping)? (in|by|over|round)|com(e|ing) (over|round|around|by))\b/g, "coming"],
  [/\b(scrap|call off|calling off|axe|drop the|not going to|no longer going to|not going)\b/g, "cancel"],
  [/\b(cheers|much obliged|appreciate it|ta)\b/g, "thank you"],
  [/\b(meds|medicines|medication|pills|tablets|pill|tablet)\b/g, "medicine"],
  [/\bsupper\b/g, "dinner"],
  [/\b(get|put) (\w+) on the (phone|line)\b/g, "call $2"],
  [/\b(ring up|give (\w+ )?a (ring|call|bell))\b/g, "call"],
  [/\b(mind repeating|once more|one more time|come again|again please)\b/g, "repeat"],
  [/\b(on the cards|lined up|in store|going on|got on|look like|looks like|supposed to)\b/g, "planned"],
  [/\b(how late)\b/g, "what time"],
  [/\b(weekend|weekday)\b/g, "what day"],
  [/\b(could eat|fancy (a|some)|peckish|starving)\b/g, "hungry"],
  [/\b(hurts|hurting|aching|sore)\b/g, "pain"],
];

const STOP = new Set(["the", "a", "an", "is", "are", "was", "to", "of", "and", "it", "this", "that", "on", "in", "for", "with", "at", "be", "so", "just", "um", "uh", "oh", "well", "please", "anchor"]);

export function normalize(text: string, lang: Lang): string {
  let t = text.toLowerCase().replace(/[’']/g, "'").replace(/[“”"(),.!।;:]/g, " ");
  const q = /\?\s*$/.test(t);
  t = t.replace(/\?/g, " ");
  if (lang === "en") {
    t = t.replace(/\b(\w+)'s\b/g, "$1 is").replace(/\bi'm\b/g, "i am").replace(/\b(\w+)n't\b/g, "$1 not").replace(/\b(\w+)'ve\b/g, "$1 have").replace(/\b(\w+)'d\b/g, "$1 would").replace(/\b(\w+)'ll\b/g, "$1 will");
    for (const [rx, to] of SYNONYMS) t = t.replace(rx, to);
  }
  return (t.replace(/\s+/g, " ").trim() + (q ? " QMARK" : "")).trim();
}

type Vec = Map<string, number>;

function features(text: string, lang: Lang): string[] {
  const words = normalize(text, lang).split(" ").filter(Boolean);
  const content = words.filter((w) => !STOP.has(w));
  const f: string[] = [];
  content.forEach((w) => f.push("w:" + w));
  for (let i = 0; i < words.length - 1; i++) f.push("b:" + words[i] + "_" + words[i + 1]);
  if (words[0]) f.push("first:" + words[0]);
  if (words[1]) f.push("first2:" + words[0] + "_" + words[1]);
  for (const w of content) {
    if (w === "QMARK") continue;
    const p = `<${w}>`;
    // Word pieces catch typos and Indic suffixes (కళ్ళద్దాలు / కళ్ళద్దాలను, चश्मा / चश्मे).
    for (let i = 0; i + 3 <= p.length; i++) f.push("c:" + p.slice(i, i + 3));
  }
  return f;
}

interface Model { docs: { vec: Vec; norm: number; intent: Intent }[]; idf: Map<string, number> }
const models: Partial<Record<Lang, Model>> = {};

export const TUNE = { c: 0.1, first: 1.2, b: 1.1, k: 3, top: 1.5 };
function weight(f: string) {
  return f.startsWith("c:") ? TUNE.c : f.startsWith("first") ? TUNE.first : f.startsWith("b:") ? TUNE.b : 1;
}
export function resetModels() { for (const k of Object.keys(models)) delete models[k as Lang]; }

function build(lang: Lang): Model {
  const ex = lang === "hi" ? HI : lang === "te" ? TE : EN;
  const feats = ex.map(([s]) => features(s, lang));
  const df = new Map<string, number>();
  feats.forEach((fs) => new Set(fs).forEach((f) => df.set(f, (df.get(f) ?? 0) + 1)));
  const idf = new Map<string, number>();
  df.forEach((n, f) => idf.set(f, Math.log(1 + ex.length / n)));
  const docs = feats.map((fs, i) => {
    const vec = toVec(fs, idf);
    return { vec, norm: norm(vec), intent: ex[i][1] as Intent };
  });
  return { docs, idf };
}

function toVec(fs: string[], idf: Map<string, number>): Vec {
  const v: Vec = new Map();
  for (const f of fs) {
    const w = (idf.get(f) ?? 0) * weight(f);
    if (w) v.set(f, (v.get(f) ?? 0) + w);
  }
  return v;
}
const norm = (v: Vec) => Math.sqrt([...v.values()].reduce((s, x) => s + x * x, 0)) || 1;

export interface Guess { intent: Intent; score: number; margin: number }

/** Closest meaning among the examples. score is 0..1 similarity; margin is the lead over the runner-up intent. */
export function guessIntent(text: string, lang: Lang, exclude?: string): Guess | null {
  const m = (models[lang] ??= build(lang));
  const v = toVec(features(text, lang), m.idf);
  const n = norm(v);
  const sims: { intent: Intent; s: number }[] = [];
  const ex = lang === "hi" ? HI : lang === "te" ? TE : EN;
  m.docs.forEach((d, i) => {
    if (exclude !== undefined && ex[i][0] === exclude) return; // leave-one-out for testing
    let dot = 0;
    for (const [f, x] of v) { const y = d.vec.get(f); if (y) dot += x * y; }
    sims.push({ intent: d.intent, s: dot / (n * d.norm) });
  });
  sims.sort((a, b) => b.s - a.s);
  const votes = new Map<Intent, number>();
  sims.slice(0, TUNE.k).forEach(({ intent, s }, k) => votes.set(intent, (votes.get(intent) ?? 0) + s * (k === 0 ? TUNE.top : 1)));
  const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  const best = ranked[0][0];
  const score = sims.find((x) => x.intent === best)!.s;
  const total = ranked.reduce((s, [, x]) => s + x, 0) || 1;
  return { intent: best, score, margin: (ranked[0][1] - (ranked[1]?.[1] ?? 0)) / total };
}

/** Rules fell back to "question" or "remember": does meaning clearly point somewhere else? */
export function semanticOverride(text: string, lang: Lang, ruleIntent: Intent): Intent | null {
  if (ruleIntent !== "question" && ruleIntent !== "remember") return null;
  const g = guessIntent(text, lang);
  if (!g || g.intent === ruleIntent) return null;
  // A plain statement stays a diary note unless the match is strong; a question can move more freely.
  const need = ruleIntent === "remember" ? 0.42 : 0.3;
  return g.score >= need && g.margin >= 0.25 ? g.intent : null;
}
