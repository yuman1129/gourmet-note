// IndexedDB への保存・読み込み。記録はすべて端末のブラウザ内に保存し、外部には送らない。
const DB_NAME = 'gourmet-note';
const DB_VERSION = 1;

let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('profile');
      const logs = db.createObjectStore('logs', { keyPath: 'id' });
      logs.createIndex('date', 'date');
      db.createObjectStore('dishes', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const done = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

async function tx(storeName, mode, fn) {
  const db = await open();
  const t = db.transaction(storeName, mode);
  const result = await fn(t.objectStore(storeName));
  await new Promise((resolve, reject) => {
    t.oncomplete = resolve;
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
  return result;
}

export const newId = () => crypto.randomUUID();

export const store = {
  getProfile: () => tx('profile', 'readonly', (s) => done(s.get('me'))),
  saveProfile: (profile) => tx('profile', 'readwrite', (s) => done(s.put(profile, 'me'))),

  logsByDate: (date) => tx('logs', 'readonly', (s) => done(s.index('date').getAll(date))),
  logsBetween: (from, to) =>
    tx('logs', 'readonly', (s) => done(s.index('date').getAll(IDBKeyRange.bound(from, to)))),
  allLogs: () => tx('logs', 'readonly', (s) => done(s.getAll())),
  addLog: (log) => tx('logs', 'readwrite', (s) => done(s.put(log))),
  deleteLog: (id) => tx('logs', 'readwrite', (s) => done(s.delete(id))),

  allDishes: () => tx('dishes', 'readonly', (s) => done(s.getAll())),
  saveDish: (dish) => tx('dishes', 'readwrite', (s) => done(s.put(dish))),

  /** バックアップ用に全データを書き出す */
  async exportAll() {
    return {
      app: 'gourmet-note',
      version: DB_VERSION,
      exportedAt: new Date().toISOString(),
      profile: await this.getProfile(),
      logs: await this.allLogs(),
      dishes: await this.allDishes(),
    };
  },

  /** バックアップから読み込む（同じIDのものは上書き） */
  async importAll(data) {
    if (data?.app !== 'gourmet-note') throw new Error('グルメノートのバックアップファイルではありません');
    if (data.profile) await this.saveProfile(data.profile);
    await tx('logs', 'readwrite', (s) => Promise.all((data.logs ?? []).map((l) => done(s.put(l)))));
    await tx('dishes', 'readwrite', (s) => Promise.all((data.dishes ?? []).map((d) => done(s.put(d)))));
  },

  async clearAll() {
    for (const name of ['profile', 'logs', 'dishes']) await tx(name, 'readwrite', (s) => done(s.clear()));
  },
};
