# Anchor web app — rules for Claude Code (Role 3)

Anchor is a privacy-first memory companion for people with mild-to-moderate dementia, built for the
Firebase #BuildHybridAI hackathon (deadline Dec 1, 2026, 03:30 IST). This folder is the Chrome web app:
caregiver workspace, hybrid family-message importer, private diary demo, diagnostics.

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
9. Keep accessibility: 44px targets, visible focus, labels on every control, works at 200% zoom.

## Commands
- `npm install` · `npm run dev` (http://localhost:5173 — port is fixed) · `npm run typecheck` · `npm run build`
- Demo Chrome: Chrome 139+, `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` = Enabled, relaunch,
  then Diagnostics -> "Prepare on-device AI".

## Git
- Branch: `feat/web-workspace`. Small commits. Draft PR into `main`. Never force-push `main`.
