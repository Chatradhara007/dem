// In-app test: run everyday sentences through the AI understanding and through the offline
// matcher, and report both. Lets the team check Gemini Nano / cloud on the demo laptop.
import type { Lang } from "../i18n";
import { detectIntentLocal } from "./assistant";
import { detectIntentIndic } from "./assistantIndic";
import { HI, TE } from "./examples";
import { HELD, HELD_B } from "./heldout";
import { semanticOverride } from "./semantic";
import { understand, understandingMode } from "./understand";

export async function runUnderstandingTest(lang: Lang, progress: (s: string) => void) {
  const set = lang === "hi" ? HI : lang === "te" ? TE : [...HELD, ...HELD_B];
  const mode = await understandingMode(lang);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let ai = 0, aiAnswered = 0, local = 0;
  const misses: string[] = [];
  for (let i = 0; i < set.length; i++) {
    const [q, want] = set[i];
    const u = mode === "device" ? null : await understand(q, lang, zone).catch(() => null);
    if (u) { aiAnswered++; if (u.intent === want) ai++; else misses.push(`“${q}” → ${u.intent}`); }
    const r = lang === "en" ? detectIntentLocal(q) : (() => { const x = detectIntentIndic(q, lang); return semanticOverride(q, lang, x as never) ?? x; })();
    if (r === want) local++;
    if (i % 5 === 4) progress(`Testing… ${i + 1} of ${set.length}`);
  }
  const pct = (n: number) => `${n} of ${set.length} (${Math.round((100 * n) / set.length)}%)`;
  const head = mode === "device" ? "No AI model is ready." : `${mode === "nano" ? "Gemini Nano" : "Gemini online"}: ${pct(ai)}${aiAnswered < set.length ? `, ${set.length - aiAnswered} timed out` : ""}.`;
  progress(`${head} Without AI: ${pct(local)}.`);
  if (misses.length) console.table(misses);
}
