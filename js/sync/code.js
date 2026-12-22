// 同期コード（16文字）と、そこから作る鍵。DOM にも保存先にも依存しない。
// コードそのものはサーバーに送らない。コードから「保存場所の番号」と「暗号の鍵」を別々に作り、番号だけを送る。

// 見まちがえやすい I・L・O・U は使わない（Crockford Base32）
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LENGTH = 16; // 5ビット × 16 = 80ビット

const enc = new TextEncoder();
const dec = new TextDecoder();

export function newCode() {
  return [...crypto.getRandomValues(new Uint8Array(LENGTH))].map((b) => ALPHABET[b % 32]).join('');
}

/** 4文字ずつ区切って見やすくする */
export const formatCode = (code) => code.match(/.{1,4}/g).join('-');

/** 入力された文字（リンクごと貼り付けたものでもよい）からコードを取り出す。違うときは null */
export function parseCode(input) {
  const text = String(input ?? '').normalize('NFKC');
  const fromLink = text.match(/[?&]k=([\w-]+)/)?.[1];
  const code = (fromLink ?? text)
    .toUpperCase()
    .replace(/[\s\-‐-―−ー]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  return code.length === LENGTH && [...code].every((c) => ALPHABET.includes(c)) ? code : null;
}

export function toBase64Url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const fromBase64Url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** コードから、保存場所の番号・暗号の鍵・記録の番号を隠すための鍵を作る */
export async function deriveKeys(code) {
  const secret = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('gourmet-note-sync-v1'), iterations: 200000 }, secret, 256);
  const base = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveBits', 'deriveKey']);
  const info = (name) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: enc.encode(name) });
  const [space, aes, mac] = await Promise.all([
    crypto.subtle.deriveBits(info('space'), base, 128),
    crypto.subtle.deriveKey(info('encrypt'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    crypto.subtle.deriveKey(info('record-id'), base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
  ]);
  return { space: toBase64Url(new Uint8Array(space)), aes, mac };
}

/** 記録1件を暗号化する。k（記録の番号）からも、種類や日付がわからないようにする */
export async function seal(keys, { kind, id, t, v }) {
  const mac = await crypto.subtle.sign('HMAC', keys.mac, enc.encode(`${kind}:${id}`));
  const k = toBase64Url(new Uint8Array(mac).slice(0, 16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(k) }, keys.aes, enc.encode(JSON.stringify({ kind, id, v }))));
  const out = new Uint8Array(iv.length + body.length);
  out.set(iv);
  out.set(body, iv.length);
  return { k, t, d: toBase64Url(out) };
}

/** 暗号を解く。壊れているときや鍵が違うときは null */
export async function unseal(keys, { k, t, d }) {
  try {
    const bytes = fromBase64Url(d);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: enc.encode(k) }, keys.aes, bytes.slice(12));
    return { ...JSON.parse(dec.decode(plain)), t };
  } catch {
    return null;
  }
}
