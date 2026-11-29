# Anchor — web app (Chrome caregiver workspace)

Role 3 of the Anchor project. React + Vite + TypeScript.

## Run it

```bash
cd web
cp .env.example .env.local   # fixture mode works with no other changes
npm install
npm run dev                  # http://localhost:5173
```

Sign in as `guardian@anchor-demo.test` (Anya, family contributor) or `diarist@anchor-demo.test` (Rama, diarist). Live password: ask the team (not committed). In fixture mode any password works.

## What's here

| Screen | What it shows |
| --- | --- |
| Caregiver workspace | Family memory library (propose, approve, withdraw), check-in reminders (times, quiet hours, pause), shared plans with live status |
| Family message | The hybrid demo: one approved fictional message read on-device (Gemini Nano) or by the cloud fallback, with the real route shown. Vague times stay blank until the caregiver fills them |
| Private diary | Save and find memories that stay in this browser only. Source quote, author and date on every answer; newest event wins, so a later-written note about yesterday doesn't override today |
| Diagnostics | Nano readiness and download, on-device listening, API reachability, the last 20 AI calls with their real route |

## Modes

- `VITE_USE_MOCKS=true` — fixture data, no Firebase. Badges say "Fixture — no model ran".
- `VITE_USE_MOCKS=false` — uses `web/src/firebase/*` (Role 1) and the live FastAPI. Falls back to fixtures with a visible warning if those files are missing.

## Privacy

Private diary notes are stored in IndexedDB, one database per signed-in account, and never sent to the server or the cloud. Voice input is offered only when Chrome can recognise speech on-device.
