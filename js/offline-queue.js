// js/offline-queue.js
// Mobil offline-infrastruktur: IndexedDB med to stores.
//  - 'cache': JSON-cache af sagsliste/-detaljer (sagas cache ryddes VED BEVIDST logout,
//    aldrig ved 401/netfejl).
//  - 'queue': offline-ko af tidsregistreringer og billeder. Billeder gemmes som Blob
//    (IKKE base64). Graenser: max 30 elementer / ca. 100 MB i blobs.
const DB_NAME = 'sg-mobile';
const DB_VERSION = 1;
export const MAX_QUEUE_ITEMS = 30;
export const MAX_QUEUE_BYTES = 100 * 1024 * 1024; // ~100 MB

let dbPromise = null;
function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = req.result;
        if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache');
        if (!db.objectStoreNames.contains('queue')) {
          const q = db.createObjectStore('queue', { keyPath: 'id', autoIncrement: true });
          q.createIndex('kind', 'kind');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function tx(store, mode, fn) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let req;
    try { req = fn(s); } catch (e) { reject(e); return; }
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
  }));
}

// ---------- Cache (sagsliste/-detaljer) ----------
export async function cachePut(key, value) {
  return tx('cache', 'readwrite', s => s.put(value, key));
}
export async function cacheGet(key) {
  return tx('cache', 'readonly', s => s.get(key));
}
export async function cacheClear() {
  return tx('cache', 'readwrite', s => s.clear());
}

// ---------- Ko (offline tider + billeder) ----------
// item: { kind: 'time'|'photo', orderId, clientId, payload, blobs: [{name, blob}], status: 'pending'|'sending', error?, createdAt }
export async function queueAdd(item) {
  const items = await queueList();
  if (items.length >= MAX_QUEUE_ITEMS) {
    const err = new Error('Køen er fuld (max ' + MAX_QUEUE_ITEMS + ' elementer). Åbn appen med internet, så køen kan sendes.');
    err.queueFull = true;
    throw err;
  }
  const bytes = items.reduce((n, i) => n + (i.blobBytes || 0), 0) + (item.blobBytes || 0);
  if (bytes > MAX_QUEUE_BYTES) {
    const err = new Error('Køen er fuld (ca. 100 MB grænse). Åbn appen med internet, så køen kan sendes.');
    err.queueFull = true;
    throw err;
  }
  const id = await tx('queue', 'readwrite', s => s.add(item));
  return id;
}
export async function queueList() {
  return tx('queue', 'readonly', s => s.getAll());
}
export async function queueGet(id) {
  return tx('queue', 'readonly', s => s.get(id));
}
export async function queueUpdate(id, patch) {
  const cur = await queueGet(id);
  if (!cur) return;
  return tx('queue', 'readwrite', s => s.put(Object.assign(cur, patch), id));
}
export async function queueRemove(id) {
  return tx('queue', 'readwrite', s => s.delete(id));
}
export async function queueCount() {
  const all = await queueList();
  return all.length;
}
