# Role 2 integration handoff

This draft provides TypeScript interfaces and fictional fixtures for UI and reminder integration. The account-scoped SQLite repository and durable offline queue are pending. The existing Android prototype is in `android/src/services/diary.ts` and `android/src/services/recall.ts`.

## Diary and recall

- Import `DiaryRepository` from `contracts.ts` and use `confirmedNote`, `recallQuery`, and `recallMatch` from `fixtures.ts` for a save-to-recall mock.
- The account comes from the authenticated session when opening the repository. Keep the same `entryId` when retrying a note confirmation. Preserve the confirmed wording and return it as the source quote, together with the source ID, author, event time, and recorded time.
- Select the latest confirmed event by event time so a newly recorded backdated note cannot replace a more recent event. When the event time is unknown, return `null`. Use the clarification result for ambiguous names and the no-match result when there is no source.

## Visit acceptance and alarms

1. Use `enqueueAcceptance` for an acceptance. Store the input, including the resolved `scheduledAtIso`, and generated `operationId`, `taskId`, and `occurrenceId` before attempting the network request. Repeated enqueue calls for the same pending acceptance and retries after an uncertain response reuse the persisted payload.
2. Send the queued write through FastAPI. Persist a successful server confirmation before notifying subscribers. A stale revision stays available as `needsReview` for review against the refreshed proposal.
3. On startup, read `listConfirmedAcceptances`. During use, listen with `subscribeToAcceptanceChanges` and read the persisted state again when notified. Schedule or reconcile an eligible occurrence only after confirmation, using `occurrenceId` as its stable alarm key. The reminder layer checks the current occurrence state before rearming it.

Use `acceptanceInput`, `queuedAcceptance`, and `confirmedAcceptance` to mock an offline acceptance and reconnect. Use `staleAcceptance` as the alternative outcome. Both outcomes reference the original `operationId`.

## Live test target

The [deployed OpenAPI schema](https://anchor-api-sfvv.onrender.com/openapi.json) documents `POST /api/v1/circles/{circle_id}/proposals/{proposal_id}/accept`. Its required JSON body fields are `operationId`, `taskId`, `occurrenceId`, `scheduledAtIso`, and `baseRevision`. The headers listed are `Authorization` and `X-Firebase-AppCheck`. Verify enforcement with the intended build before the live test.

The team supplied `demo-circle-1`, proposal `prop_demo_visit_1`, and initial `baseRevision: 1`. A direct Firestore read with the diarist's Firebase ID token returned HTTP 403, so the current proposal state and resolved time still need verification through the configured client. The OpenAPI `200` response has no field schema. Obtain a committed response and a replay example from Role 1 before mapping them to `ConfirmedAcceptance` or scheduling an alarm. The mock time in `fixtures.ts` is for the fictional fixture.
