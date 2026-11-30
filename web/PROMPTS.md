# Claude Code prompts for Role 3 (web)

Open a terminal in the repo root, run `claude`, and paste one prompt at a time.
Each prompt is self-contained. Do them in order; prompts 2–4 wait for teammates.

---

## Prompt 1 — now: install, build, push (≈20–30 min, mostly unattended)

```
You are finishing Role 3 (web app) of the Anchor hackathon project. Read web/CLAUDE.md first and follow it strictly.

1. Make sure we're on branch feat/web-workspace (create it from the latest main if needed). If the repo root has no
   LICENSE, do NOT add one (that's shared) — just tell me.
2. cd web && npm install. If a pinned major version doesn't exist or conflicts, pick the nearest working version and
   note it.
3. Run npm run typecheck and npm run build. Fix every error WITHOUT changing behaviour or the rules in CLAUDE.md.
   Only edit Role 3 files. If a fix needs a shared file (shared/contracts or shared/fixtures), stop and tell me.
4. Start npm run dev in the background and confirm http://localhost:5173 serves the page (curl it). Then stop it.
5. Write web/src/services/__smoke__.test.ts ONLY if vitest installs cleanly: test clockFromPhrase
   ("4 pm" -> "16:00", "after lunch" -> ""), suggestDateFromPhrase, guessLocation, and the fixture backend
   (proposeVisit rejects a missing time with VALIDATION_ERROR; updateMemory with a stale baseRevision gives
   CONFLICT_REVISION_MISMATCH). Skip this step if it takes more than 10 minutes.
6. Commit in small commits with clear messages, push feat/web-workspace, and open a DRAFT PR titled
   "Role 3: web caregiver workspace, hybrid importer, private diary (fixtures)". In the PR body list: what works
   on fixtures, what waits on Role 1 (web/src/firebase/*, FastAPI) and Role 2 (storage/engine), and the
   VITE_USE_MOCKS switch.
7. Finish with a short report: build status, anything you changed, anything you couldn't do.
```

---

## Prompt 2 — after Role 1 merges `web/src/firebase/*` and FastAPI runs (≈1 h, you watch the last 15 min)

```
Read web/CLAUDE.md. Role 1 has merged web/src/firebase/{init,aiService,apiClient}.ts and FastAPI is running.

1. git pull origin main into feat/web-workspace and resolve conflicts (Role 1/Role 2 files: keep theirs).
   If Role 1 pushed shared/contracts/types.ts, keep theirs and fix our imports/types to match.
2. Read Role 1's three files. Update ONLY web/src/services/live.ts so it matches their real exports
   (function names, argument order, return shapes, error class). Do not edit web/src/firebase/*.
   If they're missing something we need (e.g. parsePrivateCapture, watchPreference), keep the graceful fallback
   already in live.ts and list the gap for Role 1.
3. Create web/.env.local from .env.example with the values I paste below, VITE_USE_MOCKS=false.
   [PASTE FIREBASE CONFIG + VITE_API_BASE_URL + RECAPTCHA KEY HERE]
4. npm run typecheck && npm run build, fix errors (Role 3 files only).
5. Run npm run dev. Tell me the App Check debug token line to look for in the browser console so I can register it
   in Firebase Console → App Check → Manage debug tokens.
6. Give me a 6-step manual test I can do in 10 minutes:
   sign in as Anya → Family message → Read message (badge must show the real route) → fill date/time → Send →
   proposal appears under Shared plans as "Waiting for Rama"; sign in as Rama → approve a memory; check that
   Chrome DevTools Network shows NO request containing diary text when saving/asking in Private diary.
7. Commit, push, update the draft PR.
```

---

## Prompt 3 — after Role 2 merges the local engine/store (≈30 min)

```
Read web/CLAUDE.md. Role 2 has merged shared/engine/* and/or web/src/storage/localDiaryDb.ts.

1. git pull origin main into feat/web-workspace.
2. Read Role 2's API. If web/src/storage/localDiaryDb.ts already exports createLocalDiary(uid) returning our
   LocalDiary interface (web/src/services/localDiary.ts), nothing to do. Otherwise write an adapter
   web/src/services/role2Adapter.ts that implements LocalDiary using Role 2's functions, and make openLocalDiary()
   use it. Keep the interim store as the fallback if Role 2's code throws.
3. Verify the acceptance scenario by writing a small test or a dev-only script against the adapter:
   save "My glasses are in the blue case" (yesterday), "I put my glasses in the handbag" (now),
   "Yesterday the glasses were in the case" (recorded now, event yesterday) → asking "Where are my spectacles?"
   must answer handbag, quote the handbag note, and list the older notes. An unknown item must answer
   "I could not find that in this diary."
4. typecheck + build, commit, push, update the PR.
```

---

## Prompt 4 — final evening: production build + hosting (≈45 min, you check in incognito)

```
Read web/CLAUDE.md. We are deploying the web app for judging.

1. Pull main. Confirm .env.production (NOT committed) has the production Firebase config, VITE_USE_MOCKS=false,
   the deployed FastAPI URL and the reCAPTCHA Enterprise site key. Show me which keys are set (not the values).
2. npm run build. Confirm dist/ contains sw.js and photos/.
3. Check firebase.json (Role 1 owns it) serves web/dist with an SPA rewrite to /index.html. If it doesn't, tell me
   the exact change to ask Role 1 for — don't edit it yourself unless I say so.
4. Run firebase deploy --only hosting (ask me before running it). Print the hosted URL.
5. Write a "Web app — for judges" section into web/README.md: hosted URL, Chrome 139+ and the
   chrome://flags/#prompt-api-for-gemini-nano-multimodal-input flag, "Diagnostics → Prepare on-device AI",
   the two fictional logins (I'll paste passwords), what ON_DEVICE vs IN_CLOUD means and how to see both
   (one Chrome profile with the flag, one without), and that private diary notes never leave the browser.
6. Commit, push, mark the PR ready for review.
```

---

## Things only you can do (≈1.5 h total, spread out)

- [ ] Tonight (10 min): Chrome 139+ → enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` → relaunch →
      open the app → Diagnostics → **Prepare on-device AI** (needs ~22 GB free disk; downloads in the background).
- [ ] Tonight (2 min): make a second Chrome profile **without** the flag — this is where IN_CLOUD shows for the demo.
- [ ] After Prompt 2 (15 min): register the App Check debug token; run the 6-step manual test.
- [ ] Tomorrow evening (20 min): open the hosted URL in incognito with both judge logins.
- [ ] Demo video segment 1:30–2:00: same family message → ON_DEVICE in profile 1, IN_CLOUD in profile 2 →
      fill the time → Send → it appears in Shared plans.
