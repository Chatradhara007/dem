# Talk to Anchor — understanding tests

How Anchor works out what Rama means, in order:
1. **Gemini Nano** in Chrome (on this device, English) → a structured command (`src/services/understand.ts`).
2. **Gemini online** via Firebase AI Logic, only if "Smarter understanding online" is on (Settings).
   Sends only the one sentence and today's date. Needed for Hindi/Telugu (Nano doesn't speak them).
3. **Offline**: rules (`assistant.ts`, `assistantIndic.ts`) plus a meaning matcher (`semantic.ts`) over `examples.ts`.

The model only decides *what was meant*. Answers come from the diary and the day plan, so it can't invent where the glasses are.
Every model answer is checked (`validate()`): unknown intents, bad times/dates, low confidence and over-long text are thrown away.
A model that takes more than 4 s is skipped for a minute.

## Test sets
- `src/services/examples.ts` — 215 phrases (EN/HI/TE). Rules must get all of them right.
- `src/services/heldout.ts` — 101 English phrases never used to tune anything. This is the honest score.

## Results (30 Nov 2026)
| | score |
|---|---|
| Phrase bank, rules | 215/215 |
| Conversation flows (multi-turn, saves, plans, Hindi, Telugu, model commands) | 36/36 checks |
| Fuzz (12,000 random inputs) | 0 crashes |
| Held-out, rules only | 54–73% |
| Held-out, rules + meaning matcher (no AI) | 75% |
| Held-out, Gemini Nano / Gemini online | run **Settings → Test understanding → Run test** on the demo laptop |

## On the demo laptop
Open Settings → Test understanding → Run test. It reports the AI score and the offline score side by side,
and logs every miss to the console (`console.table`).
