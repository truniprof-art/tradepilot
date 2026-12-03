// IndexedDB — основне надійне сховище. Жодного localStorage для даних.
const DB_NAME = 'tradepilot';
const DB_VERSION = 2;
let dbp;

export function openDB() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('outlets')) {
        const s = db.createObjectStore('outlets', { keyPath: 'id' });
        s.createIndex('updatedAt', 'updatedAt');
      }
      if (!db.objectStoreNames.contains('goals')) {
        const s = db.createObjectStore('goals', { keyPath: 'id' });
        s.createIndex('updatedAt', 'updatedAt');
      }
      if (!db.objectStoreNames.contains('visits')) {
        const s = db.createObjectStore('visits', { keyPath: 'id' });
        s.createIndex('outletId', 'outletId');
        s.createIndex('date', 'date');
        s.createIndex('updatedAt', 'updatedAt');
      }
      if (!db.objectStoreNames.contains('tasks')) {
        const s = db.createObjectStore('tasks', { keyPath: 'id' });
        s.createIndex('updatedAt', 'updatedAt');
      }
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('backups')) db.createObjectStore('backups', { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('База зайнята іншою вкладкою'));
  });
  return dbp;
}

const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export async function getAll(store) {
  const db = await openDB();
  return wrap(db.transaction(store).objectStore(store).getAll());
}

export async function get(store, key) {
  const db = await openDB();
  return wrap(db.transaction(store).objectStore(store).get(key));
}

export async function byIndex(store, index, query) {
  const db = await openDB();
  return wrap(db.transaction(store).objectStore(store).index(index).getAll(query));
}

export async function range(store, index, lower, upper) {
  const r = upper == null ? IDBKeyRange.lowerBound(lower) : IDBKeyRange.bound(lower, upper);
  return byIndex(store, index, r);
}

// Пакетний запис кількох сховищ однією транзакцією (атомарно)
export async function putMany(map) {
  const db = await openDB();
  const stores = Object.keys(map).filter((k) => map[k] && map[k].length);
  if (!stores.length) return;
  const tx = db.transaction(stores, 'readwrite');
  for (const s of stores) {
    const os = tx.objectStore(s);
    for (const rec of map[s]) os.put(rec);
  }
  return new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error || new Error('Транзакцію скасовано'));
  });
}

export const put = (store, rec) => putMany({ [store]: [rec] });

export async function del(store, key) {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  return new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}

export async function clearStores(stores) {
  const db = await openDB();
  const tx = db.transaction(stores, 'readwrite');
  stores.forEach((s) => tx.objectStore(s).clear());
  return new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
