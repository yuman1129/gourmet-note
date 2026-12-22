// IndexedDB への保存・読み込み。記録はすべて端末のブラウザ内に保存し、外部には送らない。
const DB_NAME = 'gourmet-note';
const DB_VERSION = 3;

let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    // バージョンが上がったときに、足りない保存先だけを作る（既存のデータは消さない）
    req.onupgradeneeded = (e) => {
      const db = req.result;
      if (e.oldVersion < 1) {
        db.createObjectStore('profile');
        const logs = db.createObjectStore('logs', { keyPath: 'id' });
        logs.createIndex('date', 'date');
        db.createObjectStore('dishes', { keyPath: 'id' });
      }
      if (e.oldVersion < 2) {
        db.createObjectStore('weights', { keyPath: 'date' });
      }
      if (e.oldVersion < 3) {
        // 買い物（その日に買った食材の量・個数・値段）
        const purchases = db.createObjectStore('purchases', { keyPath: 'id' });
        purchases.createIndex('date', 'date');
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // 新しい版のアプリが別のタブで開かれたら、こちらの接続を閉じて更新を邪魔しない
      db.onversionchange = () => {
        db.close();
        dbPromise = undefined;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = undefined;
      reject(req.error);
    };
    // 古い版のアプリが別のタブで開いたままだと、保存先の更新が止まってしまう
    req.onblocked = () => {
      dbPromise = undefined;
      reject(new Error('グルメノートが別のタブやアプリで開いたままになっています。ほかのタブを閉じてから、再読み込みしてください。'));
    };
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
  deleteDish: (id) => tx('dishes', 'readwrite', (s) => done(s.delete(id))),

  /** 期間内で記録がある日付の一覧（カレンダーの印に使う） */
  async logDates(from, to) {
    return new Set((await this.logsBetween(from, to)).map((l) => l.date));
  },

  saveWeight: (date, kg) => tx('weights', 'readwrite', (s) => done(s.put({ date, kg }))),
  deleteWeight: (date) => tx('weights', 'readwrite', (s) => done(s.delete(date))),
  weightsBetween: (from, to) => tx('weights', 'readonly', (s) => done(s.getAll(IDBKeyRange.bound(from, to)))),
  allWeights: () => tx('weights', 'readonly', (s) => done(s.getAll())),

  purchasesByDate: (date) => tx('purchases', 'readonly', (s) => done(s.index('date').getAll(date))),
  purchasesBetween: (from, to) => tx('purchases', 'readonly', (s) => done(s.index('date').getAll(IDBKeyRange.bound(from, to)))),
  allPurchases: () => tx('purchases', 'readonly', (s) => done(s.getAll())),
  savePurchase: (p) => tx('purchases', 'readwrite', (s) => done(s.put(p))),
  deletePurchase: (id) => tx('purchases', 'readwrite', (s) => done(s.delete(id))),

  /** バックアップ用に全データを書き出す */
  async exportAll() {
    return {
      app: 'gourmet-note',
      version: DB_VERSION,
      exportedAt: new Date().toISOString(),
      profile: await this.getProfile(),
      logs: await this.allLogs(),
      dishes: await this.allDishes(),
      weights: await this.allWeights(),
      purchases: await this.allPurchases(),
    };
  },

  /** バックアップから読み込む（同じIDのものは上書き） */
  async importAll(data) {
    if (data?.app !== 'gourmet-note') throw new Error('グルメノートのバックアップファイルではありません');
    if (data.profile) await this.saveProfile(data.profile);
    await tx('logs', 'readwrite', (s) => Promise.all((data.logs ?? []).map((l) => done(s.put(l)))));
    await tx('dishes', 'readwrite', (s) => Promise.all((data.dishes ?? []).map((d) => done(s.put(d)))));
    await tx('weights', 'readwrite', (s) => Promise.all((data.weights ?? []).map((w) => done(s.put(w)))));
    await tx('purchases', 'readwrite', (s) => Promise.all((data.purchases ?? []).map((p) => done(s.put(p)))));
  },

  async clearAll() {
    for (const name of ['profile', 'logs', 'dishes', 'weights']) await tx(name, 'readwrite', (s) => done(s.clear()));
  },
};
