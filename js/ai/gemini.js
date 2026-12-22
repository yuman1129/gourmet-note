// Gemini API（Google の AI）を使って写真を読み取る。
// 呼び方は2つ: ①開発者が用意した中継サーバー（キーはサーバー側にあり、利用者は何も入れなくてよい）
//            ②利用者が自分で登録した API キー（この端末のブラウザにだけ保存。登録していればこちらを優先）
// 写真は Google に送られる。無料枠で送った内容は、Google のサービス改善に使われることがある。

import { PROXY_URL } from './config.js';

const KEY_STORAGE = 'gourmet-note:gemini-key';
const MODEL_STORAGE = 'gourmet-note:gemini-model';
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

// 無料枠で画像を読める Flash 系のモデル（上から順に試す）。2026年12月に実際のキーで確認
// （gemini-2.5-flash は新しく作ったキーでは使えなくなっていた）
export const MODELS = [
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash（かしこい・混むことがある）' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite（速い・おすすめ）' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite' },
];

export const getKey = () => localStorage.getItem(KEY_STORAGE) ?? '';
export const hasKey = () => getKey().length > 0;
/** 中継サーバーが用意されているか */
export const hasProxy = () => PROXY_URL.length > 0;
/** AI を使えるか（自分のキー、または中継サーバー） */
export const aiAvailable = () => hasKey() || hasProxy();
export const setKey = (key) => (key ? localStorage.setItem(KEY_STORAGE, key.trim()) : localStorage.removeItem(KEY_STORAGE));
export const getModel = () => {
  const saved = localStorage.getItem(MODEL_STORAGE);
  return MODELS.some((m) => m.id === saved) ? saved : MODELS[0].id;
};
export const setModel = (id) => localStorage.setItem(MODEL_STORAGE, id);

export class GeminiError extends Error {
  constructor(message, { status, retryNext = false } = {}) {
    super(message);
    this.status = status;
    this.retryNext = retryNext;
  }
}

/** 写真を長い辺 1280px の JPEG にして、base64 にする（送る量と時間を減らす） */
export async function imageToBase64(file, maxSide = 2048) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

/**
 * 縦に長い写真（長いレシート）を、少し重ねながら上から順に分ける
 * AIは1枚の写真を決まった細かさで見るので、分けると1行の文字が大きく見えて読みやすくなる
 * @returns {{top:number, height:number}[]} 分け方（1枚で足りるときは1つ）
 */
export function tallSlices(width, height, { ratio = 1.6, max = 3, overlap = 0.08 } = {}) {
  const n = Math.min(max, Math.max(1, Math.ceil(height / (width * ratio))));
  if (n === 1) return [{ top: 0, height }];
  const step = height / n;
  const pad = Math.round(step * overlap);
  return Array.from({ length: n }, (_, i) => {
    const top = Math.max(0, Math.round(i * step) - pad);
    const bottom = Math.min(height, Math.round((i + 1) * step) + pad);
    return { top, height: bottom - top };
  });
}

/** 写真を tallSlices の分け方で切り分ける */
export async function splitTall(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const slices = tallSlices(bitmap.width, bitmap.height);
  if (slices.length === 1) {
    bitmap.close?.();
    return [file];
  }
  const out = await Promise.all(
    slices.map(
      (s) =>
        new Promise((resolve) => {
          const c = document.createElement('canvas');
          c.width = bitmap.width;
          c.height = s.height;
          c.getContext('2d').drawImage(bitmap, 0, s.top, bitmap.width, s.height, 0, 0, bitmap.width, s.height);
          c.toBlob((b) => resolve(b), 'image/jpeg', 0.92);
        }),
    ),
  );
  bitmap.close?.();
  return out;
}

/** HTTP のエラーを、わかりやすい日本語にする */
export function explainError(status, body) {
  const reason = JSON.stringify(body ?? '');
  if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(reason)) return new GeminiError('APIキーが正しくありません。マイページでキーを確認してください。', { status });
  if (status === 400) return new GeminiError('AIが写真を読めませんでした。別の写真で試してください。', { status });
  if (status === 401 || status === 403) return new GeminiError('このAPIキーでは使えませんでした。キーの制限（使えるサイト）に「yuman1129.github.io」が入っているか確認してください。', { status });
  if (status === 404) return new GeminiError('このモデルは今は使えません。', { status, retryNext: true });
  if (status === 429 && /PER_USER/.test(reason)) return new GeminiError('短い時間に何度も使ったので、1分ほど待ってから試してください。', { status });
  if (status === 429 && /ALL_USERS/.test(reason)) return new GeminiError('いまAIを使う人が多いので、1分ほど待ってから試してください。マイページで自分のAPIキーを登録すると、待たずに使えます。', { status });
  if (status === 429) return new GeminiError('無料で使える回数の上限に達しました。少し時間をおいてから試してください。', { status, retryNext: true });
  if (status >= 500) return new GeminiError('AIのサーバーが混み合っています。少し時間をおいてから試してください。', { status, retryNext: true });
  return new GeminiError(`AIの読み取りに失敗しました（${status}）`, { status });
}

/** 返ってきた文章から JSON を取り出す（```json で囲まれていても読む） */
export function parseJsonText(text) {
  const t = String(text ?? '').trim();
  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : t;
  const start = raw.search(/[[{]/);
  return JSON.parse(start > 0 ? raw.slice(start) : raw);
}

/**
 * Gemini に写真と指示を送り、JSON で答えをもらう
 * @param {{prompt:string, image?:File|Blob, images?:(File|Blob)[], schema?:object}} req images は複数の写真（長いレシートを分けたものなど） schema は Gemini の responseSchema 形式
 */
export async function askGemini({ prompt, image, images = [], schema }) {
  const key = getKey();
  if (!key && !hasProxy()) throw new GeminiError('マイページでGeminiのAPIキーを登録すると使えます。', { status: 0 });
  // 自分のキーがあれば Google に直接、なければ中継サーバーへ
  const urlFor = (model) => (key ? `${ENDPOINT}/${model}:generateContent` : `${PROXY_URL.replace(/\/$/, '')}/v1/models/${model}:generateContent`);
  const headers = key ? { 'Content-Type': 'application/json', 'x-goog-api-key': key } : { 'Content-Type': 'application/json' };
  const parts = [];
  for (const img of [image, ...images].filter(Boolean)) parts.push({ inline_data: { mime_type: 'image/jpeg', data: await imageToBase64(img) } });
  parts.push({ text: prompt });
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: { responseMimeType: 'application/json', ...(schema ? { responseSchema: schema } : {}), temperature: 0.2 },
  };

  // 選んだモデル → ほかの無料モデル の順に試す（回数の上限や提供終了のときだけ次へ）
  const order = [getModel(), ...MODELS.map((m) => m.id).filter((id) => id !== getModel())];
  let lastError;
  for (const model of order) {
    let res;
    try {
      res = await fetch(urlFor(model), { method: 'POST', headers, body: JSON.stringify(body) });
    } catch {
      throw new GeminiError('インターネットにつながっていないため、AIを使えません。', { status: 0 });
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      lastError = explainError(res.status, data);
      if (lastError.retryNext) continue;
      throw lastError;
    }
    const text = (data?.candidates?.[0]?.content?.parts ?? []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
    if (!text) throw new GeminiError('AIから答えが返ってきませんでした。別の写真で試してください。');
    try {
      return { result: parseJsonText(text), model };
    } catch {
      throw new GeminiError('AIの答えを読み取れませんでした。もう一度試してください。');
    }
  }
  throw lastError;
}

/** キーが使えるか確かめる（写真なし・短い質問） */
export async function testKey() {
  const { result, model } = await askGemini({
    prompt: '「ok」という値を持つ JSON {"status":"ok"} だけを返してください。',
    schema: { type: 'OBJECT', properties: { status: { type: 'STRING' } }, required: ['status'] },
  });
  return { ok: result?.status === 'ok', model };
}
