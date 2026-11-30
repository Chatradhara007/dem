import { isScheduledInstant } from '../storage/role2Database';
import type { VisitOccurrence } from './visit-reminder-sync';

export type Proposal = {
  id: string; title: string; startDate: string; scheduledTime: string; zone: string;
  revision: number; status: string;
};
export type Task = { id: string; title: string };
export type Occurrence = VisitOccurrence & { id: string; taskId: string; revision: number };

export function readProposal(record: Record<string, unknown>): Proposal | null {
  const { id, title, startDate, scheduledTime, zone, revision, status } = record;
  if (typeof id !== 'string' || typeof title !== 'string' || typeof startDate !== 'string'
    || typeof scheduledTime !== 'string' || typeof zone !== 'string' || typeof revision !== 'number'
    || typeof status !== 'string') return null;
  return { id, title, startDate, scheduledTime, zone, revision, status };
}

export function readOccurrence(record: Record<string, unknown>): Occurrence | null {
  const { id, taskId, scheduledAt, status, snoozeUntil, revision } = record;
  if (typeof id !== 'string' || typeof taskId !== 'string' || typeof revision !== 'number'
    || typeof scheduledAt !== 'string' || !isScheduledInstant(scheduledAt)
    || (status !== 'scheduled' && status !== 'snoozed' && status !== 'acknowledged' && status !== 'done')) return null;
  return { id, taskId, revision, scheduledAt, status,
    snoozeUntil: typeof snoozeUntil === 'string' && isScheduledInstant(snoozeUntil) ? snoozeUntil : null };
}

export function resolveVisitTime(proposal: Proposal) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(proposal.startDate) || !/^\d{2}:\d{2}$/.test(proposal.scheduledTime)) {
    throw new Error('The sender needs to confirm the date and time.');
  }
  const clock = proposal.startDate + 'T' + proposal.scheduledTime + ':00';
  const utc = Date.parse(clock + 'Z');
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone: proposal.zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const format = (value: number) => formatter.format(new Date(value)).replace(' ', 'T');
  const candidates = new Set<number>();
  for (const sample of [utc - 86_400_000, utc, utc + 86_400_000]) {
    const offset = Date.parse(format(sample) + 'Z') - sample;
    const candidate = utc - offset;
    if (format(candidate) === clock) candidates.add(candidate);
  }
  if (candidates.size !== 1) throw new Error('Ask the sender to clarify the visit time.');
  return new Date([...candidates][0]).toISOString();
}
