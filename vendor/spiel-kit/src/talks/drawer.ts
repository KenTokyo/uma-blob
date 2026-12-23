// A small key-value drawer in IndexedDB. Pictures stay blobs. Without IndexedDB (private window) it
// simply forgets on reload; nothing else changes.
export class Drawer {
  private db: Promise<IDBDatabase | null>;

  constructor(name: string) {
    this.db = new Promise((done) => {
      try {
        const r = indexedDB.open(name, 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => done(r.result);
        r.onerror = r.onblocked = () => done(null);
      } catch {
        done(null);
      }
    });
  }

  private async run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
    const db = await this.db;
    if (!db) return undefined;
    return new Promise((done) => {
      try {
        const t = db.transaction('kv', mode);
        const r = work(t.objectStore('kv'));
        t.oncomplete = () => done(r.result);
        t.onerror = t.onabort = () => (console.warn('drawer', t.error?.message), done(undefined));
      } catch (e) {
        console.warn('drawer', (e as Error).message);
        done(undefined);
      }
    });
  }

  get<T>(key: string) {
    return this.run('readonly', (s) => s.get(key) as IDBRequest<T>);
  }
  set(key: string, value: unknown) {
    return this.run('readwrite', (s) => s.put(value, key));
  }
  clear() {
    return this.run('readwrite', (s) => s.clear());
  }
}
