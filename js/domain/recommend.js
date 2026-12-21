// 不足している栄養素を補う食品・料理を提案するロジック。
// AIは使わず、点数の計算式だけで決めるので、提案の理由を数字で説明できる。
import { BOOST_KEYS, NUTRIENT_KEYS } from './nutrients.js';

const idx = Object.fromEntries(NUTRIENT_KEYS.map((k, i) => [k, i]));

/** 何%以上足りないときに「不足」とみなすか */
export const SHORTFALL_THRESHOLD = 0.2;

/** 時刻から「次の食事」の呼び方を決める */
export function nextMealLabel(hour) {
  if (hour < 10) return '朝食';
  if (hour < 15) return '昼食';
  if (hour < 20) return '夕食';
  return '明日の朝食';
}

/**
 * 不足している栄養素を、不足率の大きい順に返す。
 * @returns {{key:string, deficit:number, ratio:number}[]}
 */
export function findShortfalls(totals, targets, keys = BOOST_KEYS, threshold = SHORTFALL_THRESHOLD) {
  return keys
    .filter((k) => targets[k] > 0)
    .map((k) => {
      const deficit = Math.max(0, targets[k] - (totals[k] ?? 0));
      return { key: k, deficit, ratio: deficit / targets[k] };
    })
    .filter((s) => s.ratio > 0 && s.ratio >= threshold)
    .sort((a, b) => b.ratio - a.ratio);
}

/**
 * 候補1件の点数を計算する。
 * 加点: 不足分をどれだけ埋められるか（不足率で重み付け。埋めすぎた分は数えない）
 * 減点: 残りの食塩・エネルギーの枠を超える分
 */
export function scoreCandidate(candidate, focus, totals, targets) {
  const v = candidate.vector;
  let gain = 0;
  let best = null;
  for (const s of focus) {
    const filled = Math.min(v[idx[s.key]] ?? 0, s.deficit);
    gain += (s.ratio * filled) / targets[s.key];
    const coverage = s.deficit > 0 ? filled / s.deficit : 0;
    if (!best || coverage > best.coverage) best = { key: s.key, coverage };
  }

  let penalty = 0;
  if (targets.salt) {
    const saltLeft = Math.max(0, targets.salt - totals.salt);
    const salt = v[idx.salt];
    penalty += (0.3 * salt) / targets.salt; // 食塩は少ないほど良い
    if (salt > saltLeft) penalty += (salt - saltLeft) / targets.salt;
  }
  if (targets.energy) {
    const energyLeft = Math.max(0, targets.energy - totals.energy);
    const over = Math.max(0, v[idx.energy] - energyLeft);
    penalty += over / targets.energy;
  }
  return { score: gain - penalty, gain, penalty, best };
}

/**
 * おすすめを返す。不足している栄養素ごとに選び、同じ食品群からは1つまでにして偏らないようにする。
 * @param {object} totals 今日の合計
 * @param {object} targets 1日の目標
 * @param {{id:string, name:string, group:string, portion:string, vector:number[]}[]} candidates 1人前あたりの栄養つき候補
 */
export function recommend(totals, targets, candidates, { count = 3, keys = BOOST_KEYS } = {}) {
  const focus = findShortfalls(totals, targets, keys).slice(0, 3);
  if (focus.length === 0) return { focus, items: [] };

  const scored = candidates
    .map((c) => ({ ...c, ...scoreCandidate(c, focus, totals, targets) }))
    .filter((c) => c.score > 0 && c.best)
    .sort((a, b) => b.score - a.score);

  // 1周目: 不足している栄養素ごとに1つずつ選ぶ / 2周目: 残りを点数順に埋める
  const items = [];
  const usedGroups = new Set();
  const coveredKeys = new Set();
  const take = (c) => {
    usedGroups.add(c.group);
    coveredKeys.add(c.best.key);
    items.push({
      id: c.id,
      name: c.name,
      portion: c.portion,
      source: c.source,
      score: c.score,
      reason: { key: c.best.key, coverage: Math.min(1, c.best.coverage) },
    });
  };
  for (const pass of [1, 2]) {
    for (const c of scored) {
      if (items.length === count) break;
      if (usedGroups.has(c.group)) continue;
      if (pass === 1 && coveredKeys.has(c.best.key)) continue;
      take(c);
    }
  }
  return { focus, items };
}
