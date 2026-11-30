import type { SQLiteDatabase } from 'expo-sqlite';

export type Role2Database = Pick<SQLiteDatabase, 'execAsync' | 'getAllAsync' | 'getFirstAsync' | 'runAsync'>;

export interface Role2Account {
  uid: string;
  displayName: string;
}

export function isScheduledInstant(value: string) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    && Number.isFinite(Date.parse(value));
}

export async function initializeRole2Database(db: Role2Database) {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS role2_notes (
      account_uid TEXT NOT NULL,
      entry_id TEXT NOT NULL,
      quote TEXT NOT NULL,
      author_name TEXT NOT NULL,
      event_time TEXT,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (account_uid, entry_id)
    );
    CREATE TABLE IF NOT EXISTS role2_aliases (
      account_uid TEXT NOT NULL,
      alias TEXT NOT NULL,
      canonical_name TEXT NOT NULL,
      PRIMARY KEY (account_uid, alias, canonical_name)
    );
    CREATE TABLE IF NOT EXISTS role2_acceptances (
      account_uid TEXT NOT NULL,
      operation_id TEXT NOT NULL,
      circle_id TEXT NOT NULL,
      proposal_id TEXT NOT NULL,
      base_revision INTEGER NOT NULL,
      scheduled_at_iso TEXT NOT NULL,
      time_zone TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'confirmed', 'needsReview')),
      confirmed_scheduled_at TEXT,
      PRIMARY KEY (account_uid, operation_id),
      UNIQUE (account_uid, circle_id, proposal_id, base_revision)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS role2_active_visit_acceptance
      ON role2_acceptances (account_uid, circle_id, proposal_id)
      WHERE status IN ('queued', 'confirmed');
  `);
}
