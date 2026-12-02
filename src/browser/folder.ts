/** Which folder the page is working in, and how it remembers.
 *
 *  A directory handle is the whole of the permission: it can be stored and
 *  taken out again, which is how the tool opens where you left it instead of
 *  asking for the folder on every visit. It cannot be stored as text, so this
 *  is IndexedDB rather than localStorage — handles are structured-cloneable
 *  and nothing else about them survives being written down.
 *
 *  Permission does not come back with the handle. A later visit has to ask
 *  again, which the browser may answer from what the person chose last time or
 *  by putting the question to them. Either way it is their answer, so nothing
 *  here tries to work around a refusal. */

const DB = 'pma';
const STORE = 'folders';
const RECENT = 'recent';

interface Remembered {
  key: string;
  handle: FileSystemDirectoryHandle;
  name: string;
  at: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => done(req.result);
    req.onerror = () => fail(req.error);
  });
}

async function held<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((done, fail) => {
      const req = run(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => done(req.result as T);
      req.onerror = () => fail(req.error);
    });
  } finally {
    db.close();
  }
}

export async function remembered(): Promise<Remembered[]> {
  const list = (await held<Remembered[] | undefined>('readonly', (s) => s.get(RECENT))) ?? [];
  return Array.isArray(list) ? list : [];
}

/** Put a folder at the front of what is remembered, keeping ten. */
export async function remember(handle: FileSystemDirectoryHandle): Promise<Remembered[]> {
  const key = `${handle.name}:${Date.now()}`;
  const was = await remembered();
  const same = await Promise.all(was.map((r) => handle.isSameEntry(r.handle).catch(() => false)));
  const kept = was.filter((_, i) => !same[i]);
  const next = [{ key, handle, name: handle.name, at: Date.now() }, ...kept].slice(0, 10);
  await held('readwrite', (s) => s.put(next, RECENT));
  return next;
}

export async function forget(key: string): Promise<Remembered[]> {
  const next = (await remembered()).filter((r) => r.key !== key);
  await held('readwrite', (s) => s.put(next, RECENT));
  return next;
}

/** Whether the page may still write in a folder it was given before, asking
 *  the person where the browser wants it asked. */
export async function allowed(handle: FileSystemDirectoryHandle, ask: boolean): Promise<boolean> {
  const mode = { mode: 'readwrite' as const };
  if (await handle.queryPermission(mode) === 'granted') return true;
  if (!ask) return false;
  return await handle.requestPermission(mode) === 'granted';
}

/** Whether this browser can reach a folder at all. Chromium can; Firefox and
 *  Safari have both declined to implement the picker, so the page says so
 *  rather than failing at the first click. */
export function canOpenFolders(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export async function pickFolder(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await window.showDirectoryPicker({ id: 'pma-workspace', mode: 'readwrite' });
  } catch (err) {
    // Cancelling the picker is an AbortError, and is not a problem.
    if ((err as { name?: string })?.name === 'AbortError') return null;
    throw err;
  }
}

export type { Remembered };
