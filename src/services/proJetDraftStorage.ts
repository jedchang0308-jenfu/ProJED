// The v1 clients all request an explicit database version. A version change
// fences their writers. Only commit that fence after a durable copy and readback.
export const draftStores = {
  'projet-task-detail-drafts-v1': { drafts: 'key' },
  'projet-draft-recovery': { 'meeting-drafts': 'scopeKey' },
  'projet-dev123-meeting-audio': { segments: 'key', pointers: 'key' },
} as const;

type DraftDb = keyof typeof draftStores;
const META = '__projet_cutover';
const fail = () => new Error('PROJET_DRAFT_MIGRATION_INCOMPLETE');

function request<T>(op: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    op.onsuccess = () => resolve(op.result);
    op.onerror = () => reject(op.error ?? fail());
  });
}

function committed(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? fail());
  });
}

async function equal(a: unknown, b: unknown): Promise<boolean> {
  if (Object.is(a, b)) return true;
  if (a instanceof Blob && b instanceof Blob) {
    if (a.type !== b.type || a.size !== b.size) return false;
    for (let i = 0; i < a.size; i += 65536) {
      const [x, y] = await Promise.all([a, b].map(blob => blob.slice(i, i + 65536).arrayBuffer()));
      const bytes = new Uint8Array(y);
      if (!new Uint8Array(x).every((v, j) => v === bytes[j])) return false;
    }
    return true;
  }
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object'
    || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
  } else if (Object.getPrototypeOf(a) !== Object.prototype) return false;
  if (Object.keys(a).length !== Object.keys(b).length) return false;
  for (const [key, item] of Object.entries(a)) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || !await equal(item, (b as Record<string, unknown>)[key])) return false;
  }
  return true;
}

function destination(name: DraftDb) {
  const op = indexedDB.open(name, 1);
  op.onupgradeneeded = () => {
    for (const [store, keyPath] of Object.entries(draftStores[name])) {
      op.result.createObjectStore(store, { keyPath });
    }
    op.result.createObjectStore(META);
  };
  return request(op);
}

async function copy(source: IDBTransaction, dest: IDBDatabase, name: DraftDb) {
  const names = Object.keys(draftStores[name]);
  const rows = await Promise.all(names.map(key =>
    source.db.objectStoreNames.contains(key)
      ? request(source.objectStore(key).getAll()) : Promise.resolve([])));
  const tx = dest.transaction([...names, META], 'readwrite', { durability: 'strict' });
  const done = committed(tx);
  // A crash after the destination commit but before the fence may leave a
  // complete staging copy. Validate it, never overwrite a conflicting target.
  const meta = tx.objectStore(META);
  const read = meta.get('token');
  let token: string;
  read.onsuccess = () => {
    token = read.result ?? crypto.randomUUID();
    if (read.result !== undefined) return;
    try {
      meta.add(token, 'token');
      names.forEach((key, i) => {
        const store = tx.objectStore(key);
        for (const row of rows[i]) store.add(row);
      });
    } catch { try { tx.abort(); } catch { /* already aborted */ } }
  };
  await done;
  const check = dest.transaction([...names, META], 'readonly');
  const [saved, ...values] = await Promise.all([
    request(check.objectStore(META).get('token')),
    ...names.map(key => request(check.objectStore(key).getAll())),
  ]);
  if (typeof saved !== 'string' || saved !== token! || !await equal(rows, values)) throw fail();
  return saved;
}

// Entry point for application stores. If the device cannot allocate a second
// copy, continue on the intact old database only when no staging copy exists.
// Never recreate an old database or silently operate on a split pair.
export async function openDraftStorage(name: DraftDb): Promise<IDBDatabase> {
  try {
    return await openProJetDrafts(name);
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'QuotaExceededError') throw error;
    const legacy = indexedDB.open(name.replace(/^projet-/, 'projed-'), 1);
    legacy.onupgradeneeded = () => legacy.transaction?.abort();
    const db = await request(legacy);
    db.onversionchange = () => db.close();
    try {
      const stores = Object.keys(draftStores[name]);
      if (!stores.every(key => db.objectStoreNames.contains(key))) throw error;
      // Hold v1 open during inspection so no upgrader can stage a copy between
      // checking the destination and handing the connection to the caller.
      const target = await destination(name);
      try {
        const keys = [...stores, META];
        const tx = target.transaction(keys);
        const counts = await Promise.all(keys.map(key => request(tx.objectStore(key).count())));
        if (counts.some(count => count !== 0)) throw fail();
      } finally { target.close(); }
      return db;
    } catch (failure) {
      db.close();
      throw failure;
    }
  }
}

export async function openProJetDrafts(name: DraftDb): Promise<IDBDatabase> {
  const dest = await destination(name);
  dest.onversionchange = () => dest.close();
  try {
    const legacy = name.replace(/^projet-/, 'projed-');
    const anchor = await new Promise<IDBDatabase>((resolve, reject) => {
      let reason: unknown;
      const op = indexedDB.open(legacy, 2);
      let abandoned = false;
      op.onblocked = () => { abandoned = true; reject(fail()); };
      op.onerror = () => reject(reason ?? op.error ?? fail());
      op.onsuccess = () => {
        if (abandoned) op.result.close();
        else resolve(op.result);
      };
      op.onupgradeneeded = event => {
        const tx = op.transaction!;
        if (abandoned || (event.oldVersion !== 0 && event.oldVersion !== 1)) {
          tx.abort();
          return;
        }
        const spec: Record<string,string> = draftStores[name];
        for (const key of Array.from(op.result.objectStoreNames)) {
          if (!Object.prototype.hasOwnProperty.call(spec, key) || tx.objectStore(key).keyPath !== spec[key]) {
            tx.abort();
            return;
          }
        }
        const marker = op.result.createObjectStore(META);
        let token: string | undefined;
        let failed = false;
        // IndexedDB autocommits between async tasks. Keep the upgrade exclusive
        // until the other database has completed its own transaction.
        const tick = () => {
          if (failed) { tx.abort(); return; }
          if (!token) { marker.count().onsuccess = tick; return; }
          // Retire the old stores and publish the fence in the SAME transaction.
          // Otherwise a later account logout would leave private drafts behind.
          // Aborting either operation restores the complete v1 database.
          try {
            marker.add(token, 'token');
            for (const key of Object.keys(spec)) {
              if (op.result.objectStoreNames.contains(key)) op.result.deleteObjectStore(key);
            }
          } catch { try { tx.abort(); } catch { /* already aborted */ } }
        };
        tick();
        void copy(tx, dest, name).then(value => { token = value; }, error => { reason = error; failed = true; });
      };
    });
    try {
      const [left, right] = await Promise.all([anchor, dest].map(db =>
        request(db.transaction(META).objectStore(META).get('token'))));
      if (!left || left !== right) throw fail();
    } finally { anchor.close(); }
    return dest;
  } catch (error) {
    dest.close();
    throw error;
  }
}
