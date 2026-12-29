/**
 * What stays between visits, in IndexedDB. All sites of the author share the
 * origin, so the name matters. A browser may forbid the storage: then nothing
 * is kept, and the rest works.
 */
export interface Kept {
  base: Uint8Array<ArrayBuffer>; // SQLite with all the versions
  stamp: string; // changes with every write: other tabs see that their copy is old
  view: string; // the department as it was shown last: it is on the screen before Python is ready
}

function use<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return new Promise((done) => {
    const nothing = () => done(undefined);
    try {
      const opening = indexedDB.open('smena', 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore('kept');
      opening.onerror = nothing;
      opening.onsuccess = () => {
        const db = opening.result;
        const deal = db.transaction('kept', mode);
        const request = work(deal.objectStore('kept'));
        deal.oncomplete = () => (db.close(), done(request?.result));
        deal.onerror = deal.onabort = () => (db.close(), nothing());
      };
    } catch {
      nothing();
    }
  });
}

export const kept = <K extends keyof Kept>(key: K) => use<Kept[K]>('readonly', (s) => s.get(key));
export const keep = (what: Partial<Kept>) => use('readwrite', (s) => {
  for (const [key, value] of Object.entries(what)) s.put(value, key);
});
