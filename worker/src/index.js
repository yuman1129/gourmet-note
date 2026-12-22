// グルメノートのサーバー（Cloudflare Workers）
// 1. AI 中継: /v1/models/…  2. 端末どうしの同期: /v1/sync（保存のしかたは sync.js）
//
// AI 中継について
// アプリ → このサーバー → Gemini API の順に中継する。API キーはサーバーの秘密の設定（GEMINI_API_KEY）にだけある。
// ・グルメノートのサイトからの呼び出しだけを受け付ける
// ・使えるモデルと、送れるデータの大きさを決めておく
// ・1人あたり・全体の回数に上限をつけて、無料枠を使い切られないようにする

import { LIMITS, SyncSpace, parseSyncBody } from './sync.js';

export { SyncSpace };

export const ALLOWED_ORIGINS = ['https://yuman1129.github.io', 'http://localhost:8080'];
export const ALLOWED_MODELS = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const MAX_BYTES = 4 * 1024 * 1024;
const UPSTREAM = 'https://generativelanguage.googleapis.com/v1beta/models';

const cors = (origin) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
});

const json = (status, body, origin) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...(origin ? cors(origin) : {}) } });
const fail = (status, message, origin) => json(status, { error: { code: status, message } }, origin);

/** 同期: コードごとの保存場所（Durable Object）に渡す */
async function handleSync(request, env, origin) {
  if (!env.SYNC) return fail(503, 'SYNC_NOT_READY', origin);
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (env.SYNC_USER && !(await env.SYNC_USER.limit({ key: ip })).success) return fail(429, 'SYNC_USER', origin);
  if (Number(request.headers.get('Content-Length') ?? 0) > LIMITS.body) return fail(413, 'TOO_LARGE', origin);
  const text = await request.text();
  if (text.length > LIMITS.body) return fail(413, 'TOO_LARGE', origin);
  const body = parseSyncBody(text);
  if (!body) return fail(400, 'BAD_REQUEST', origin);
  if (body.create && env.SYNC_NEW && !(await env.SYNC_NEW.limit({ key: ip })).success) return fail(429, 'SYNC_NEW', origin);
  try {
    const { space, ...rest } = body;
    const res = await env.SYNC.get(env.SYNC.idFromName(space)).fetch('https://sync/', { method: 'POST', body: JSON.stringify(rest) });
    return json(res.status, await res.json(), origin);
  } catch (e) {
    // 無料枠を使い切ったときなど。記録は端末に残っているので、アプリがあとで送り直す
    console.error('sync', e);
    return fail(503, 'SYNC_UNAVAILABLE', origin);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') ?? '';
    const allowed = ALLOWED_ORIGINS.includes(origin);

    if (request.method === 'GET' && url.pathname === '/') return json(200, { ok: true, models: ALLOWED_MODELS });
    if (!allowed) return fail(403, 'このサーバーはグルメノートのサイトからだけ使えます', null);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method !== 'POST') return fail(405, 'POST だけ使えます', origin);

    if (url.pathname === '/v1/sync') return handleSync(request, env, origin);

    const m = url.pathname.match(/^\/v1\/models\/([\w.-]+):generateContent$/);
    if (!m || !ALLOWED_MODELS.includes(m[1])) return fail(404, 'このモデルは使えません', origin);
    if (!env.GEMINI_API_KEY) return fail(500, 'サーバーに API キーが設定されていません', origin);

    const size = Number(request.headers.get('Content-Length') ?? 0);
    if (size > MAX_BYTES) return fail(413, '写真が大きすぎます', origin);

    // 回数の上限（設定がないときは制限しない）
    const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    if (env.PER_USER && !(await env.PER_USER.limit({ key: ip })).success) return fail(429, 'PER_USER', origin);
    if (env.ALL_USERS && !(await env.ALL_USERS.limit({ key: 'all' })).success) return fail(429, 'ALL_USERS', origin);

    const body = await request.text();
    if (body.length > MAX_BYTES) return fail(413, '写真が大きすぎます', origin);

    const res = await fetch(`${UPSTREAM}/${m[1]}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body,
    });
    // Gemini の答えをそのまま返す（キーが入ったエラー文は返さない）
    const text = await res.text();
    if (!res.ok) {
      let message = `Gemini error ${res.status}`;
      try {
        message = JSON.parse(text)?.error?.status ?? message;
      } catch {}
      return fail(res.status, message, origin);
    }
    return new Response(text, { status: 200, headers: { 'Content-Type': 'application/json', ...cors(origin) } });
  },
};
