// 端末どうしの同期。記録は今までどおり端末の中に保存し、変わった分だけを暗号化してサーバー（worker/）とやり取りする。
// 電波がないときも記録でき、つながったときにまとめて送る。
import { PROXY_URL } from '../ai/config.js';
import { syncStore } from '../db/store.js';
import { deriveKeys, newCode, parseCode, seal, unseal } from './code.js';

const PUSH_DELAY = 1000; // 記録してから送るまで
const POLL_INTERVAL = 30000; // 開いている間に、ほかの端末の変更を見に行く間隔
const BATCH = 100;
const BATCH_BYTES = 700 * 1024;

let config = null;
let app = null;
let timer = null;
let running = null;
let again = false;

/** 画面に出す状態。変わったら window に gn-sync を送る */
export const syncState = { on: false, code: null, lastAt: null, error: null };
function setState(patch) {
  Object.assign(syncState, patch);
  window.dispatchEvent(new Event('gn-sync'));
}
function useConfig(next) {
  config = next ?? null;
  setState({ on: !!config, code: config?.code ?? null, lastAt: config?.lastAt ?? null, error: null });
  rememberForHomeApp();
}

export const shareUrl = (code) => `${location.origin}${location.pathname}#/link?k=${code}`;

const MESSAGES = {
  offline: 'サーバーにつながりませんでした。記録はこの端末に残っています。つながったら自動で送ります。',
  busy: 'サーバーが混み合っています。記録はこの端末に残っています。あとで自動で送ります。',
  full: '保存できる量の上限になりました。新しい記録はこの端末にだけ残っています。',
  gone: 'サーバーの記録が消されたので、同期を止めました。この端末の記録は残っています。',
  notFound: 'このコードの記録は見つかりませんでした。文字がまちがっていないか確認してください。',
  badCode: 'コードは16文字です。もう一度確認してください。',
};
export class SyncError extends Error {
  constructor(kind) {
    super(MESSAGES[kind]);
    this.kind = kind;
  }
}

async function call(body, { keepalive = false } = {}) {
  let res;
  try {
    const text = JSON.stringify(body);
    // keepalive で送れるのは 64KB まで
    res = await fetch(`${PROXY_URL}/v1/sync`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: text, keepalive: keepalive && text.length < 60000, signal: AbortSignal.timeout?.(20000) });
  } catch {
    throw new SyncError('offline');
  }
  if (res.status === 507) throw new SyncError('full');
  if (!res.ok) throw new SyncError('busy');
  try {
    return await res.json();
  } catch {
    throw new SyncError('busy');
  }
}

const openAll = async (keys, changes) => (await Promise.all(changes.map((c) => unseal(keys, c)))).filter(Boolean);

/** 送る・受け取るを1回ずつ、なくなるまでくり返す */
async function exchange(options) {
  let changed = 0;
  for (;;) {
    const current = await syncStore.getConfig(); // ほかのタブが進めていることもあるので、毎回読む
    if (!current) {
      if (config) useConfig(null);
      return changed;
    }
    config = current;
    const pending = await syncStore.pending(BATCH);
    const sent = [];
    const changes = [];
    let size = 0;
    for (const p of pending) {
      const c = await seal(current.keys, p);
      if (changes.length && size + c.d.length > BATCH_BYTES) break;
      size += c.d.length;
      sent.push({ k: p.k, t: p.t });
      changes.push(c);
    }
    const res = await call({ space: current.space, since: current.since, changes, create: current.isNew === true }, options);
    if (!res.exists) {
      await syncStore.stop();
      useConfig(null);
      throw new SyncError('gone');
    }
    const lastAt = Date.now();
    changed += await syncStore.apply(current.space, sent, await openAll(current.keys, res.changes), { since: res.seq, offset: res.now - lastAt, lastAt, isNew: false });
    setState({ lastAt, error: null });
    if (!res.more && sent.length === pending.length && pending.length < BATCH) {
      // 送っている間に変わったものがなければ終わり
      if (!(await syncStore.pending(1)).length) return changed;
    }
  }
}

/** 今すぐ同期する。動いている間に呼ばれたら、終わってからもう1回だけ行う */
export function syncNow(options) {
  if (!config) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        const work = () => exchange(options);
        const changed = await (navigator.locks ? navigator.locks.request('gourmet-note-sync', work) : work());
        if (changed) await app?.refresh();
      } while (again && config);
    } catch (e) {
      console.warn('同期できませんでした', e);
      setState({ error: e instanceof SyncError ? e.message : MESSAGES.busy });
    } finally {
      running = null;
    }
  })();
  return running;
}

/** 新しく同期をはじめる */
export async function startSync() {
  const code = newCode();
  const next = { code, ...(await split(code)), since: 0, offset: 0, isNew: true };
  await syncStore.start(next);
  useConfig(next);
  await syncNow();
}

async function split(code) {
  const { space, ...keys } = await deriveKeys(code);
  return { space, keys };
}

/** コードの記録がだれのものかを、つなぐ前に確かめる */
export async function peek(input) {
  const code = parseCode(input);
  if (!code) throw new SyncError('badCode');
  const { space, keys } = await split(code);
  let since = 0;
  let name = '';
  const live = new Map();
  for (;;) {
    const res = await call({ space, since });
    if (!res.exists) throw new SyncError('notFound');
    for (const r of await openAll(keys, res.changes)) {
      if (r.kind === 'profile') name = r.v?.name ?? '';
      if (r.kind === 'logs') r.v ? live.set(r.id, r.v.date) : live.delete(r.id);
    }
    if (!res.more) break;
    since = res.seq;
  }
  return { code, space, keys, name, days: new Set(live.values()).size };
}

/** 確かめた記録に、この端末をつなぐ。この端末の記録も合わせる */
export async function join({ code, space, keys }) {
  const next = { code, space, keys, since: 0, offset: 0 };
  await syncStore.start(next);
  useConfig(next);
  await syncNow();
}

/** この端末だけ同期をやめる（記録は残る） */
export async function stopSync() {
  await syncStore.stop();
  useConfig(null);
}

/** サーバーの記録を消して、すべての端末の同期を止める（それぞれの端末の記録は残る） */
export async function deleteRemote() {
  await call({ space: config.space, action: 'delete' });
  await stopSync();
}

// ---- iPhone: Safari からホーム画面のアプリへの引きつぎ ----
// iPhone では、Safari とホーム画面のアプリで保存場所が別。ホーム画面に追加したときに
// コピーされるのは Cookie だけ（iOS 17.2 以降）なので、Safari にいる間だけコードを Cookie に入れておく。
const COOKIE = 'gn-link';
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const setCookie = (value, maxAge) => (document.cookie = `${COOKIE}=${value}; Max-Age=${maxAge}; Path=${location.pathname.replace(/[^/]*$/, '')}; SameSite=Strict${location.protocol === 'https:' ? '; Secure' : ''}`);
const readCookie = () => document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`))?.[1];

function rememberForHomeApp() {
  if (config && isIos() && !isStandalone()) setCookie(config.code, 7 * 86400);
  else if (readCookie()) setCookie('', 0);
}

/** 起動したときに1回呼ぶ */
export async function initSync(theApp) {
  app = theApp;
  const handover = isIos() && isStandalone() ? readCookie() : null;
  const saved = await syncStore.getConfig();
  if (!saved && handover && !app.profile) {
    // 追加したばかりのアプリ。Safari で使っていた記録につなぐ（失敗しても Cookie は残し、次に開いたときに試す）
    try {
      await join(await peek(handover));
    } catch (e) {
      console.warn('引きつげませんでした', e);
    }
  } else {
    useConfig(saved);
  }

  syncStore.onChange(() => {
    if (!config) return;
    clearTimeout(timer);
    timer = setTimeout(syncNow, PUSH_DELAY);
  });
  document.addEventListener('visibilitychange', () => {
    clearTimeout(timer);
    // 閉じる直前に、まだ送っていない分を送る。開いたときは、ほかの端末の変更を受け取る
    syncNow({ keepalive: document.visibilityState === 'hidden' });
  });
  window.addEventListener('online', () => syncNow());
  setInterval(() => document.visibilityState === 'visible' && syncNow(), POLL_INTERVAL);
  syncNow();
}
