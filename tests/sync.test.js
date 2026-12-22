import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { deriveKeys, formatCode, newCode, parseCode, seal, unseal } from '../js/sync/code.js';
import worker from '../worker/src/index.js';
import { LIMITS, SyncSpace } from '../worker/src/sync.js';

/** Durable Object の保存場所のかわり（本物と同じ SQLite） */
function fakeNamespace() {
  const spaces = new Map();
  const make = () => {
    let db = new DatabaseSync(':memory:');
    const sql = {
      exec(q, ...args) {
        const rows = db.prepare(q).all(...args);
        return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
      },
    };
    const storage = { sql, transactionSync: (fn) => fn(), deleteAll: async () => void (db = new DatabaseSync(':memory:')) };
    const space = new SyncSpace({ storage });
    return { fetch: (url, init) => space.fetch(new Request(url, init)) };
  };
  return { idFromName: (n) => n, get: (n) => spaces.get(n) ?? spaces.set(n, make()).get(n) };
}

const post = async (env, body, origin = 'https://yuman1129.github.io') => {
  const res = await worker.fetch(new Request('https://x.example/v1/sync', { method: 'POST', headers: { Origin: origin }, body: JSON.stringify(body) }), env);
  return { status: res.status, body: await res.json() };
};
const SPACE = 'A'.repeat(22);
const key = (n) => String(n).padStart(22, '0');
const change = (n, t, d = `d${n}-${t}`) => ({ k: key(n), t, d });

describe('同期コード', () => {
  it('16文字のコードを、表記ゆれやリンクごとの貼り付けから読み取る', () => {
    const code = newCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{16}$/);
    expect(parseCode(formatCode(code))).toBe(code);
    expect(parseCode(`https://yuman1129.github.io/gourmet-note/?openExternalBrowser=1#/link?k=${code}`)).toBe(code);
    expect(parseCode('ｏｉｌ1 2345ー6789-abcd')).toBe('011123456789ABCD');
    expect(parseCode('ABCD-1234')).toBeNull();
    expect(parseCode('UUUU-UUUU-UUUU-UUUU')).toBeNull();
  });

  it('暗号化した記録は、同じコードでだけ読める', async () => {
    const a = await deriveKeys('0123456789ABCDEF');
    const same = await deriveKeys('0123456789ABCDEF');
    const other = await deriveKeys('0123456789ABCDEG');
    expect(a.space).toMatch(/^[\w-]{22}$/);
    expect(a.space).toBe(same.space);
    expect(a.space).not.toBe(other.space);
    const record = { kind: 'logs', id: 'x1', t: 5, v: { id: 'x1', label: 'たまご' } };
    const sealed = await seal(a, record);
    expect(JSON.stringify(sealed)).not.toContain('logs');
    expect(await unseal(same, sealed)).toEqual(record);
    expect(await unseal(other, sealed)).toBeNull();
    expect(await unseal(a, { ...sealed, k: key(1) })).toBeNull();
  });
});

describe('同期サーバー', () => {
  it('作っていないコードは「ない」と答え、作ると使える', async () => {
    const env = { SYNC: fakeNamespace() };
    expect((await post(env, { space: SPACE })).body).toEqual({ exists: false });
    expect((await post(env, { space: SPACE, changes: [change(1, 10)] })).body).toEqual({ exists: false });
    expect((await post(env, { space: SPACE, create: true })).body).toMatchObject({ exists: true, seq: 0, changes: [] });
  });

  it('別の端末に変更を届け、送った本人には返さない。別の人の記録とは混ざらない', async () => {
    const env = { SYNC: fakeNamespace() };
    const a = await post(env, { space: SPACE, create: true, changes: [change(1, 10), change(2, 10)] });
    expect(a.body).toMatchObject({ seq: 2, changes: [] });
    const b = await post(env, { space: SPACE, since: 0, changes: [change(3, 11)] });
    expect(b.body.changes.map((c) => c.k)).toEqual([key(1), key(2)]);
    expect(b.body.seq).toBe(3);
    expect((await post(env, { space: SPACE, since: a.body.seq })).body.changes).toEqual([change(3, 11)]);
    expect((await post(env, { space: 'B'.repeat(22), create: true })).body.changes).toEqual([]);
  });

  it('同じ記録は、あとから直したほうを残し、負けたほうには今の中身を返す', async () => {
    const env = { SYNC: fakeNamespace() };
    const first = await post(env, { space: SPACE, create: true, changes: [change(1, 20, 'new')] });
    const late = await post(env, { space: SPACE, since: first.body.seq, changes: [change(1, 15, 'old')] });
    expect(late.body.changes).toEqual([change(1, 20, 'new')]);
    const dup = await post(env, { space: SPACE, since: 0, changes: [change(1, 15, 'old')] });
    expect(dup.body.changes).toHaveLength(1);
    await post(env, { space: SPACE, since: 1, changes: [change(1, 30, 'newest')] });
    expect((await post(env, { space: SPACE, since: 1 })).body.changes).toEqual([change(1, 30, 'newest')]);
  });

  it('時計が進んだ端末の時刻は、サーバーの今の時刻までにする', async () => {
    const env = { SYNC: fakeNamespace() };
    await post(env, { space: SPACE, create: true, changes: [change(1, Date.now() + 1e9)] });
    expect((await post(env, { space: SPACE })).body.changes[0].t).toBeLessThanOrEqual(Date.now());
  });

  it('多いときは分けて返し、全部そろう', async () => {
    const env = { SYNC: fakeNamespace() };
    const total = LIMITS.page + 150;
    for (let i = 0; i < total; i += 100) await post(env, { space: SPACE, create: true, changes: Array.from({ length: Math.min(100, total - i) }, (_, j) => change(i + j, 5)) });
    const seen = new Set();
    let since = 0;
    for (let more = true; more; ) {
      const { body } = await post(env, { space: SPACE, since });
      body.changes.forEach((c) => seen.add(c.k));
      ({ seq: since, more } = body);
    }
    expect(seen.size).toBe(total);
  });

  it('消すと「ない」に戻る', async () => {
    const env = { SYNC: fakeNamespace() };
    await post(env, { space: SPACE, create: true, changes: [change(1, 10)] });
    expect((await post(env, { space: SPACE, action: 'delete' })).status).toBe(200);
    expect((await post(env, { space: SPACE })).body).toEqual({ exists: false });
  });

  it('おかしな内容・ほかのサイト・回数の上限は断る', async () => {
    const env = { SYNC: fakeNamespace() };
    expect((await post(env, { space: 'short' })).status).toBe(400);
    expect((await post(env, { space: SPACE, changes: [{ k: 'x', t: 1, d: 'a' }] })).status).toBe(400);
    expect((await post(env, { space: SPACE, since: -1 })).status).toBe(400);
    expect((await post(env, { space: SPACE }, 'https://evil.example')).status).toBe(403);
    expect((await post({ ...env, SYNC_USER: { limit: async () => ({ success: false }) } }, { space: SPACE })).status).toBe(429);
    expect((await post({}, { space: SPACE })).status).toBe(503);
  });
});
