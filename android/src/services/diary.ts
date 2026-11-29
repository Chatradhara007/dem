import { Directory, File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

export type Attachment = { kind: 'photo' | 'audio'; uri: string; name: string };
export type Entry = {
  id: string;
  text: string;
  recordedAt: string;
  attachments: Attachment[];
  zone?: string;
  category?: string;
  history?: { text: string; correctedAt: string }[];
};

function diaryFolder() {
  return new Directory(Paths.document, 'anchor-local-diary');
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
  const folder = diaryFolder();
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

export async function saveEntry(db: SQLiteDatabase, entry: Entry) {
  const files = new Directory(diaryFolder(), entry.id);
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

export async function removeEntry(db: SQLiteDatabase, id: string) {
  await db.runAsync('DELETE FROM entries WHERE id = ?', id);
  const files = new Directory(diaryFolder(), id);
  if (files.exists) files.delete();
}

export async function readPreference<T>(db: SQLiteDatabase, key: string, fallback: T): Promise<T> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM preferences WHERE key = ?', key);
  return row ? JSON.parse(row.value) as T : fallback;
}

export async function writePreference(db: SQLiteDatabase, key: string, value: unknown) {
  await db.runAsync('INSERT OR REPLACE INTO preferences VALUES (?, ?)', key, JSON.stringify(value));
}
