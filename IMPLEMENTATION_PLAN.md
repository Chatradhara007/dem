# Anchor — Hybrid AI Implementation Plan

**Event:** `#BuildHybridAI` Hackathon  
**Firebase Project:** `storyforge-f5304`  
**Hosting Domains:** `storyforge-f5304.web.app` / `storyforge-f5304.firebaseapp.com`  
**Sprint Window:** Remaining ~30 hours (Nov 29, 2026, 9:30 PM IST -> Dec 1, 2026, 3:30 AM IST)  
**Judge Access Window:** Open through Dec 17, 2026, 3:30 AM IST  

---

## 1. Architecture & Non-Negotiable Boundaries

Anchor is a voice-first, privacy-first dementia care companion built across **Desktop Chrome (React/Vite/TS)**, **Android (Expo/React Native + Custom Kotlin Native Module)**, and a **Python/FastAPI Shared Coordination Backend**.

### Core Privacy & Routing Rules
1. **Strict Local-Only Private Layer:** Private diary entries, personal facts, confirmed aliases, and raw voice audio stay exclusively on the client (**IndexedDB** on Web, **app-private SQLite** excluded from cloud backup on Android). FastAPI and Cloud Firestore have **zero** private diary endpoints or storage.
2. **Client-Side Hybrid AI Only:** **Firebase AI Logic** runs exclusively on the Web and Android clients—never on FastAPI:
   * `ONLY_ON_DEVICE` (Gemini Nano) powers private diary capture and recall. If Nano is unavailable, the client degrades cleanly to manual local browse/search and never sends private notes to the cloud.
   * `PREFER_ON_DEVICE` (Gemini Nano -> Cloud Gemini fallback via App Check) powers the approved fictional family-message importer, proving both `ON_DEVICE` and `IN_CLOUD` routes via real SDK `inferenceSource`.
3. **Single-Writer Shared Backend:** Both clients subscribe to **read-only** Cloud Firestore real-time listeners (`onSnapshot`) for shared circle state. All shared writes route through **FastAPI** (`firebase-admin` SDK), which verifies Firebase Auth + App Check tokens, enforces `diarist` vs. `contributor` roles, and executes atomic Firestore transactions with `baseRevision` conflict checks and idempotent `operationId` retries.
4. **Hard Product & Ethics Boundaries:**
   * Use fictional personas (**Rama** as diarist, **Anya** as caregiver contributor) and real approved photographs only.
   * Explicitly exclude clinical diagnosis, medication dosing guidance, passive repetition monitoring, cognitive decline inference, emergency dispatch claims, AI-generated memory images, and periodic background waking of Gemini Nano.
   * Maintain a clean from-scratch repository (no legacy StoryForge Python/Postgres/Docker files); disclose conceptual lineage from StoryForge in `README.md` only.

---

## 2. Firebase Console Baseline (Completed by Role 1)

The shared Firebase backend infrastructure is already provisioned in `storyforge-f5304`:

| Service | Status | Configured Values / Notes |
| :--- | :--- | :--- |
| **Firebase Apps** | Ready | Web app + Android app registered (`google-services.json` delivered privately to Roles 4 & 5). |
| **Authentication** | Ready | Fictional accounts created: `rama@anchor-demo.test` (`diarist`) and `anya@anchor-demo.test` (`contributor`). |
| **Cloud Firestore** | Seeded | `circles/demo-circle-1` populated with `members/` (Rama & Anya), `sharedMemories/mem_anya_1` (approved), `preferences/<rama_uid>` (check-in times), and `proposals/prop_demo_visit_1` (`status: "pending"`, `revision: 1`). |
| **Firestore Rules** | Published | Circle members can **read** `members`, `sharedMemories`, `preferences`, `proposals`, `tasks`, and `occurrences`; all direct client writes are denied (`allow write: if false;`). |
| **Firebase AI Logic** | Enabled | Gemini Developer API proxy active for `PREFER_ON_DEVICE` cloud fallback. |
| **App Check** | Configured | Web reCAPTCHA key registered for `storyforge-f5304.web.app` & `storyforge-f5304.firebaseapp.com` + `web-local` debug token for `localhost:5173`; Android debug token generated for signed sideloaded APK. |
| **Admin Credentials** | Private Handoff | `serviceAccountKey.json` downloaded from Project Settings -> Service accounts and shared privately with Role 3 for FastAPI deployment (never committed to Git). |

---

## 3. Clean Target Repository Structure

Before merging feature branches, legacy StoryForge files (`backend/backend/`, `frontend/`, `Dockerfile`, `docker-compose.yml`, `render.yaml`, old CI workflows) must be archived or removed so the root matches this structure:

```text
anchor/
├── LICENSE                         # Apache-2.0 (visible in GitHub About panel)
├── README.md                       # Setup, judge logins, hardware matrix, StoryForge disclosure
├── .gitignore                      # Ignores .env*, serviceAccountKey.json, google-services.json, debug tokens
├── .firebaserc                     # Default project: storyforge-f5304
├── firebase.json                   # Hosting -> web/dist (SPA rewrites, sw.js no-cache)
├── firestore.rules                 # Mirror of published read-only circle rules
├── shared/
│   ├── contracts/
│   │   ├── types.ts                # DiaryEntry, MemoryFact, SharedMemory, Proposal, Task, Occurrence
│   │   └── aiSchemas.ts            # Shared JSON schemas & prompt constants
│   ├── engine/
│   │   ├── aliasResolver.ts        # Confirmed nickname/synonym matching ("spectacles" -> "glasses")
│   │   ├── temporalRecall.ts       # eventTime precedence, backdated-note guard, source quotes
│   │   └── conflictDetector.ts     # Flags private vs. caregiver fact disagreements for review
│   └── fixtures/
│       └── seedData.json           # Canonical Rama/Anya/glasses fixtures & fictional family message
├── backend/
│   ├── requirements.txt            # fastapi, uvicorn, pydantic, firebase-admin, pytest, httpx
│   ├── Dockerfile                  # Render / Cloud Run container
│   ├── .env.example                # FIREBASE_PROJECT_ID, ALLOWED_ORIGINS, APP_CHECK_ENFORCE
│   ├── app/
│   │   ├── main.py                 # FastAPI app, CORS, /healthz, routers
│   │   ├── config.py               # Settings & firebase_admin init
│   │   ├── security.py             # verify_id_token + app_check.verify_token + require_role
│   │   ├── models.py               # Pydantic v2 models mirroring shared/contracts/types.ts
│   │   ├── firestore_tx.py         # Atomic baseRevision & idempotent operationId transactions
│   │   └── routers/                # memories.py, plans.py, preferences.py, demo.py
│   └── tests/
│       └── test_api.py             # Pytest suite (403 unrelated user, 409 stale revision, retry idempotency)
├── web/
│   ├── package.json                # react, vite, typescript, firebase, idb
│   ├── .env.example                # VITE_FIREBASE_*, VITE_API_BASE_URL, VITE_RECAPTCHA_SITE_KEY
│   ├── public/                     # Service Worker offline shell + real approved photos
│   └── src/
│       ├── firebase/               # init.ts, aiService.ts, apiClient.ts
│       ├── storage/                # localDiaryDb.ts (IndexedDB, isolated per account)
│       ├── speech/                 # webSpeech.ts (local STT check, SpeechSynthesis, typed fallback)
│       └── ui/                     # CaregiverWorkspace, FamilyImporter, LocalDiaryDemo, DiagnosticsDrawer
├── android/
│   ├── package.json
│   ├── modules/anchor-native/      # Kotlin bridge: firebase-ai, firebase-ai-ondevice, STT, TTS, AlarmManager
│   └── src/
│       ├── storage/                # sqliteDiary.ts (no cloud backup), offlineQueue.ts
│       ├── services/               # apiClient.ts, firestoreSync.ts
│       └── screens/                # HomeScreen, CaptureScreen, RecallScreen, MyDayScreen, FamilyHelpScreens
└── eval/
    ├── run_engine_eval.ts          # Fixture verification runner
    └── verification_log.md         # Hardware/SDK matrix + observed pass/total denominators
```

---

## 4. Team Ownership & Active Handoffs

| Role | Branch | Owned Directories / Responsibilities | Active Status & Handoff Notes |
| :--- | :--- | :--- | :--- |
| **Role 1: Firebase & Security Lead** | *(Console / Coord)* | Firebase Console (`storyforge-f5304`), Auth, Firestore seeding & rules, App Check keys/tokens, Service Account key, API contract sign-off. | Console setup complete. Handed off `.env` values, `google-services.json`, debug tokens, `serviceAccountKey.json`, and API specs privately. |
| **Role 2: Local Engine & Storage** | `feat/local-engine` | `shared/engine/`, `web/src/storage/`, `android/src/storage/` | Pure TS alias resolver, `eventTime` recall engine with backdated-note guard, conflict detector, IndexedDB + SQLite stores, offline accept queue. |
| **Role 3: Web Workspace & Backend Deploy** | `feat/web-workspace` / `feat/backend-firebase` | `web/src/ui/`, `web/src/speech/`, `web/public/`, **plus `web/src/firebase/`, `firebase.json`, and `backend/` deploy** | Stepping in to commit `init.ts`, `aiService.ts`, `apiClient.ts`, `firebase.json`, and deploy FastAPI (using Role 1's `serviceAccountKey.json`). Must include Android's Accept/Done/Undo routes and share live HTTPS URL with Roles 4 & 5. |
| **Role 4: Android Voice-First UI** | `feat/android-ui` | `android/src/screens/`, `android/src/services/` | 5-action Home (`Save`, `Find`, `My day`, `Call family`, `Help me`), Review Screen (`Read aloud`, `Speak again`, `Edit words`, `Save`, `Type instead`), source-backed recall cards, photo dialer, TalkBack & font scaling. |
| **Role 5: Android Native Bridge** | `feat/android-native` | `android/modules/anchor-native/` | Custom Kotlin Expo module (`firebase-ai`, `firebase-ai-ondevice` with `@Generable` + KSP, `createOnDeviceSpeechRecognizer`, offline `TextToSpeech`, locked-screen `AlarmManager` + `NotificationManager`), installable signed APK. |
| **Role 6: QA, Fixtures & Submission** | `feat/qa-submission` | `shared/fixtures/`, `eval/`, `README.md`, `LICENSE` | Automated engine + pytest checks, 9-point real-device acceptance matrix with denominators, general-adult usability observations, 2:50 YouTube demo, Devpost submission, final secret-leak audit. |

---

## 5. FastAPI Coordination API Contract

Every route under `/api/v1/circles/{circle_id}/...` requires both headers:
* `Authorization: Bearer <Firebase_Auth_ID_Token>` (verified via `auth.verify_id_token()`)
* `X-Firebase-AppCheck: <Firebase_AppCheck_Token>` (verified via `app_check.verify_token()`)

**Required CORS Origins:** `http://localhost:5173`, `https://storyforge-f5304.web.app`, `https://storyforge-f5304.firebaseapp.com`.

| Method & Endpoint | Allowed Role | Behavior, Idempotency & Revision Rules |
| :--- | :--- | :--- |
| `GET /healthz` | Public | Returns `{"status": "ok"}` for Render/Cloud Run health checks and phone connectivity tests. |
| `POST /api/v1/circles/{id}/memories` | `contributor` | Creates `SharedMemory` with `approvalStatus: "proposed"`, `revision: 1`, server timestamp. |
| `PATCH /api/v1/circles/{id}/memories/{mem_id}` | `diarist` / `contributor` | Checks `baseRevision` (`409` on mismatch). **Must allow Rama (`diarist`) to `approved` / `rejected` / `revoked`** (powers *"From your family -> Yes, add it"* on Today) and Anya (`contributor`) to `revised` / `revoked`. |
| `POST /api/v1/circles/{id}/proposals` | `contributor` | Creates one-time visit proposal (`startDate`, `scheduledTime`, `zone`, `status: "pending"`, `revision: 1`). Rejects unresolved times. |
| `POST /api/v1/circles/{id}/proposals/{prop_id}/accept` | `diarist` | Atomic transaction using caller-supplied `operationId`, `taskId`, `occurrenceId`, `scheduledAtIso`, `baseRevision`. Returns `200` (`status: "committed"` or `"already_committed"` on retry) with saved `occurrenceId` and `revision`; returns `409` on stale `baseRevision`. |
| `PATCH /api/v1/circles/{id}/occurrences/{occ_id}` | `diarist` | Updates single occurrence (`scheduled` for Undo, `acknowledged`, `snoozed`, `done`) with `baseRevision` check; live-syncs to Web via Firestore `onSnapshot`. |
| `PUT /api/v1/circles/{id}/preferences/{recipient_id}` | `diarist` / `contributor` | Upserts versioned check-in schedule (`mode`, `times`/`intervalMinutes`, `quietHours`, `zone`, `enabled`, `revision`). |
| `POST /demo/reset` | Demo admin | Resets `circles/demo-circle-1` to clean seeded judge state. |

---

## 6. Platform-Specific Technical Guardrails

### Web (Desktop Chrome v139+)
* **Structured Output Schema Placement:** For Gemini Nano (`onDeviceParams`), nest the schema under `onDeviceParams.promptOptions.responseConstraint`. For cloud fallback (`inCloudParams`), place `responseMimeType: "application/json"` and `responseSchema` inside `inCloudParams.generationConfig`.
* **Localhost App Check:** Use the registered `web-local` debug token via `self.FIREBASE_APPCHECK_DEBUG_TOKEN` strictly inside `import.meta.env.DEV` (never in production builds). Match `ReCaptchaEnterpriseProvider` vs. `ReCaptchaV3Provider` to the provider saved in Firebase Console.
* **Nano Download & Flags:** Prepare the demo Chrome laptop online with `#optimization-guide-on-device-model` (`BypassPerfRequirement`) and `#prompt-api-for-gemini-nano-multimodal-input`, and trigger initial download via user gesture (`LanguageModel.create()`) before offline testing.

### Android (Installable Custom Expo APK + Kotlin)
* **Custom Build Required:** Expo Go cannot load native Firebase AI Logic or on-device speech modules; compile a signed installable APK via Gradle/Android SDK CLI.
* **Kotlin Structured Output:** On-device and hybrid structured output (`ONLY_ON_DEVICE`, `PREFER_ON_DEVICE`) requires Kotlin `@Generable` data classes compiled with the **KSP processor** (`com.google.firebase:firebase-ai-ksp-processor`).
* **App Check on Signed Test APK:** Do **not** wrap `DebugAppCheckProviderFactory` inside `if (BuildConfig.DEBUG)`—a signed sideloaded APK sets `BuildConfig.DEBUG = false` and will fail Play Integrity. Install `DebugAppCheckProviderFactory` unconditionally for the hackathon test build with the registered debug token UUID.
* **Post-Commit Alarms Only:** Schedule native `AlarmManager` notifications **strictly after** FastAPI's `/accept` endpoint returns `200 OK` (never inside retryable transaction callbacks). Reconcile alarms on boot without creating duplicates.
* **Offline Voice:** Verify `createOnDeviceSpeechRecognizer()` and offline `TextToSpeech` in Airplane Mode; always surface the Review Screen and an instant **Type instead** fallback when mic permission is denied.

---

## 7. Remaining 30-Hour Execution Schedule (IST)

| Phase & Window (IST) | Owners | Concrete Deliverables | Exit Gate |
| :--- | :--- | :--- | :--- |
| **Phase A: Repo Cleanup, Live FastAPI & Integration Merge**<br>Nov 29, 9:30 PM -> Nov 30, 5:30 AM (8h) | Roles 1, 2, 3, 4, 5 | • Role 3 & 6 clean legacy StoryForge files, commit `LICENSE`, `.gitignore`, `firebase.json`, `.firebaserc`.<br>• Role 3 deploys FastAPI (Render/Cloud Run) with Role 1's `serviceAccountKey.json` and shares live HTTPS URL with Roles 4 & 5.<br>• Role 3 wires `web/src/firebase/` (`init.ts`, `aiService.ts`, `apiClient.ts`) into `live.ts`.<br>• Role 2 finalizes `aliasResolver.ts`, `temporalRecall.ts`, `conflictDetector.ts`, IndexedDB & SQLite.<br>• Roles 4 & 5 finish Kotlin bridge, offline STT/TTS, 5-action Home, Review Screen, and locked-screen check-in notification. | 1. `GET /healthz` responds `200 OK` over mobile data.<br>2. Offline voice capture -> Review -> Save -> Offline voice recall works end-to-end on Chrome & Android.<br>3. Same fictional family message returns real `ON_DEVICE` and `IN_CLOUD` routes via App Check. |
| **Phase B: Caregiver Sync, Atomic Alarms & Offline Cache**<br>Nov 30, 5:30 AM -> 3:30 PM (10h) | Roles 2, 3, 4, 5 | • Complete Web 3-panel Caregiver Workspace (Approved Memory Library with photos, Check-in Prefs, Shared Plans) + Rama's *"From your family -> Yes, add it"* approval flow.<br>• Wire Android proposal acceptance -> FastAPI atomic transaction (+ offline stable-ID retry queue) -> post-commit `AlarmManager` -> Done/Undo sync back to Web.<br>• Cache approved shared memories locally in Android SQLite for offline recall labeled *"Anya added this family memory"*; clear revoked items on reconnect.<br>• Finish `My day` morning orientation, `Call family` photo dialer, and non-emergency `Help me` screen. | **Feature Freeze (3:30 PM IST):**<br>Web visit proposal accepted on Android creates 1 idempotent alarm; Done & Undo sync live to Web; private notes verified absent from FastAPI logs and Firestore. |
| **Phase C: 9-Point Acceptance QA & Accessibility**<br>Nov 30, 3:30 PM -> 9:30 PM (6h) | Role 6 + All | • Run full 9-point real-device acceptance matrix on exact demo laptop + physical Android phone; log build, OS/browser, SDK versions, connectivity, permissions, and pass/total denominators in `eval/verification_log.md`.<br>• Run `pytest` on `backend/tests/test_api.py` (`403` unrelated user, `409` stale `baseRevision`, retry idempotency).<br>• Run general-adult usability walkthrough (voice capture, fix misheard name, find tomorrow's call) and log separately from scripted fixtures.<br>• Audit Chrome keyboard/zoom/contrast and Android TalkBack/font scaling. | Zero broken P0/P1 flows; honest test counts with denominators and disclosed limitations ready for `README.md`. |
| **Phase D: Production Deploy, 2:50 Video & Devpost Ship**<br>Nov 30, 9:30 PM -> Dec 1, 3:30 AM (6h) | Roles 1, 3, 5, 6 | • Deploy production Web app to Firebase Hosting (`storyforge-f5304.web.app`) with production App Check.<br>• Verify production FastAPI URL, CORS, and App Check enforcement; export final signed installable Android APK.<br>• Complete final public repo security audit (zero committed secrets, Apache-2.0 `LICENSE` visible, complete `README.md`).<br>• Test live hosted URL in clean Incognito window with seeded fictional judge logins.<br>• Record, subtitle, and upload public English YouTube demo (2:40–2:50, strictly under 3:00); submit Devpost entry before 3:30 AM IST. | Live Chrome URL, live FastAPI backend, signed APK, clean public repo, public YouTube video, and Devpost submission complete. |

---

## 8. 9-Point Acceptance Verification Matrix & 2:50 Demo Storyboard

### Acceptance Matrix (Log Pass/Total Denominators in `eval/verification_log.md`)
1. **Offline Voice STT + TTS:** Android in Airplane Mode; speak diary note & question; edit misheard word on Review Screen; play answer aloud via offline **Hear again** TTS.
2. **Local AI on Both Platforms:** Restart prepared Chrome & physical Android offline; ask *"Where are my spectacles?"*; verify source-backed answer + real `ON_DEVICE` route; confirm unprepared device degrades cleanly to manual browse/search.
3. **Changing Facts & Backdated Notes:** Record glasses in *"blue case"*, update to *"handbag"*, add a later note stating *"yesterday they were in the case"*; verify *"handbag"* leads while older notes remain visible; test unknown item and two people named Anya.
4. **Strict Privacy & Mic-Denied Fallback:** Deny mic permission and complete capture via typing; verify private notes never appear in FastAPI logs or Firestore; verify unrelated signed-in user receives `403` from FastAPI and denied reads in Firestore; verify account switching isolates local SQLite/IndexedDB stores.
5. **Hybrid Cloud Fallback:** Submit identical fictional family message on prepared Chrome (`ON_DEVICE`) and Chrome without local AI (`IN_CLOUD`) with App Check enforced; verify vague time stays blank until clarified.
6. **Caregiver Memory Library:** Propose memory on Web -> FastAPI -> Firestore; approve on Rama's side; recall offline by voice with *"Anya added this family memory"* provenance label; verify rejected items stay excluded, conflicts prompt review, and revoked items clear on reconnect.
7. **Locked-Phone Check-In:** Locked Android displays *"Anchor: Would you like to save a memory?"* with zero private text; tap opens voice capture with $\le 2$ confirmed notes; verify **Not now**, pause, quiet hours, and zero duplicate alarms on reboot.
8. **Shared Visit & Atomic Sync:** Web proposes visit via FastAPI; Android accepts (retry idempotency produces 1 task, 1 occurrence, 1 alarm; stale `baseRevision` returns `409`); Done and Undo sync live to Web; unanswered routine stays planned.
9. **Accessibility & Judge Access:** Clean install + fictional demo login; Chrome keyboard/zoom/contrast and Android TalkBack/font scaling; separate general-adult usability log.

### 2:50 Judge Demo Video Pacing
* **0:00–0:20:** Problem framing (forgetting to open a memory aid + typing friction); show caregiver-approved family memory (Anya) on Android.
* **0:20–0:55:** Real locked-phone check-in notification -> tap straight into voice capture -> speak glasses location -> brief Review Screen -> Save.
* **0:55–1:30:** Switch Android to Airplane Mode -> ask aloud *"Where are my spectacles?"* -> update location by voice to handbag -> ask again -> tap **Hear again** -> show exact source quote + real `ON_DEVICE` route.
* **1:30–2:00:** Desktop Chrome runs the identical fictional family message through `ON_DEVICE` and automatic `IN_CLOUD` fallback -> clarify time -> submit visit proposal via FastAPI.
* **2:00–2:35:** Reconnect Android -> accept shared visit (atomic commit + alarm) -> show notification & Done acknowledgment syncing live back to Web Caregiver Workspace.
* **2:35–2:50:** Verified devices, observed acceptance pass counts with denominators, honest limitations, and StoryForge conceptual lineage vs. fresh hackathon build.

---

## 9. Final Pre-Submission Security & Repo Checklist

Before submitting on Devpost (Dec 1, 2026, 3:30 AM IST), Roles 1, 3, and 6 must verify all items:
- [ ] Zero legacy StoryForge runtime files remain in the active root.
- [ ] Root `LICENSE` (Apache-2.0) renders in the GitHub repository **About** sidebar.
- [ ] Git history contains **zero** secrets (`.env.local`, `serviceAccountKey.json`, `google-services.json`, App Check debug tokens).
- [ ] `APP_CHECK_ENFORCE=true` is enabled on the deployed FastAPI backend and production App Check is enforced in Firebase Console.
- [ ] `POST /demo/reset` cleanly restores `circles/demo-circle-1` for judge testing.
- [ ] Live hosted URL (`https://storyforge-f5304.web.app`) works in a clean Incognito window with documented fictional judge credentials and remains accessible through Dec 17, 2026, 3:30 AM IST.