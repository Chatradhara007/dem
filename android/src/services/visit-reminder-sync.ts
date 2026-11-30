import type { OfflineAcceptanceQueue } from '../../../shared/role2/contracts';
import { createFastApiAcceptanceTransport } from '../storage/acceptanceApi';
import { openRole2Storage } from '../storage/role2Storage';
import { anchorNative } from './android-native';

export type VisitOccurrence = {
  status: 'scheduled' | 'snoozed' | 'acknowledged' | 'done';
  scheduledAt: string;
  snoozeUntil: string | null;
};

type OccurrenceSource = {
  /** Return null for a known deletion. Throw if the active account cannot read the occurrence. */
  readOccurrence(occurrenceId: string): Promise<VisitOccurrence | null>;
  subscribeToOccurrenceChanges(listener: () => void): () => void;
};

/** Start after sign-in. Await the returned cleanup before opening another account. */
function connectVisitReminders(
  acceptances: OfflineAcceptanceQueue,
  occurrences: OccurrenceSource,
  onError: (error: unknown) => void,
): (clear?: boolean) => Promise<void> {
  const native = anchorNative;
  if (!native?.replaceConfirmedVisitReminders) return async () => undefined;

  const replaceReminders = native.replaceConfirmedVisitReminders.bind(native);
  let revision = 0;
  let closed = false;
  let pending = Promise.resolve();

  function refresh() {
    if (closed) return;
    const requestedRevision = ++revision;
    pending = pending.then(async () => {
      if (closed || requestedRevision !== revision) return;
      const confirmed = await acceptances.listConfirmedAcceptances();
      const active = await Promise.all(confirmed.map(async ({ occurrenceId }) => {
        const occurrence = await occurrences.readOccurrence(occurrenceId);
        if (occurrence?.status === 'scheduled') {
          return { occurrenceId, scheduledAt: occurrence.scheduledAt };
        }
        if (occurrence?.status === 'snoozed' && occurrence.snoozeUntil) {
          return { occurrenceId, scheduledAt: occurrence.snoozeUntil };
        }
        return null;
      }));
      if (closed || requestedRevision !== revision) return;
      await replaceReminders(JSON.stringify(active.filter(item => item !== null)));
    }).catch(error => { if (!closed) onError(error); });
  }

  const unsubscribeAcceptances = acceptances.subscribeToAcceptanceChanges(refresh);
  const unsubscribeOccurrences = occurrences.subscribeToOccurrenceChanges(refresh);
  refresh();

  return async (clear = true) => {
    if (closed) return;
    closed = true;
    unsubscribeAcceptances();
    unsubscribeOccurrences();
    try {
      await pending;
    } finally {
      if (clear) await replaceReminders('[]');
    }
  };
}

/** Open once per signed-in user, then await stopVisitReminders on sign-out or account switch. */
export async function openSharedAndroidSession(
  db: Parameters<typeof openRole2Storage>[0],
  account: Parameters<typeof openRole2Storage>[1],
  options: Parameters<typeof createFastApiAcceptanceTransport>[0] & {
    occurrences: OccurrenceSource;
    onReminderError: (error: unknown) => void;
  },
) {
  const { diary, acceptances } = await openRole2Storage(db, account, createFastApiAcceptanceTransport(options));
  const stopVisitReminders = connectVisitReminders(acceptances, options.occurrences, options.onReminderError);
  return { diary, acceptances, stopVisitReminders };
}
