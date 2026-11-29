const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const { createFastApiAcceptanceTransport } = require('../src/storage/acceptanceApi.ts');
const { openRole2Storage } = require('../src/storage/role2Storage.ts');
const { acceptanceInput, confirmedNote, recallQuery } = require('../../shared/role2/fixtures.ts');

const rama = { uid: 'rama-test', displayName: 'Rama' };
const anya = { uid: 'anya-test', displayName: 'Anya' };
const offline = async () => ({ result: 'deferred' });

function openTestDatabase(t) {
  const folder = mkdtempSync(join(tmpdir(), 'anchor-role2-'));
  const file = join(folder, 'anchor.db');
  let sqlite;
  function open() {
    sqlite?.close();
    sqlite = new DatabaseSync(file);
    return {
      execAsync: async sql => sqlite.exec(sql),
      getAllAsync: async (sql, ...params) => sqlite.prepare(sql).all(...params),
      getFirstAsync: async (sql, ...params) => sqlite.prepare(sql).get(...params) ?? null,
      runAsync: async (sql, ...params) => sqlite.prepare(sql).run(...params),
    };
  }
  t.after(() => {
    sqlite?.close();
    rmSync(folder, { recursive: true, force: true });
  });
  return open;
}

test('confirmed notes are persistent, account-scoped, and recalled by event time', async t => {
  const open = openTestDatabase(t);
  const db = open();
  await db.execAsync('CREATE TABLE entries (id TEXT PRIMARY KEY, payload TEXT NOT NULL)');
  await db.runAsync('INSERT INTO entries VALUES (?, ?)', 'legacy', '{"text":"my glasses"}');
  const { diary } = await openRole2Storage(db, rama, offline);
  assert.deepEqual(await diary.listNotes(), []);

  await diary.saveConfirmedNote(confirmedNote);
  const original = await diary.getNote(confirmedNote.entryId);
  await diary.saveConfirmedNote(confirmedNote);
  assert.deepEqual({ ...await diary.getNote(confirmedNote.entryId) }, { ...original });
  await assert.rejects(diary.saveConfirmedNote({ ...confirmedNote, text: 'different note' }), /entry ID/);
  await diary.saveConfirmedNote({ entryId: 'older', text: 'My glasses were in the blue case.', eventTime: '2026-11-28T08:00:00+05:30' });
  await diary.saveConfirmedNote({ entryId: 'unknown', text: 'My glasses were in the kitchen.', eventTime: null });

  const other = await openRole2Storage(db, anya, offline);
  assert.equal(await other.diary.getNote(confirmedNote.entryId), null);
  assert.deepEqual(await other.diary.recall(recallQuery), { status: 'noMatch' });
  await other.diary.saveConfirmedNote({ ...confirmedNote, text: 'My glasses are in the drawer.' });
  assert.equal((await other.diary.recall(recallQuery)).source.authorName, 'Anya');

  const reopened = await openRole2Storage(open(), rama, offline);
  const found = await reopened.diary.recall(recallQuery);
  assert.equal(found.status, 'match');
  assert.equal(found.source.quote, confirmedNote.text);
  assert.equal(found.source.authorName, 'Rama');
  assert.equal(found.source.eventTime, confirmedNote.eventTime);
  assert.equal(found.source.recordedAt, original.recordedAt);
  assert.equal((await reopened.diary.getNote('unknown')).eventTime, null);
});

test('confirmed aliases are account-scoped and ambiguous names ask for clarification', async t => {
  const db = openTestDatabase(t)();
  const { diary } = await openRole2Storage(db, rama, offline);
  await diary.saveConfirmedNote({ entryId: 'person', text: 'Anya Rao brought jasmine.', eventTime: null });
  await diary.confirmAlias('Little A', 'Anya Rao');
  assert.equal((await diary.recall('Who is Little A?')).source.sourceEntryId, 'person');
  await diary.confirmAlias('Little A', 'Anya Shah');
  assert.equal((await diary.recall('Who is Little A?')).status, 'clarification');
  const other = await openRole2Storage(db, anya, offline);
  assert.deepEqual(await other.diary.recall('Who is Little A?'), { status: 'noMatch' });
});

test('lost response replays the same request after restart and persists one confirmation', async t => {
  const open = openTestDatabase(t);
  const sent = [];
  let activeUid = rama.uid;
  const transport = createFastApiAcceptanceTransport({
    baseUrl: 'https://example.test/',
    getCredentials: async () => ({ uid: activeUid, idToken: 'fixture-id', appCheckToken: 'fixture-check' }),
    fetch: async (url, { method, headers, body }) => {
      assert.equal(url, 'https://example.test/api/v1/circles/demo-circle-1/proposals/mock-visit-1/accept');
      assert.equal(method, 'POST');
      assert.equal(headers.Authorization, 'Bearer fixture-id');
      assert.equal(headers['X-Firebase-AppCheck'], 'fixture-check');
      const payload = JSON.parse(body);
      assert.deepEqual(Object.keys(payload).sort(), ['baseRevision', 'occurrenceId', 'operationId', 'scheduledAtIso', 'taskId']);
      sent.push(payload);
      if (sent.length === 1) throw new Error('Connection lost after server commit');
      return Response.json({
        status: 'already_committed', proposalId: acceptanceInput.proposalId,
        taskId: payload.taskId, occurrenceId: payload.occurrenceId, scheduledAt: payload.scheduledAtIso, revision: 1,
      });
    },
  });

  const db = open();
  const { acceptances } = await openRole2Storage(db, rama, transport);
  const [first, duplicate] = await Promise.all([
    acceptances.enqueueAcceptance(acceptanceInput), acceptances.enqueueAcceptance(acceptanceInput),
  ]);
  assert.deepEqual(first, duplicate);
  assert.deepEqual(await acceptances.listConfirmedAcceptances(), []);
  assert.equal((await acceptances.replayQueuedAcceptances())[0].result, 'deferred');
  const other = await openRole2Storage(db, anya, transport);
  assert.equal(await other.acceptances.getAcceptance(first.operationId), null);

  const { acceptances: restarted } = await openRole2Storage(open(), rama, transport);
  activeUid = anya.uid;
  assert.equal((await restarted.replayQueuedAcceptances())[0].result, 'deferred');
  assert.equal(sent.length, 1);
  activeUid = rama.uid;
  let observed;
  const unsubscribe = restarted.subscribeToAcceptanceChanges(() => { observed = restarted.getAcceptance(first.operationId); });
  const replays = await Promise.all([restarted.replayQueuedAcceptances(), restarted.replayQueuedAcceptances()]);
  unsubscribe();
  assert.deepEqual(replays[0], replays[1]);
  assert.equal(replays[0][0].result, 'confirmed');
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0], sent[1]);
  const confirmation = await observed;
  assert.equal(confirmation.occurrenceId, sent[0].occurrenceId);
  assert.equal(confirmation.scheduledAt, acceptanceInput.scheduledAtIso);
  assert.equal(confirmation.timeZone, acceptanceInput.timeZone);
  assert.deepEqual(await restarted.listConfirmedAcceptances(), [confirmation]);
  assert.deepEqual(await restarted.replayQueuedAcceptances(), []);
  const afterAnotherRestart = await openRole2Storage(open(), rama, transport);
  assert.deepEqual(await afterAnotherRestart.acceptances.listConfirmedAcceptances(), [confirmation]);
});

test('only a verified confirmation clears a queued write, and stale revision can be reviewed', async t => {
  const responses = [
    new Response(null, { status: 403 }),
    Response.json({ status: 'committed', occurrenceId: 'wrong-occurrence' }),
    new Response(null, { status: 409 }),
  ];
  const transport = createFastApiAcceptanceTransport({
    baseUrl: 'https://example.test', getCredentials: async () => ({ uid: rama.uid, idToken: 'fixture-id' }),
    fetch: async () => responses.shift(),
  });
  const { acceptances } = await openRole2Storage(openTestDatabase(t)(), rama, transport);
  const queued = await acceptances.enqueueAcceptance(acceptanceInput);
  assert.deepEqual(await acceptances.replayQueuedAcceptances(), [{ operationId: queued.operationId, result: 'deferred', httpStatus: 403 }]);
  assert.equal((await acceptances.replayQueuedAcceptances())[0].result, 'deferred');
  assert.equal((await acceptances.replayQueuedAcceptances())[0].result, 'needsReview');
  assert.deepEqual(await acceptances.listConfirmedAcceptances(), []);
  assert.equal((await acceptances.getAcceptance(queued.operationId)).status, 'needsReview');
  const refreshed = await acceptances.enqueueAcceptance({ ...acceptanceInput, baseRevision: 2 });
  assert.equal(refreshed.status, 'queued');
  assert.notEqual(refreshed.operationId, queued.operationId);
});
