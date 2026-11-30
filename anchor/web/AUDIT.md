# Anchor web: end-to-end audit (29 Nov, v13)

## How it was tested
- 69 everyday English phrases, 18 Hindi and 18 Telugu phrases through the conversation brain (`services/assistant.ts`, `services/assistantIndic.ts`), checked by hand.
- 12,000 random inputs (regex characters, emoji, empty text, bad times like "25:00", mixed scripts) in all three languages: 0 crashes, 0 empty replies.
- Browser runs (Chromium, demo data): Today Board in en/hi/te, talk flows, items, negation, appointments, cancel, save-and-find, and a worst-case build where the AI never answers and speech never finishes.

## Fixed in the web app
| Problem | Effect | Fix |
| --- | --- | --- |
| On-device AI calls wait forever when Gemini Nano isn't downloaded | Talk froze on "Thinking…" | Nano readiness check + 4 s cap on private calls, 30 s on family messages (`services/index.ts`) |
| Some voices never report "finished speaking" | Conversation stuck | Per-sentence watchdog; Stop always releases (`speech/webSpeech.ts`) |
| "My glasses are NOT on the table" saved as "on the table" | Wrong answer later | Negation is saved as "not on the table" |
| Appointments ("doctor at 4 pm") saved as plain notes | Plans question said "nothing planned" | Events with time/day go into My day + spoken reminders (30 min before and on time) |
| Routine titles / names with `( ) [ ] * ?` put inside regexes | One bad title could crash the conversation | All user text escaped before RegExp |
| ASCII-only word matching | Telugu/Hindi item names never matched | Unicode-aware matching (`\p{L}`) |
| Online (Google) voices could read answers aloud | Diary words sent to a server | On-device voices only, unless the person opts into online voice |
| "Delete all my private memories" left plan, appointments, ticks, phone numbers | Data left on a shared computer | Clears every `anchor-*` key for that account too |
| Account without a circle role shown the family workspace | Confusing, looked like a bug | "Not in the circle yet" screen with the exact Firestore fix |
| Firestore server timestamps are objects | Memory book could crash on sort | Converted to ISO strings in `services/live.ts` |
| Many phrasing gaps (did I take my tablets, I feel lonely, cancel…, what's my name, is it morning or evening…) | "I'm not sure" or wrong answers | New intents: checkDone, feeling, cancel, self, todo, dayFor |

## For Role 1 (backend: `backend/` on the role1 branch)
1. **Ownership isn't checked.** `update_memory_tx` checks the caller's role but not that a diarist is the memory's `recipientId` or that a contributor is its `authorId`; accept/reject/occurrence don't check the recipient either. Any contributor can revise or revoke another family member's memory.
2. **Demo reset is broken.** `routers/demo.py` looks up `rama@anchor-demo.test` / `anya@anchor-demo.test`; the real users are `diarist@` / `guardian@`. Reset returns 500.
3. **`photoUrl` isn't validated.** Accept only bundled `/photos/...` paths (no outside URLs or tracking pixels).
4. **Proposal `recipientId` isn't validated** as the circle's diarist.
5. **Keep `APP_CHECK_ENFORCE=true` on Render.** Compare the demo admin key with `hmac.compare_digest`.
6. `init.ts` must use `ReCaptchaV3Provider` (v3 key) and the cloud model must not be `gemini-2.5-*` (retired Dec 1).
7. Add security headers in `firebase.json` hosting:
   ```json
   "headers": [{ "source": "**", "headers": [
     { "key": "X-Content-Type-Options", "value": "nosniff" },
     { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
     { "key": "Permissions-Policy", "value": "microphone=(self), camera=(self), geolocation=()" },
     { "key": "X-Frame-Options", "value": "DENY" }
   ]}]
   ```

## Known limits (by design or out of time)
- Telugu/Hindi understanding is rule-based (Gemini Nano doesn't support them); phrases need a native speaker's check.
- Telugu/Hindi spoken answers need a voice for that language on the computer (Windows: Settings → Time & language → Speech → add voice). Otherwise answers show as text.
- On-device listening for Telugu/Hindi depends on Chrome having that language pack; otherwise "online voice typing" (opt-in) is used.
- Reminders only fire while Anchor is open (closed-app reminders are Android's job).
- Private diary is per account in this browser's IndexedDB; anyone with the computer and devtools could read it. It is never uploaded.
