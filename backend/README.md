# Anchor API (FastAPI)

The only writer to Firestore. Matches `web/src/firebase/apiClient.ts`. Firestore rules deny all client writes.

## Run locally
```bash
cd backend
python -m venv .venv && . .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
gcloud auth application-default login            # or set GOOGLE_APPLICATION_CREDENTIALS to a service-account JSON (never commit it)
export FIREBASE_PROJECT_ID=storyforge-f5304
export ENFORCE_APP_CHECK=true                    # set false only while debugging locally
uvicorn app.main:app --reload --port 8000
curl http://localhost:8000/healthz               # {"status":"ok"}
```

## Deploy (Cloud Run)
```bash
gcloud run deploy anchor-api --source backend --region asia-south1 --allow-unauthenticated \
  --project storyforge-f5304 \
  --set-env-vars FIREBASE_PROJECT_ID=storyforge-f5304,ENFORCE_APP_CHECK=true,ALLOWED_ORIGINS=https://storyforge-f5304.web.app,https://storyforge-f5304.firebaseapp.com,http://localhost:5173
```
`--allow-unauthenticated` only opens the URL; every API route still verifies the Firebase ID token and App Check token.
Put the printed service URL in `web/.env.local` as `VITE_API_BASE_URL`.

## Endpoints
| Method | Path | Who |
|---|---|---|
| GET | /healthz | anyone |
| POST | /api/v1/circles/{c}/memories | contributor |
| PATCH | /api/v1/circles/{c}/memories/{id} | diarist: approved / rejected; author: revised / revoked |
| POST | /api/v1/circles/{c}/proposals | contributor (date and time must already be confirmed) |
| POST | /api/v1/circles/{c}/proposals/{id}/accept | diarist recipient; idempotent by operationId |
| POST | /api/v1/circles/{c}/proposals/{id}/reject | diarist recipient |
| PATCH | /api/v1/circles/{c}/occurrences/{id} | diarist recipient: acknowledge / snooze / done / undo |
| PUT | /api/v1/circles/{c}/preferences/{recipientId} | contributor, or the diarist for themself |

Every write checks `baseRevision` (409 on mismatch) and runs in a Firestore transaction.
