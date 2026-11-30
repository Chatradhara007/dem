import type {
  AcceptanceReplayAttempt,
  AcceptanceState,
  ConfirmedAcceptance,
  OfflineAcceptanceQueue,
} from '../../../shared/role2/contracts';
import type { AcceptanceReply, AcceptanceTransport, AcceptanceWrite } from './acceptanceApi';
import { isScheduledInstant, type Role2Database } from './role2Database';

type AcceptanceRow = Omit<AcceptanceWrite, 'taskId' | 'occurrenceId'> & {
  status: AcceptanceState['status'];
  confirmedScheduledAt: string | null;
};

const columns = `operation_id AS operationId, circle_id AS circleId, proposal_id AS proposalId,
  base_revision AS baseRevision, scheduled_at_iso AS scheduledAtIso, time_zone AS timeZone,
  status, confirmed_scheduled_at AS confirmedScheduledAt`;

function stableIds(operationId: string) {
  const suffix = operationId.slice(3);
  return { taskId: `task_${suffix}`, occurrenceId: `occ_${suffix}` };
}

function asConfirmation(row: AcceptanceRow): ConfirmedAcceptance {
  if (row.confirmedScheduledAt === null) throw new Error('A confirmed acceptance needs a confirmed time.');
  return {
    status: 'confirmed', operationId: row.operationId, ...stableIds(row.operationId),
    scheduledAt: row.confirmedScheduledAt, timeZone: row.timeZone,
  };
}

function asState(row: AcceptanceRow): AcceptanceState {
  if (row.status === 'confirmed') return asConfirmation(row);
  if (row.status === 'needsReview') {
    return { status: 'needsReview', operationId: row.operationId, reason: 'staleRevision' };
  }
  return { status: 'queued', operationId: row.operationId };
}

export function createOfflineAcceptanceQueue(
  db: Role2Database,
  uid: string,
  transport: AcceptanceTransport,
): OfflineAcceptanceQueue {
  const listeners = new Set<() => void>();
  let activeReplay: Promise<AcceptanceReplayAttempt[]> | undefined;

  function notifyListeners() {
    for (const listener of listeners) {
      try { listener(); }
      catch { console.warn('An acceptance queue listener failed.'); }
    }
  }

  function listWithStatus(status: AcceptanceState['status']) {
    return db.getAllAsync<AcceptanceRow>(
      `SELECT ${columns} FROM role2_acceptances WHERE account_uid = ? AND status = ? ORDER BY rowid`, uid, status,
    );
  }

  async function replay() {
    const attempts: AcceptanceReplayAttempt[] = [];
    for (const row of await listWithStatus('queued')) {
      const { operationId, circleId, proposalId, baseRevision, scheduledAtIso, timeZone } = row;
      let reply: AcceptanceReply;
      try {
        reply = await transport(uid, {
          operationId, circleId, proposalId, baseRevision, scheduledAtIso, timeZone, ...stableIds(operationId),
        });
      } catch {
        // A request can fail after the server commits. Leave the original payload queued for replay.
        reply = { result: 'deferred' };
      }
      if (reply.result !== 'deferred') {
        const update = await db.runAsync(
          `UPDATE role2_acceptances SET status = ?, confirmed_scheduled_at = ?
           WHERE account_uid = ? AND operation_id = ? AND status = 'queued'`,
          reply.result, reply.result === 'confirmed' ? reply.scheduledAt : null, uid, operationId,
        );
        if (update.changes) notifyListeners();
      }
      attempts.push(reply.result === 'deferred' ? { operationId, ...reply } : { operationId, result: reply.result });
    }
    return attempts;
  }

  return {
    async enqueueAcceptance({ circleId, proposalId, baseRevision, scheduledAtIso, timeZone }) {
      if (!circleId.trim() || !proposalId.trim() || !Number.isSafeInteger(baseRevision) || baseRevision < 1) {
        throw new Error('A visit acceptance needs a circle, proposal, and positive revision.');
      }
      if (!isScheduledInstant(scheduledAtIso) || !timeZone.trim()) {
        throw new Error('A visit acceptance needs a resolved time and time zone.');
      }
      const insert = await db.runAsync(
        `INSERT INTO role2_acceptances (account_uid, operation_id, circle_id, proposal_id, base_revision,
          scheduled_at_iso, time_zone) VALUES (?, 'op_' || lower(hex(randomblob(16))), ?, ?, ?, ?, ?)
          ON CONFLICT DO NOTHING`,
        uid, circleId, proposalId, baseRevision, scheduledAtIso, timeZone,
      );
      const row = await db.getFirstAsync<AcceptanceRow>(
        `SELECT ${columns} FROM role2_acceptances WHERE account_uid = ? AND circle_id = ? AND proposal_id = ?
          AND (base_revision = ? OR status IN ('queued', 'confirmed'))
          ORDER BY status = 'needsReview', base_revision DESC LIMIT 1`, uid, circleId, proposalId, baseRevision,
      );
      if (!row) throw new Error('The acceptance could not be read after enqueueing.');
      if (insert.changes) notifyListeners();
      return asState(row);
    },
    replayQueuedAcceptances() {
      activeReplay ??= replay().finally(() => { activeReplay = undefined; });
      return activeReplay;
    },
    async getAcceptance(operationId) {
      const row = await db.getFirstAsync<AcceptanceRow>(
        `SELECT ${columns} FROM role2_acceptances WHERE account_uid = ? AND operation_id = ?`, uid, operationId,
      );
      return row ? asState(row) : null;
    },
    async listProposalAcceptances(circleId) {
      const rows = await db.getAllAsync<AcceptanceRow>(
        `SELECT ${columns} FROM role2_acceptances WHERE account_uid = ? AND circle_id = ? ORDER BY base_revision`,
        uid, circleId,
      );
      return Object.fromEntries(rows.map(row => [row.proposalId, asState(row)]));
    },
    async listConfirmedAcceptances() {
      return (await listWithStatus('confirmed')).map(asConfirmation);
    },
    subscribeToAcceptanceChanges(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
