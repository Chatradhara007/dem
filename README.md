# Anchor

**A privacy-first memory companion for people living with dementia, and the families who care for them.**

Built for the Firebase **#BuildHybridAI** hackathon.

- **Live web app:** [WebApp](https://storyforge-f5304.web.app/)
- **Demo video:** [YouTube](https://youtu.be/oEboAHOvtpY)
- **Android APK:** [Android](https://github.com/Chatradhara007/dem/releases/tag/v1.0.0)
---

## Why

More than 57 million people live with dementia worldwide, with nearly 10 million new cases every year. The WHO puts its cost at about US$1.3 trillion a year, and roughly half of that is unpaid care given by family members. (Source: World Health Organization.)

The person forgets a name, a tablet, where the glasses went, whether lunch happened. The family carries the weight. Anchor keeps a private spoken diary for the person, answers their questions from it, and keeps the family close without exposing that diary.

## What it does

| | |
|---|---|
| **Talk, don't type** | Ask by voice: "Where are my glasses?", "Did I take my tablets?", "Who is Ravi?". Anchor answers from the person's own diary and says which note it used. |
| **Today, at a glance** | One calm screen with the day's plan, medicines and visits, in large text. |
| **Family tree** | Add people by voice ("add Ravi's son Veera" → "Shall I add him?" → "yes") or by hand. Edit, remove and see how everyone is connected. |
| **About you** | Birthday, address, doctor, medicines, allergies. Anchor uses them to answer "when is my birthday?" or "who is my doctor?". |
| **Family circle** | Family members add memories, photos and plans. Changes go through a checked backend and are approved on the person's side. |
| **Three languages** | English, Hindi and Telugu, for speech and the interface. |
| **Honest by design** | The AI only acts on actions it is sure of, cites real diary notes, and never claims to have done something it didn't. |

## Hybrid AI

```mermaid
flowchart LR
  Q[Spoken question] --> N{Gemini Nano<br/>on the device}
  N -- answers --> A[Reply + checked actions]
  N -- unavailable / unsure / slow --> C{Gemini online<br/>Firebase AI Logic}
  C -- answers --> A
  C -- offline / fails --> R[Rules engine<br/>on the device]
  R --> A
  A --> V[Validated before anything is saved]
```

- **On the device first.** Gemini Nano (Chrome Prompt API on the web, ML Kit / Gemini Nano on Android) reads the diary locally. The private diary does not leave the device.
- **Online only when needed.** If Nano is unavailable, unsure or too slow, Gemini through **Firebase AI Logic** answers instead, protected by **App Check**. The person can switch this off in Settings.
- **Always an answer.** With no AI at all, an offline rules engine still answers, and the reply says plainly that it was a basic answer.
- **Checked output.** The model returns structured JSON (`reply`, `actions`, `sources`). Times, dates, people and cited notes are validated before any action runs.

## Repository

| Folder | What | Built by |
|---|---|---|
| [`web/`](web/) | React + TypeScript web app: Today, Talk (voice), My People and family tree, Diary, Things, Settings. Hybrid AI agent in `web/src/services/agent.ts`. | Role 3 |
| [`android/`](android/) | Expo / React Native Android app with a Kotlin native module for on-device speech, Gemini Nano, offline TTS and alarms. | Roles 4 & 5 |
| [`android/src/storage/`](android/src/storage/), [`shared/role2/`](shared/role2/) | Account-scoped local storage, offline acceptance queue and replay. | Role 2 |
| [`backend/`](backend/) | FastAPI service on Cloud Run: the only writer to Firestore. Verifies Firebase Auth ID tokens and App Check. | Role 1 |
| [`shared/contracts/`](shared/contracts/) | Shared types and AI schemas used by every client. | Role 1 |
| `firebase.json`, `firestore.rules` | Hosting config and rules. Rules deny all direct client writes. | Role 1 |
| [`docs/`](docs/) | Implementation plan and architecture decisions. | Team |

## Run it

**Web**
```bash
cd web
npm install
cp .env.example .env.local   # fill in the Firebase web config
npm run dev                  # http://localhost:5173
```
For Gemini online, register your App Check debug token in the Firebase console. For Gemini Nano, use desktop Chrome with the Prompt API available, then press **Get Gemini Nano** in Settings.

**Android**
```bash
cd android
npm ci
npx expo start --go          # or build an APK with EAS (see android/README.md)
```

**Backend**
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Full deploy steps are in [`backend/README.md`](backend/README.md).

## Privacy and security

- The diary stays on the device. Only family-circle data (memories, plans, approvals) is stored in Firestore.
- Clients never write to Firestore directly. All writes go through the FastAPI backend, which checks the Firebase ID token and App Check token.
- No keys or service-account files are in this repository. `.env.local` and `google-services.json` are kept out of version control.

## Testing

- **Web:** a browser crawl of every screen and button in English, Hindi and Telugu at desktop and phone width; 24 AI failure and fallback scenarios; 36 conversation checks; a 12,000-input fuzz test; family-tree add, edit, rename and remove checks. See [`web/tests/README.md`](web/tests/README.md).
- **Backend:** `pytest` in [`backend/tests/`](backend/tests/).
- **Android:** `npm run typecheck` and `npm run lint`, plus the phone walkthrough in [`android/README.md`](android/README.md).

## Team

| Role | Area |
|---|---|
| Role 1 | Firebase, security, backend and contracts |
| Role 2 | Local engine and storage |
| Role 3 | Web app, voice and hybrid AI |
| Role 4 | Android voice-first UI |
| Role 5 | Android native bridge |
