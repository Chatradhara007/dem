import { Directory, File, Paths } from 'expo-file-system';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { createRole2Diary } from '../storage/role2Diary';
import type { Role2Account } from '../storage/role2Database';
import { Platform } from 'react-native';

export type Attachment = { kind: 'photo' | 'audio'; uri: string; name: string };
export type Entry = {
  id: string;
  text: string;
  recordedAt: string;
  attachments: Attachment[];
  zone?: string;
  category?: string;
  eventTime?: string | null;
  history?: { text: string; correctedAt: string }[];
};

function diaryFolder(db: SQLiteDatabase) {
  const databaseName = db.databasePath.split('/').pop();
  return databaseName?.startsWith('anchor-account-')
    ? new Directory(Paths.document, 'anchor-account-diaries', databaseName)
    : new Directory(Paths.document, 'anchor-local-diary');
}

export async function persistContactPhoto(uri: string) {
  const contacts = new Directory(Paths.document, 'anchor-contact');
  if (uri.startsWith(`${contacts.uri.replace(/\/$/, '')}/`)) return uri;
  contacts.create({ intermediates: true, idempotent: true });
  const target = new File(contacts, `${Date.now()}-${uri.split('/').pop() || 'photo.jpg'}`);
  await new File(uri).copy(target);
  return target.uri;
}

export async function initialize(db: SQLiteDatabase) {
  await db.execAsync(`CREATE TABLE IF NOT EXISTS entries (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
  if (Platform.OS === 'web') return;
  const folder = diaryFolder(db);
  if (folder.exists) {
    const referenced = new Set((await readEntries(db)).flatMap(entry => entry.attachments.map(item => item.uri)));
    for (const directory of folder.list()) {
      if (!(directory instanceof Directory)) continue;
      for (const file of directory.list()) {
        if (file instanceof File && !referenced.has(file.uri)) deleteFile(file);
      }
    }
  }
}

export async function readEntries(db: SQLiteDatabase): Promise<Entry[]> {
  const rows = await db.getAllAsync<{ payload: string }>('SELECT payload FROM entries ORDER BY id DESC');
  return rows.map(({ payload }) => JSON.parse(payload) as Entry);
}

export async function saveEntry(db: SQLiteDatabase, entry: Entry, account?: Role2Account) {
  const files = new Directory(diaryFolder(db), entry.id);
  const created: File[] = [];
  const attachments: Attachment[] = [];
  try {
    for (const [index, item] of entry.attachments.entries()) {
      if (item.uri.startsWith(`${files.uri.replace(/\/$/, '')}/`)) {
        attachments.push(item);
        continue;
      }
      files.create({ intermediates: true, idempotent: true });
      const extension = item.name.match(/\.[a-zA-Z0-9]{1,8}$/)?.[0] ?? (item.kind === 'audio' ? '.m4a' : '.jpg');
      const destination = new File(files, `${Date.now()}-${index}${extension}`);
      created.push(destination);
      await new File(item.uri).copy(destination);
      attachments.push({ ...item, uri: destination.uri });
    }
    await db.withExclusiveTransactionAsync(async transaction => {
      const row = await transaction.getFirstAsync<{ payload: string }>('SELECT payload FROM entries WHERE id = ?', entry.id);
      const previous = row ? JSON.parse(row.payload) as Entry : undefined;
      const history = previous && previous.text !== entry.text
        ? [...(previous.history ?? []), { text: previous.text, correctedAt: new Date().toISOString() }]
        : previous?.history;
      const payload = { ...entry, attachments, history, zone: previous?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone };
      if (account) {
        const repository = createRole2Diary(transaction, account);
        const stored = await repository.getNote(entry.id);
        if (stored && !entry.text) {
          await transaction.runAsync('DELETE FROM role2_notes WHERE account_uid = ? AND entry_id = ?', account.uid, entry.id);
        } else if (stored) {
          await transaction.runAsync('UPDATE role2_notes SET quote = ?, event_time = ? WHERE account_uid = ? AND entry_id = ?',
            entry.text, entry.eventTime ?? null, account.uid, entry.id);
        } else if (entry.text) {
          await repository.saveConfirmedNote({ entryId: entry.id, text: entry.text, eventTime: entry.eventTime ?? null });
        }
      }
      await transaction.runAsync('INSERT OR REPLACE INTO entries VALUES (?, ?)', entry.id, JSON.stringify(payload));
    });
  } catch (error) {
    for (const file of created) deleteFile(file);
    throw error;
  }
  if (files.exists) {
    for (const file of files.list()) {
      if (file instanceof File && !attachments.some(item => item.uri === file.uri)) deleteFile(file);
    }
  }
}

function deleteFile(file: File) {
  try { if (file.exists) file.delete(); }
  catch { /* The next startup reconciles leftover files. */ }
}

export async function removeEntry(db: SQLiteDatabase, id: string, account?: Role2Account) {
  await db.withExclusiveTransactionAsync(async transaction => {
    await transaction.runAsync('DELETE FROM entries WHERE id = ?', id);
    if (account) await transaction.runAsync('DELETE FROM role2_notes WHERE account_uid = ? AND entry_id = ?', account.uid, id);
  });
  const files = new Directory(diaryFolder(db), id);
  if (files.exists) files.delete();
}

export async function readPreference<T>(db: SQLiteDatabase, key: string, fallback: T): Promise<T> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM preferences WHERE key = ?', key);
  return row ? JSON.parse(row.value) as T : fallback;
}

export async function writePreference(db: SQLiteDatabase, key: string, value: unknown) {
  await db.runAsync('INSERT OR REPLACE INTO preferences VALUES (?, ?)', key, JSON.stringify(value));
}

// The selected Android system model belongs to the device, independent of diary ownership.
export async function nanoPreviewPreference(value?: boolean) {
  const db = await openDatabaseAsync('anchor-local.db', { useNewConnection: true });
  try {
    await db.execAsync('CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    if (value !== undefined) await writePreference(db, 'nanoPreviewFast', value);
    return await readPreference(db, 'nanoPreviewFast', false);
  } finally {
    await db.closeAsync();
  }
}
