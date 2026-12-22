import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../worker/src/index.js';

const ORIGIN = 'https://yuman1129.github.io';
const req = (path, { method = 'POST', origin = ORIGIN, body = '{"contents":[]}' } = {}) =>
  new Request(`https://gourmet-note-ai.example.workers.dev${path}`, { method, headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' }, body: method === 'POST' ? body : undefined });
const env = (over = {}) => ({ GEMINI_API_KEY: 'SECRET', PER_USER: { limit: async () => ({ success: true }) }, ALL_USERS: { limit: async () => ({ success: true }) }, ...over });

afterEach(() => vi.unstubAllGlobals());

describe('AI 中継サーバー', () => {
  it('グルメノート以外のサイトからは断る', async () => {
    const res = await worker.fetch(req('/v1/models/gemini-3.5-flash-lite:generateContent', { origin: 'https://evil.example' }), env());
    expect(res.status).toBe(403);
  });
  it('事前確認（OPTIONS）に CORS で答える', async () => {
    const res = await worker.fetch(req('/v1/models/gemini-3.5-flash-lite:generateContent', { method: 'OPTIONS' }), env());
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
  });
  it('決めたモデル以外は使えない', async () => {
    const res = await worker.fetch(req('/v1/models/gemini-9-ultra:generateContent'), env());
    expect(res.status).toBe(404);
  });
  it('キーはサーバー側で付けて Gemini に送り、答えを返す', async () => {
    const fetchMock = vi.fn(async () => new Response('{"candidates":[]}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await worker.fetch(req('/v1/models/gemini-3.5-flash-lite:generateContent'), env());
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('{"candidates":[]}');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
    expect(init.headers['x-goog-api-key']).toBe('SECRET');
  });
  it('回数の上限を超えたら 429', async () => {
    const res = await worker.fetch(req('/v1/models/gemini-3.5-flash-lite:generateContent'), env({ PER_USER: { limit: async () => ({ success: false }) } }));
    expect(res.status).toBe(429);
    expect((await res.json()).error.message).toBe('PER_USER');
  });
  it('Gemini のエラー文はそのまま返さない', async () => {
    vi.stubGlobal('fetch', async () => new Response('{"error":{"status":"UNAVAILABLE","message":"key AIza... details"}}', { status: 503 }));
    const res = await worker.fetch(req('/v1/models/gemini-3.5-flash:generateContent'), env());
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain('AIza');
  });
});
