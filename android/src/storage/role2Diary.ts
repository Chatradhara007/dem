import type { DiaryRepository, RecallSource } from '../../../shared/role2/contracts';
import { normalizeRecallAlias, recallConfirmedSources, type ConfirmedAlias } from '../services/recall';
import { isScheduledInstant, type Role2Account, type Role2Database } from './role2Database';

const noteColumns = `entry_id AS sourceEntryId, quote, author_name AS authorName,
  event_time AS eventTime, recorded_at AS recordedAt`;

export function createRole2Diary(db: Role2Database, account: Role2Account): DiaryRepository {
  const { uid, displayName } = account;

  function getNote(entryId: string) {
    return db.getFirstAsync<RecallSource>(
      `SELECT ${noteColumns} FROM role2_notes WHERE account_uid = ? AND entry_id = ?`, uid, entryId,
    );
  }

  function listNotes() {
    return db.getAllAsync<RecallSource>(
      `SELECT ${noteColumns} FROM role2_notes WHERE account_uid = ? ORDER BY recorded_at DESC, entry_id`, uid,
    );
  }

  return {
    async saveConfirmedNote({ entryId, text, eventTime }) {
      if (!entryId.trim() || !text.trim()) throw new Error('A confirmed note needs an ID and text.');
      if (eventTime !== null && !isScheduledInstant(eventTime)) throw new Error('Invalid note event time.');
      const result = await db.runAsync(
        `INSERT INTO role2_notes (account_uid, entry_id, quote, author_name, event_time, recorded_at)
         VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (account_uid, entry_id) DO NOTHING`,
        uid, entryId, text, displayName, eventTime, new Date().toISOString(),
      );
      if (!result.changes) {
        const existing = await getNote(entryId);
        if (existing?.quote !== text || existing.eventTime !== eventTime) {
          throw new Error('The entry ID is already used by a different confirmed note.');
        }
      }
      return { entryId };
    },
    getNote,
    listNotes,
    async confirmAlias(alias, canonicalName) {
      const normalizedAlias = normalizeRecallAlias(alias);
      const normalizedName = normalizeRecallAlias(canonicalName);
      if (!normalizedAlias || !normalizedName) throw new Error('An alias needs two names.');
      await db.runAsync(
        `INSERT INTO role2_aliases (account_uid, alias, canonical_name) VALUES (?, ?, ?)
         ON CONFLICT (account_uid, alias, canonical_name) DO NOTHING`, uid, normalizedAlias, normalizedName,
      );
    },
    async recall(query) {
      const [notes, aliases] = await Promise.all([
        listNotes(),
        db.getAllAsync<ConfirmedAlias>(
          'SELECT alias, canonical_name AS canonicalName FROM role2_aliases WHERE account_uid = ?', uid,
        ),
      ]);
      return recallConfirmedSources(notes, query, aliases);
    },
  };
}
