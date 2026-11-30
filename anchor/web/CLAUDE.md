# Anchor web app — rules for Claude Code (Role 3)

Anchor is a privacy-first memory companion for people with mild-to-moderate dementia, built for the
Firebase #BuildHybridAI hackathon (deadline Dec 1, 2026, 03:30 IST). This folder is the Chrome web app:
diarist app (private diary with voice + read-aloud), family workspace, hybrid family-message importer, diagnostics.

The team's single source of truth is the "Anchor — Final Integration Document". If anything here conflicts
with it, the document wins. Ask before changing a shared contract.

## Ownership — do not edit outside Role 3's folders
- Role 3 (this work): `web/src/ui/`, `web/src/speech/`, `web/src/services/`, `web/public/`, `web/index.html`,
  `web/vite.config.ts`, `web/tsconfig.json`, `web/package.json`, `web/CLAUDE.md`, `web/PROMPTS.md`.
- Role 1: `web/src/firebase/` (init.ts, aiService.ts, apiClient.ts), `backend/`, `firebase.json`, `firestore.rules`,
  `shared/contracts/`. Never edit these; adapt `web/src/services/live.ts` to whatever Role 1 exports.
- Role 2: `shared/engine/`, `shared/fixtures/`, `web/src/storage/`. Adapt via `web/src/services/localDiary.ts`.
- `shared/contracts/types.ts` and `shared/fixtures/seedData.json` were drafted here only because the repo was empty.
  If Role 1 / Role 2 already pushed their own versions, theirs win — delete ours and fix imports.

## Architecture (web side)
- Screens import only `web/src/services` (the `Backend` interface in `services/types.ts`). Never import
  `web/src/firebase/*` from a screen.
- `services/index.ts` picks the backend: `VITE_USE_MOCKS=true` -> `fixtures.ts`; `false` + Role 1's three files
  present -> `live.ts` (loads them with `import.meta.glob`, so the app builds before Role 1 merges).
- `services/localDiary.ts` = interim private store (IndexedDB, one DB per uid). It switches to Role 2's
  `web/src/storage/localDiaryDb.ts` automatically if that exports `createLocalDiary(uid): LocalDiary`.
  `saveCapture` accepts `location: ""` for a plain memory (entry only, no fact) — Role 2's store must too.
- `services/media.ts` = photos + voice recordings per entry (separate IndexedDB per uid). Never uploaded.
- `services/dayPlan.ts` = "My day": local routine + check-in times + accepted visits; Done/Later per day.

## UI structure (role-based)
- `ui/App.tsx` -> `Login` -> diarist role: `ui/diarist/DiaristApp.tsx`; contributor: `ui/family/FamilyApp.tsx`.
- Diarist (phone-like column): Today (Home), Diary timeline + book page, Save sheet (Type / Voice / Photo ->
  Review), Find (answer + dated sources), My day (Next up, Done / Later), Help me, Call family, Settings.
- Family (sidebar): Overview, Family message (FamilyImporter), Memory book, Check-ins, Shared plans.
- Design tokens and every component style live in `ui/styles.css`. Icons: `ui/icons.tsx` (inline SVG, no package).
- Voice: `speech/recorder.ts` (MediaRecorder, local only), `speech/webSpeech.ts` (on-device recognition with
  processLocally, read-aloud with sentence chunking), `speech/recite.ts` (what Anchor says: day recap,
  orientation, reminders). Reminders fire only while the app is open and never in quiet hours.

## Hard rules (judges and the spec check these)
1. Private diary text never goes to FastAPI, Firestore, analytics, logs or the cloud. Private AI = ONLY_ON_DEVICE.
   If Nano is unavailable, fall back to local matching — never to a cloud model.
2. Only the approved fictional family message uses PREFER_ON_DEVICE (cloud fallback allowed).
3. Route badges come only from the SDK's `inferenceSource`. Never hard-code or fake ON_DEVICE / IN_CLOUD.
   Fixture mode must show "Fixture — no model ran".
4. Vague times stay blank until a person fills them. `proposeVisit` always sends `startDate`, `scheduledTime`, `zone`.
5. Voice input only with `processLocally = true` (on-device speech). Typing always works.
6. Pending is not accepted: show "Waiting for Rama" until the server says accepted.
7. No medical, diagnostic or emergency claims in any copy. Fictional people only (Rama, Anya).
8. Never commit `.env.local`, service-account keys, `google-services.json` or App Check debug tokens.
9. Keep accessibility: 48px+ targets (diarist screens 56px+), visible focus, labels on every control, works at 200% zoom.

10. Voice recordings and photos are private diary data: same rules as rule 1. Audio playback/recording is local.

## Commands
- `npm install` · `npm run dev` (http://localhost:5173 — port is fixed) · `npm run typecheck` · `npm run build`
- Demo Chrome: Chrome 139+, `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` = Enabled, relaunch,
  then Diagnostics -> "Prepare on-device AI".

## Git
- Branch: `feat/web-workspace`. Small commits. Draft PR into `main`. Never force-push `main`.

## Contracts (updated 29 Nov, after Role 1 pushed)
- `shared/contracts/types.ts` and `aiSchemas.ts` are Role 1's files, copied unchanged. Never edit them from Role 3.
- Web code imports types from `@contracts` (`web/src/contracts.ts`): it re-exports Role 1's shared types and adds
  web-only types (private browser diary, AI outputs as the screens use them).
- `web/src/firebase/*` are Role 1's files. Local fixes: ReCaptchaV3Provider (their key is v3), cloud model from
  VITE_CLOUD_MODEL (gemini-2.5 is retired Dec 1). `services/live.ts` is the only adapter to them.
- Live API: https://anchor-api-sfvv.onrender.com (Role 1, Render). Task docs have no proposalId, so the web
  matches tasks to proposals by recipient + title + date + time.

## v13 (29 Nov night)
- Rama's app = Today Board layout (`ui/diarist/DiaristApp.tsx` Shell): no sidebar, big Home button, labelled bottom bar (Day, People, Talk, Things, Help). Diary/Search/Photo note live in Settings.
- Languages: `src/i18n/index.ts` (en/te/hi, `useT()`, `speechLang()`). Conversation: English `services/assistant.ts`, Telugu/Hindi `services/assistantIndic.ts`. Family workspace stays English.
- Themes: `data-theme` on <html>: linen (default), garden, clear, evening, classic. Picker in Settings.
- See `web/AUDIT.md` for the audit and the backend findings for Role 1.
