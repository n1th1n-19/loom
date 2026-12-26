import type { Mood } from './instruments';
import type { Take, Worn } from './model';
import type { Link } from './share';

/** A cloth put away, with its recording if it had one. */
export interface Kept {
  id: string;
  name: string;
  /** When it was put away. */
  at: number;
  worn: Worn;
  /** Columns and rows of the cloth when it was put away. */
  n: number;
  m: number;
  mood: Mood;
  take?: Take;
  preview: Blob;
  /** Set if it has been shared, and can still be taken down. */
  link?: Link;
}

let opened: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  opened ??= new Promise((done, failed) => {
    const request = indexedDB.open('loom', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('wardrobe', { keyPath: 'id' });
    request.onsuccess = () => done(request.result);
    request.onerror = () => failed(request.error);
  });
  opened.catch(() => (opened = undefined));
  return opened;
}

async function run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const work = (await open()).transaction('wardrobe', mode);
  const request = act(work.objectStore('wardrobe'));
  return new Promise((done, failed) => {
    // Wait for the whole transaction, so that "kept" means it is really on the disk.
    work.oncomplete = () => done(request.result);
    work.onabort = work.onerror = () => failed(work.error ?? request.error);
  });
}

/** Everything kept on this device, newest first. */
export const list = async (): Promise<Kept[]> =>
  (await run('readonly', (store) => store.getAll() as IDBRequest<Kept[]>)).sort((a, b) => b.at - a.at);
export const put = (kept: Kept): Promise<unknown> => run('readwrite', (store) => store.put(kept));
export const remove = (id: string): Promise<unknown> => run('readwrite', (store) => store.delete(id));
