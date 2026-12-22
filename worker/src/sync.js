// 端末どうしの同期の保存場所（Cloudflare Durable Objects・無料プランの SQLite）
// ・1人（1つの同期コード）につき1つの SyncSpace に分けて保存する
// ・中身（d）はアプリが暗号化してから送ってくるので、サーバーでは読めない
// ・同じ記録を2台で直したときは、あとから直したほう（t が大きいほう）を残す

const SPACE_RE = /^[\w-]{22}$/;
const KEY_RE = /^[\w-]{22}$/;
export const LIMITS = {
  body: 1024 * 1024, // 1回に送れる大きさ
  changes: 200, // 1回に送れる件数
  record: 128 * 1024, // 記録1件の大きさ
  records: 50000, // 1人あたりの件数
  bytes: 30 * 1024 * 1024, // 1人あたりの合計の大きさ
  page: 500, // 1回に返す件数
  pageBytes: 1024 * 1024,
};

const validChange = (c) =>
  c && typeof c === 'object' && KEY_RE.test(c.k) && Number.isSafeInteger(c.t) && c.t > 0 && typeof c.d === 'string' && c.d.length > 0 && c.d.length <= LIMITS.record;

/** 送られてきた内容を確かめる。おかしいときは null */
export function parseSyncBody(text) {
  let b;
  try {
    b = JSON.parse(text);
  } catch {
    return null;
  }
  if (!b || typeof b !== 'object' || typeof b.space !== 'string' || !SPACE_RE.test(b.space)) return null;
  const { space, action = 'sync', since = 0, changes = [], create = false } = b;
  if (action === 'delete') return { space, action };
  if (action !== 'sync' || !Number.isSafeInteger(since) || since < 0) return null;
  if (!Array.isArray(changes) || changes.length > LIMITS.changes || !changes.every(validChange)) return null;
  return { space, action, since, changes, create: create === true };
}

/** 1人分の保存場所 */
export class SyncSpace {
  constructor(ctx) {
    this.ctx = ctx;
    this.sql = ctx.storage.sql;
  }

  async fetch(request) {
    const { status, body } = await this.handle(await request.json());
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }

  exists() {
    return this.sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'records'").toArray().length > 0;
  }

  async handle({ action, since, changes, create }) {
    if (action === 'delete') {
      await this.ctx.storage.deleteAll();
      return { status: 200, body: { deleted: true } };
    }
    // まちがったコードで新しい保存場所ができないように、作るのは create のときだけ
    if (!this.exists()) {
      if (!create) return { status: 200, body: { exists: false } };
      this.sql.exec('CREATE TABLE records (k TEXT PRIMARY KEY, t INTEGER NOT NULL, seq INTEGER NOT NULL, d TEXT NOT NULL) WITHOUT ROWID');
      this.sql.exec('CREATE UNIQUE INDEX records_seq ON records (seq)');
    }
    const now = Date.now();
    const result = this.ctx.storage.transactionSync(() => this.merge(since, changes, now));
    return result.full ? { status: 507, body: { error: { code: 507, message: 'SPACE_FULL' } } } : { status: 200, body: { exists: true, now, ...result } };
  }

  merge(since, changes, now) {
    const start = this.sql.exec('SELECT COALESCE(MAX(seq), 0) AS seq FROM records').one().seq;
    let seq = start;
    const rejected = [];
    if (changes.length) {
      const used = this.sql.exec('SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(d)), 0) AS size FROM records').one();
      const added = changes.reduce((sum, c) => sum + c.d.length, 0);
      if (used.n + changes.length > LIMITS.records || used.size + added > LIMITS.bytes) return { full: true };
    }
    for (const c of changes) {
      const t = Math.min(c.t, now); // 時計が進んでいる端末が、ずっと勝ち続けないように
      const old = this.sql.exec('SELECT t, seq FROM records WHERE k = ?', c.k).toArray()[0];
      if (old && old.t >= t) {
        // 差分として返る分（since より後）は、二重に返さない
        if (old.seq <= since) rejected.push(c.k);
        continue;
      }
      seq += 1;
      this.sql.exec('INSERT INTO records (k, t, seq, d) VALUES (?, ?, ?, ?) ON CONFLICT (k) DO UPDATE SET t = excluded.t, seq = excluded.seq, d = excluded.d', c.k, t, seq, c.d);
    }

    // ほかの端末の変更を返す（いま受け取ったばかりのものは返さない）
    const rows = [];
    let size = 0;
    let more = false;
    for (const r of this.sql.exec('SELECT k, t, seq, d FROM records WHERE seq > ? AND seq <= ? ORDER BY seq LIMIT ?', since, start, LIMITS.page + 1)) {
      if (rows.length >= LIMITS.page || (rows.length && size + r.d.length > LIMITS.pageBytes)) {
        more = true;
        break;
      }
      rows.push(r);
      size += r.d.length;
    }
    const next = more ? rows.at(-1).seq : seq;
    for (const k of rejected) rows.push(this.sql.exec('SELECT k, t, seq, d FROM records WHERE k = ?', k).one());
    return { seq: next, more, changes: rows.map(({ k, t, d }) => ({ k, t, d })) };
  }
}
