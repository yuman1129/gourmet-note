// IndexedDB への保存・読み込み。記録はすべて端末のブラウザ内に保存する。
// 同期を使っているときは、変えた記録の印を outbox に残し、js/sync/sync.js が暗号化して送る。
const DB_NAME = 'gourmet-note';
const DB_VERSION = 4;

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
      if (e.oldVersion < 4) {
        // 端末どうしの同期: 設定（コードと、どこまで受け取ったか）と、まだ送っていない変更の印
        db.createObjectStore('sync');
        db.createObjectStore('outbox', { keyPath: 'k' });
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

/** names に1つの名前を渡すと fn にその保存先を、配列を渡すと名前で引ける形で渡す */
async function tx(names, mode, fn) {
  const db = await open();
  const t = db.transaction(names, mode);
  const finished = new Promise((resolve, reject) => {
    t.oncomplete = resolve;
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
  finished.catch(() => {}); // fn が先に失敗したときに、未処理のエラーにしない
  const result = await fn(Array.isArray(names) ? Object.fromEntries(names.map((n) => [n, t.objectStore(n)])) : t.objectStore(names));
  await finished;
  return result;
}

// ---- 同期する記録の種類 ----
const TABLES = ['profile', 'logs', 'dishes', 'weights', 'purchases'];
const KINDS = [...TABLES, 'foods'];
const keyOf = (kind, v) => (kind === 'profile' ? 'me' : kind === 'weights' ? v.date : v.id);
const putIn = (s, kind, v) => (kind === 'profile' ? s.put(v, 'me') : s.put(v));

let onChange = () => {};

/** 変えた記録の印を残す（同期を使っていないときは何もしない） */
async function mark(s, kind, ids) {
  const config = await done(s.sync.get('config'));
  if (!config) return;
  const t = Date.now() + (config.offset ?? 0);
  for (const id of ids) s.outbox.put({ k: `${kind}:${id}`, kind, id, t });
}

async function save(kind, values) {
  if (!values.length) return;
  await tx([kind, 'sync', 'outbox'], 'readwrite', async (s) => {
    for (const v of values) putIn(s[kind], kind, v);
    await mark(s, kind, values.map((v) => keyOf(kind, v)));
  });
  onChange();
}

async function remove(kind, id) {
  await tx([kind, 'sync', 'outbox'], 'readwrite', async (s) => {
    s[kind].delete(id);
    await mark(s, kind, [id]);
  });
  onChange();
}

// 自分で追加した材料（成分表にないもの）。画面からすぐ読めるように localStorage に置く
const MY_FOODS_KEY = 'gourmet-note:my-foods';
function readMyFoods() {
  try {
    return JSON.parse(localStorage.getItem(MY_FOODS_KEY) ?? '[]');
  } catch {
    return [];
  }
}
const writeMyFoods = (list) => localStorage.setItem(MY_FOODS_KEY, JSON.stringify(list.slice(0, 200)));

export const newId = () => crypto.randomUUID();

export const store = {
  getProfile: () => tx('profile', 'readonly', (s) => done(s.get('me'))),
  saveProfile: (profile) => save('profile', [profile]),

  logsByDate: (date) => tx('logs', 'readonly', (s) => done(s.index('date').getAll(date))),
  logsBetween: (from, to) =>
    tx('logs', 'readonly', (s) => done(s.index('date').getAll(IDBKeyRange.bound(from, to)))),
  allLogs: () => tx('logs', 'readonly', (s) => done(s.getAll())),
  addLog: (log) => save('logs', [log]),
  deleteLog: (id) => remove('logs', id),

  allDishes: () => tx('dishes', 'readonly', (s) => done(s.getAll())),
  saveDish: (dish) => save('dishes', [dish]),
  deleteDish: (id) => remove('dishes', id),

  /** 期間内で記録がある日付の一覧（カレンダーの印に使う） */
  async logDates(from, to) {
    return new Set((await this.logsBetween(from, to)).map((l) => l.date));
  },

  saveWeight: (date, kg) => save('weights', [{ date, kg }]),
  deleteWeight: (date) => remove('weights', date),
  weightsBetween: (from, to) => tx('weights', 'readonly', (s) => done(s.getAll(IDBKeyRange.bound(from, to)))),
  allWeights: () => tx('weights', 'readonly', (s) => done(s.getAll())),

  purchasesByDate: (date) => tx('purchases', 'readonly', (s) => done(s.index('date').getAll(date))),
  purchasesBetween: (from, to) => tx('purchases', 'readonly', (s) => done(s.index('date').getAll(IDBKeyRange.bound(from, to)))),
  allPurchases: () => tx('purchases', 'readonly', (s) => done(s.getAll())),
  savePurchase: (p) => save('purchases', [p]),
  deletePurchase: (id) => remove('purchases', id),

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
    if (data.profile) await save('profile', [data.profile]);
    for (const kind of ['logs', 'dishes', 'weights', 'purchases']) await save(kind, data[kind] ?? []);
  },

  /** この端末のデータをすべて消す（同期もやめる。サーバーとほかの端末の記録は残る） */
  async clearAll() {
    localStorage.removeItem(MY_FOODS_KEY);
    await tx([...TABLES, 'sync', 'outbox'], 'readwrite', (s) => Object.values(s).forEach((x) => x.clear()));
  },

  myFoods: readMyFoods,
  async saveMyFood(food) {
    writeMyFoods([food, ...readMyFoods().filter((f) => f.name !== food.name)]);
    await tx(['sync', 'outbox'], 'readwrite', (s) => mark(s, 'foods', [food.name]));
    onChange();
  },
};

/** 同期（js/sync/sync.js）だけが使う入口 */
export const syncStore = {
  /** 記録が変わったときに呼ばれる関数を登録する */
  onChange(fn) {
    onChange = fn;
  },
  getConfig: () => tx('sync', 'readonly', (s) => done(s.get('config'))),

  /** 同期をはじめる。今ある記録はすべて送る（同じ記録がサーバーにあれば、サーバーのほうを残す） */
  start: (config) =>
    tx([...TABLES, 'sync', 'outbox'], 'readwrite', async (s) => {
      s.sync.put(config, 'config');
      s.outbox.clear();
      const add = (kind, id) => s.outbox.put({ k: `${kind}:${id}`, kind, id, t: 1 });
      for (const kind of TABLES) for (const id of await done(s[kind].getAllKeys())) add(kind, id);
      for (const f of readMyFoods()) add('foods', f.name);
    }),

  stop: () =>
    tx(['sync', 'outbox'], 'readwrite', (s) => {
      s.sync.clear();
      s.outbox.clear();
    }),

  /** まだ送っていない変更を、今の中身（消した記録は null）をつけて返す */
  pending: (limit) =>
    tx([...TABLES, 'outbox'], 'readonly', async (s) => {
      const marks = await done(s.outbox.getAll(null, limit));
      const foods = readMyFoods();
      const values = await Promise.all(marks.map((m) => (m.kind === 'foods' ? foods.find((f) => f.name === m.id) : done(s[m.kind].get(m.id)))));
      return marks.map((m, i) => ({ ...m, v: values[i] ?? null }));
    }),

  /**
   * サーバーの返事を反映する
   * @param {string} space 送った先。途中で同期をやめたり、つなぎ直したりしていたら反映しない
   * @param {{k:string, t:number}[]} sent 送り終えた変更（送っている間にまた変わったものは、印を残す）
   * @param {{kind:string, id:string, t:number, v:object|null}[]} incoming ほかの端末の変更
   * @returns {Promise<number>} この端末で変わった件数
   */
  apply: (space, sent, incoming, configPatch) =>
    tx([...TABLES, 'sync', 'outbox'], 'readwrite', async (s) => {
      const config = await done(s.sync.get('config'));
      if (config?.space !== space) return 0;
      for (const { k, t } of sent) {
        if ((await done(s.outbox.get(k)))?.t === t) s.outbox.delete(k);
      }
      let changed = 0;
      let foods = null;
      for (const { kind, id, t, v } of incoming) {
        if (!KINDS.includes(kind) || (v && kind !== 'foods' && keyOf(kind, v) !== id)) continue;
        const k = `${kind}:${id}`;
        const mine = await done(s.outbox.get(k));
        if (mine && mine.t > t) continue; // この端末で、もっとあとに直している
        if (kind === 'profile' && (!v || v.isDefault)) {
          // 「あとで設定」のままのプロフィールで、入力済みのプロフィールを消さない
          const local = await done(s.profile.get('me'));
          if (local && !local.isDefault) {
            s.outbox.put({ k, kind, id, t: Date.now() + (configPatch.offset ?? 0) });
            continue;
          }
        }
        s.outbox.delete(k);
        if (kind === 'foods') {
          foods = (foods ?? readMyFoods()).filter((f) => f.name !== id);
          if (v) foods.unshift(v);
        } else if (v) putIn(s[kind], kind, v);
        else s[kind].delete(id);
        changed += 1;
      }
      if (foods) writeMyFoods(foods);
      s.sync.put({ ...config, ...configPatch }, 'config');
      return changed;
    }),
};
