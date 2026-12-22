// 「ラーメン、ライス、からあげ2個」のような文章を、食べたもの1つずつに分ける。
import { normalize } from './search.js';

const KANJI_NUM = { 半: 0.5, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const UNIT = '杯|個|本|枚|皿|人前|切れ|切|パック|缶|袋|玉|膳|つ|品|丁|粒|カップ';

/** 区切り文字（、, ／ 改行 ＋ など）で分ける */
export function splitItems(text) {
  return String(text ?? '')
    .split(/[、,，\n/／＋+&＆]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * 1品分の文字列から、量の指定を取り出す。
 * 「からあげ2個」→ { query:'からあげ', multiplier:2 } / 「ごはん大盛り」→ ×1.5 / 「納豆 45g」→ grams:45
 * 「コーラ 500ml」→ grams:500, ml:500
 * @returns {{query:string, multiplier:number, grams:number|null, ml:number|null, raw:string}}
 */
export function parseItem(raw) {
  let s = raw.normalize('NFKC').trim();
  let multiplier = 1;
  let grams = null;
  let ml = null;

  // 飲み物の量: 「500ml」「350cc」「1.5L」（1mL ≒ 1g として扱う）
  const v = s.match(/\s*(\d+(?:\.\d+)?)\s*(ml|cc|ミリリットル|ミリ|l|リットル)$/i);
  if (v) {
    ml = Math.round(Number(v[1]) * (/^(l|リットル)$/i.test(v[2]) ? 1000 : 1));
    grams = ml;
    s = s.slice(0, v.index);
  }
  const g = !v && s.match(/\s*(\d+(?:\.\d+)?)\s*(?:g|グラム)$/i);
  if (g) {
    grams = Number(g[1]);
    s = s.slice(0, g.index);
  }
  let count = null;
  let unit = null;
  const num = s.match(new RegExp(`\\s*(\\d+(?:\\.\\d+)?|[半一二三四五六七八九十])\\s*(${UNIT})?$`));
  if (!grams && num && num.index > 0) {
    count = KANJI_NUM[num[1]] ?? Number(num[1]);
    unit = num[2] ?? null;
    multiplier = count;
    s = s.slice(0, num.index);
  }
  const size = [
    [/(?:大盛り?|おおもり)$/, 1.5],
    [/(?:特盛り?)$/, 2],
    [/(?:少なめ|小盛り?|ハーフ)$/, 0.7],
    [/(?:半分)$/, 0.5],
  ];
  for (const [re, m] of size) {
    if (re.test(s)) {
      multiplier *= m;
      s = s.replace(re, '');
      break;
    }
  }
  const query = s.replace(/[のを]$/, '').trim();
  return { query: query || raw.trim(), multiplier, grams, ml, count, unit, raw };
}

/**
 * 「からあげ2個」を、1人前の目安「3個」に対する倍率にする（2÷3）。
 * 単位が合わないときは、数をそのまま倍率として使う。
 */
export function portionMultiplier(parsed, portionLabel) {
  if (parsed.count === null || !parsed.unit || !portionLabel) return parsed.multiplier;
  const m = String(portionLabel).normalize('NFKC').match(/(\d+(?:\.\d+)?)\s*(個|本|枚|切れ|粒|杯)/);
  if (!m || (m[2] !== parsed.unit && !(m[2] === '切れ' && parsed.unit === '切'))) return parsed.multiplier;
  return (parsed.multiplier / parsed.count) * (parsed.count / Number(m[1]));
}

/** 文章全体を分けて量を取り出す。検索語が空のものは除く */
export function parseMealText(text) {
  return splitItems(text)
    .map(parseItem)
    .filter((p) => normalize(p.query).length > 0);
}
