# Role 2 integration handoff

The headless Android entry point is `openRole2Storage` in `android/src/storage/role2Storage.ts`. The shared TypeScript interfaces and fictional fixtures are in this directory. The existing Expo screens use their prototype storage and can adopt the new services in a later UI change.

## Open an account session

Pass the Expo SQLite database, the authenticated Firebase user's UID, the display name from the session or circle membership, and the FastAPI transport. Open fresh services when the signed-in account changes and unsubscribe the old session's listeners. The older `entries` table has no account identity, so its rows stay in the prototype diary until there is an explicit ownership migration.

```ts
const transport = createFastApiAcceptanceTransport({ baseUrl, getCredentials });
const { diary, acceptances } = await openRole2Storage(db, { uid, displayName }, transport);
```

Import `createFastApiAcceptanceTransport` from `android/src/storage/acceptanceApi.ts`. Supply a `getCredentials` callback that returns the currently authenticated UID and a fresh Firebase Auth ID token, plus an App Check token when the build supports it. Replay defers when the credentials do not match the queue's account.

## Diary and recall

- Keep the same `entryId` if a note confirmation is retried. `saveConfirmedNote` keeps the user's exact wording and returns the saved ID. `getNote` and `listNotes` expose account-scoped records for browsing and source lookup.
- `recall` returns an exact stored quote, the author, source ID, event time, and recorded time. The latest confirmed event leads, even if an older note was recorded later. An unknown event time remains `null`.
- `confirmAlias` records an account-scoped alias. If two names share an alias, recall requests clarification. The fixtures cover a private note, a query, and its matching source.

## Visit acceptance and alarms

1. Call `enqueueAcceptance` with `circleId`, `proposalId`, `baseRevision`, `scheduledAtIso`, and the proposal's IANA `timeZone`. SQLite persists the operation ID and input before any request. Stable task and occurrence IDs derive from that persisted operation ID.
2. Call `replayQueuedAcceptances` on startup and reconnect. Timeouts and unavailable credentials leave the row queued. HTTP 409 records `needsReview`. After refreshing a stale proposal, users can confirm again using its new revision.
3. The transport handles `committed` and `already_committed` as successful confirmations of the same operation. It verifies the returned proposal, task, and occurrence IDs before persisting the server's scheduled time. The account-scoped queue keeps the original operation ID and time zone.
4. Use `listConfirmedAcceptances` on startup and `subscribeToAcceptanceChanges` while active. Changes are published after persistence. Schedule an eligible occurrence with `occurrenceId` as its stable alarm key. Role 5 checks the current occurrence state before rearming it.

## Live integration and verification

The [deployed OpenAPI schema](https://anchor-api-sfvv.onrender.com/openapi.json) documents `POST /api/v1/circles/{circle_id}/proposals/{proposal_id}/accept`. The JSON body contains `operationId`, `taskId`, `occurrenceId`, `scheduledAtIso`, and `baseRevision`. The team supplied the `committed` and `already_committed` response examples for `demo-circle-1` and `prop_demo_visit_1`.

The headless Firebase smoke test verified both account identities, read the team's pending proposal, and used live FastAPI on an isolated circle. After intentionally dropping a committed response, replay returned `already_committed`. Firestore contained one task and one occurrence. The temporary records and App Check debug registration were removed after the test.

Run the headless SQLite tests from `android` with Node 22.13 or later.

```sh
npx tsx --test tests/role2.test.cjs
```
