// Photos and voice recordings attached to private diary entries.
// Stored only in this browser, one IndexedDB database per signed-in account. Never uploaded.
// Kept separate from the diary store so Role 2's engine/store contract stays text-only.

export interface MediaRecord {
  entryId: string;
  photo?: Blob;
  audio?: Blob;
  audioMime?: string;
  durationMs?: number;
  peaks?: number[];
}

export interface MediaStore {
  get(entryId: string): Promise<MediaRecord | undefined>;
  all(): Promise<MediaRecord[]>;
  put(rec: MediaRecord): Promise<void>;
  clear(): Promise<void>;
}

const cache = new Map<string, MediaStore>();

export function openMedia(uid: string): MediaStore {
  const hit = cache.get(uid);
  if (hit) return hit;
  const dbp = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(`anchor-media-${uid}`, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("media")) req.result.createObjectStore("media", { keyPath: "entryId" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const run = <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T> =>
    dbp.then(
      (db) =>
        new Promise<T>((resolve, reject) => {
          const tx = db.transaction("media", mode);
          const req = fn(tx.objectStore("media"));
          tx.oncomplete = () => resolve((req ? req.result : undefined) as T);
          tx.onerror = () => reject(tx.error);
        }),
    );
  const store: MediaStore = {
    get: (id) => run("readonly", (s) => s.get(id)),
    all: () => run("readonly", (s) => s.getAll()),
    put: (rec) => run("readwrite", (s) => s.put(rec)),
    clear: () => run("readwrite", (s) => s.clear()),
  };
  cache.set(uid, store);
  return store;
}

/** Shrinks a camera photo to at most 1280px on the long side (JPEG) so the local store stays small. */
export async function shrinkPhoto(file: Blob, max = 1280): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 900_000) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.85));
  } catch {
    return file;
  }
}
