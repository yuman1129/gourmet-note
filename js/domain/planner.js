// 明日の献立（朝・昼・夕）を、料理ジャンル（和食・洋食など）の定番料理から組み立てる。
// 食事ごとに「主食＋主菜＋副菜＋汁物」などの型を決め、型に合う組み合わせをすべて試して、
// 足りない栄養素を一番よく埋めて、食塩とエネルギーをとりすぎない組み合わせを選ぶ。
import { BOOST_KEYS, NUTRIENT_KEYS } from './nutrients.js';

export const GENRES = ['和食', '洋食', '中華', 'イタリアン', 'フレンチ'];

/** 食事ごとの型（どれか1つを使う）と、1日の目標のうちその食事でとりたい割合 */
export const MEAL_PATTERNS = [
  { meal: 'breakfast', label: '朝食', share: 0.25, patterns: [['staple', 'main', 'side'], ['staple', 'main', 'soup'], ['onedish', 'soup'], ['onedish', 'side']] },
  { meal: 'lunch', label: '昼食', share: 0.35, patterns: [['onedish', 'side'], ['onedish', 'soup'], ['staple', 'main', 'side']] },
  { meal: 'dinner', label: '夕食', share: 0.4, patterns: [['staple', 'main', 'side', 'soup'], ['onedish', 'side', 'soup'], ['staple', 'main', 'side']] },
];

// 大盛りにできる主食（ごはん）
const LARGE_OK = new Set(['genre:rice', 'genre:brown-rice', 'rice']);

const idx = Object.fromEntries(NUTRIENT_KEYS.map((k, i) => [k, i]));

/** 組み合わせ（料理のリスト）の点数。大きいほどよい */
export function scoreCombo(vector, goal, focus) {
  // 足りない栄養素をどれだけ埋められるか（不足していた割合で重みづけ、目標を超えた分は数えない）
  let fill = 0;
  for (const { key, weight } of focus) {
    fill += weight * Math.min(vector[idx[key]] / goal[key], 1);
  }
  // エネルギーは食事の目標に近いほどよい
  const energyGap = Math.abs(vector[idx.energy] - goal.energy) / goal.energy;
  // 食塩は食事の目安を超えた分だけ大きく減点
  const saltOver = Math.max(0, vector[idx.salt] - goal.salt) / goal.salt;
  return fill - energyGap * 1.5 - saltOver * 3;
}

function* combinations(patterns, byRole) {
  for (const pattern of patterns) {
    const pick = (i, chosen) => {
      if (i === pattern.length) return [chosen];
      return (byRole[pattern[i]] ?? []).flatMap((d) => pick(i + 1, [...chosen, d]));
    };
    yield* pick(0, []);
  }
}

const sumVec = (items) => NUTRIENT_KEYS.map((_, i) => items.reduce((s, d) => s + (d.vector[i] ?? 0), 0));

/**
 * @param {object} targets 1日の目標
 * @param {{id:string, name:string, role:string, genres:string[], meals:string[], vector:number[]}[]} dishes ジャンル別の料理
 * @param {{genre?: string, emphasis?: string[], exclude?: Set<string>}} options genre: 'おまかせ' または GENRES のどれか
 */
export function planDay(targets, dishes, { genre = 'おまかせ', emphasis = [], exclude = new Set() } = {}) {
  const meals = [];
  const usedMains = new Set(); // 主菜・一品料理は1日に1回まで
  const usedSides = new Set(); // 副菜・汁物も、なるべく同じものを続けない
  const genres = genre === 'おまかせ' || !GENRES.includes(genre) ? GENRES : [genre];

  for (const plan of MEAL_PATTERNS) {
    const goal = Object.fromEntries(Object.entries(targets).map(([k, v]) => [k, v * plan.share]));
    const focus = BOOST_KEYS.map((key) => ({ key, weight: emphasis.includes(key) ? 1.5 : 1 }));
    // level 2: 除外・使用済みを使わない / 1: 副菜・汁物の重なりは許す / 0: 何でも使う
    const search = (level) => {
      let best = null;
      // ジャンルごとに組み合わせを作る（1食の中で和食と洋食が混ざらないように）
      for (const g of genres) {
        const byRole = {};
        for (const d of dishes) {
          if (!d.genres.includes(g) || !d.meals.includes(plan.meal)) continue;
          // 主食以外は、除外したもの（別の案を見るとき）と、その日すでに使った主菜は使わない
          if (level >= 1 && d.role !== 'staple' && (exclude.has(d.id) || usedMains.has(d.id))) continue;
          if (level >= 2 && usedSides.has(d.id)) continue;
          (byRole[d.role] ??= []).push(d);
          // 主食は「大盛り」も候補にして、エネルギーが足りないときに選べるようにする
          if (LARGE_OK.has(d.id)) byRole.staple.push({ ...d, name: `${d.name}（大盛り）`, servings: 1.5, vector: d.vector.map((v) => v * 1.5) });
        }
        for (const combo of combinations(plan.patterns, byRole)) {
          const vector = sumVec(combo);
          const score = scoreCombo(vector, goal, focus);
          if (!best || score > best.score) best = { combo, vector, score, genre: g };
        }
      }
      return best;
    };
    // 候補が足りないときは、除外や使用済みを気にせずに選び直す
    const best = search(2) ?? search(1) ?? search(0);
    if (!best) {
      meals.push({ meal: plan.meal, label: plan.label, genre: null, items: [] });
      continue;
    }
    for (const d of best.combo) {
      if (d.role === 'main' || d.role === 'onedish') usedMains.add(d.id);
      if (d.role === 'side' || d.role === 'soup') usedSides.add(d.id);
    }
    meals.push({ meal: plan.meal, label: plan.label, genre: best.genre, items: best.combo });
  }
  const totals = Object.fromEntries(NUTRIENT_KEYS.map((k, i) => [k, meals.flatMap((m) => m.items).reduce((s, d) => s + d.vector[i], 0)]));
  return { meals, totals };
}
