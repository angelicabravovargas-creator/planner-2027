// Planner 2027 · almacenamiento local en IndexedDB.
// Nada sale del dispositivo: no hay servidor ni sincronización remota.

const DB_NAME = 'planner-2027';
const DB_VERSION = 2;
export const STORES = ['pages', 'ink', 'meta', 'records'];
const KEY_PATHS = { pages: 'id', ink: 'id', meta: 'key', records: 'id' };

let dbPromise = null;

export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          const os = db.createObjectStore(name, { keyPath: KEY_PATHS[name] });
          if (name === 'records') os.createIndex('type', 'type');
        }
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // Si otra pestaña actualiza la base, cerramos para no bloquearla.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('La base de datos está bloqueada por otra ventana abierta.'));
  });
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transacción cancelada'));
  });
}

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function get(store, key) {
  const db = await openDb();
  return request(db.transaction(store).objectStore(store).get(key));
}

export async function put(store, value) {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  return done(tx);
}

export async function remove(store, key) {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  return done(tx);
}

export async function getAll(store) {
  const db = await openDb();
  return request(db.transaction(store).objectStore(store).getAll());
}

export async function count(store) {
  const db = await openDb();
  return request(db.transaction(store).objectStore(store).count());
}

// Lee todas las tablas en una sola transacción (instantánea coherente).
export async function readEverything() {
  const db = await openDb();
  const tx = db.transaction(STORES);
  const out = {};
  await Promise.all(STORES.map(async (s) => {
    out[s] = await request(tx.objectStore(s).getAll());
  }));
  return out;
}

// Escribe un conjunto de cambios de forma atómica: o se aplica todo o nada.
// changes = { store: { put: [...], clear: bool } }
export async function applyAtomically(changes) {
  const db = await openDb();
  const names = Object.keys(changes);
  const tx = db.transaction(names, 'readwrite');
  for (const name of names) {
    const os = tx.objectStore(name);
    if (changes[name].clear) os.clear();
    for (const rec of changes[name].put || []) os.put(rec);
  }
  return done(tx);
}

// ---------- Registros (hábitos, tareas, metas, turnos…) ----------
export async function listRecords(type, { includeDeleted = false } = {}) {
  const db = await openDb();
  const all = await request(db.transaction('records').objectStore('records').index('type').getAll(type));
  return includeDeleted ? all : all.filter((r) => !r.deleted);
}

export function newId(prefix) {
  const rnd = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`).replace(/-/g, '').slice(0, 12);
  return `${prefix}_${rnd}`;
}

export async function saveRecord(rec) {
  const now = Date.now();
  const out = { createdAt: now, ...rec, updatedAt: now };
  await put('records', out);
  return out;
}

// Borrado con «lápida»: así un respaldo antiguo no vuelve a crear lo eliminado.
export async function deleteRecord(rec) {
  await put('records', { id: rec.id, type: rec.type, deleted: true, updatedAt: Date.now() });
}

export async function getMeta(key, fallback = null) {
  const rec = await get('meta', key);
  return rec ? rec.value : fallback;
}

export function setMeta(key, value) {
  return put('meta', { key, value, updatedAt: Date.now() });
}

// Solicita almacenamiento persistente (Safari lo concede con más facilidad
// cuando la app está instalada en la pantalla de inicio).
export async function requestPersistence() {
  const s = navigator.storage;
  if (!s || !s.persist) return { supported: false, persisted: false };
  let persisted = await s.persisted();
  if (!persisted) {
    try { persisted = await s.persist(); } catch { /* sin soporte */ }
  }
  let usage = null, quota = null;
  if (s.estimate) {
    try { ({ usage, quota } = await s.estimate()); } catch { /* sin soporte */ }
  }
  return { supported: true, persisted, usage, quota };
}
