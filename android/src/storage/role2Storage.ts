import type { AcceptanceTransport } from './acceptanceApi';
import { createOfflineAcceptanceQueue } from './offlineAcceptanceQueue';
import { createRole2Diary } from './role2Diary';
import { initializeRole2Database, type Role2Account, type Role2Database } from './role2Database';

export async function openRole2Storage(db: Role2Database, account: Role2Account, transport: AcceptanceTransport) {
  if (!account.uid.trim() || !account.displayName.trim()) throw new Error('A signed-in account and name are required.');
  await initializeRole2Database(db);
  return {
    diary: createRole2Diary(db, account),
    acceptances: createOfflineAcceptanceQueue(db, account.uid, transport),
  };
}
