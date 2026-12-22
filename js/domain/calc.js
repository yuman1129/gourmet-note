// 栄養計算。すべて副作用のない関数にして、テストしやすくしている。
import { NUTRIENT_KEYS } from './nutrients.js';

export const zeroVector = () => NUTRIENT_KEYS.map(() => 0);

/** 100gあたりの値の配列を、指定グラム分に換算する（未測定の null は 0 として扱う） */
export function scale(per100g, grams) {
  return per100g.map((v) => ((v ?? 0) * grams) / 100);
}

export function addVectors(a, b) {
  return a.map((v, i) => v + b[i]);
}

export function sumVectors(vectors) {
  return vectors.reduce(addVectors, zeroVector());
}

export function toRecord(vector) {
  return Object.fromEntries(NUTRIENT_KEYS.map((k, i) => [k, vector[i]]));
}

/**
 * 料理（マイ料理・母のレシピ・外食メニュー）1人前の栄養を計算する。
 * 材料と調味料をすべて足して、何人分かで割る。成分表示から登録したものは表示の値を使う。
 */
export function dishPerServing(dish, foodsById) {
  // 栄養成分表示から登録した料理は、表示の値（1食分）をそのまま使う
  if (dish.nutrition) return NUTRIENT_KEYS.map((k) => Number(dish.nutrition[k]) || 0);
  const parts = [...(dish.ingredients ?? []), ...(dish.seasonings ?? [])];
  const total = sumVectors(
    parts.map((p) => {
      // 自分で追加した材料（成分表にないもの）は、材料に持たせた100gあたりの値を使う
      if (Array.isArray(p.per100)) return scale(p.per100, p.grams);
      const food = foodsById.get(p.foodId);
      if (!food) throw new Error(`食品番号 ${p.foodId} が見つかりません`);
      return scale(food.v, p.grams);
    }),
  );
  const servings = dish.servings > 0 ? dish.servings : 1;
  return total.map((v) => v / servings);
}

/** 記録1件の栄養を計算する。食品はグラム、料理は人前で記録する */
export function entryVector(entry, foodsById, dishesById) {
  if (entry.ref.type === 'food') {
    const food = foodsById.get(entry.ref.id);
    return food ? scale(food.v, entry.grams) : zeroVector();
  }
  const dish = dishesById.get(entry.ref.id);
  if (!dish) return zeroVector();
  return dishPerServing(dish, foodsById).map((v) => v * (entry.servings ?? 1));
}

export function dailyTotals(entries, foodsById, dishesById) {
  return toRecord(sumVectors(entries.map((e) => entryVector(e, foodsById, dishesById))));
}

/** 目標に対する達成率（%）。目標が無いものは null */
export function achievement(totals, targets) {
  return Object.fromEntries(
    Object.entries(targets).map(([k, target]) => [k, target ? (totals[k] / target) * 100 : null]),
  );
}

/** PFC（たんぱく質・脂質・炭水化物）のエネルギー比率（%）。合計0なら全部0 */
export function pfcRatio(totals) {
  const p = totals.protein * 4;
  const f = totals.fat * 9;
  const c = totals.carbs * 4;
  const sum = p + f + c;
  if (sum === 0) return { protein: 0, fat: 0, carbs: 0 };
  return { protein: (p / sum) * 100, fat: (f / sum) * 100, carbs: (c / sum) * 100 };
}

/** 日付（ローカル時刻）を YYYY-MM-DD にする */
export function toDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateKey, days) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return toDateKey(new Date(y, m - 1, d + days));
}

/**
 * 飲み物からとった水分（mL）。水の記録と、飲み物の食品（1g ≒ 1mL とみなす）を合計する
 * @param {Array} entries その日の記録
 * @param {(foodId: string) => boolean} isDrink 飲み物かどうか
 * @param {Map} dishesById 料理（エナジードリンクなど volumeMl を持つもの）
 */
export function fluidIntake(entries, isDrink, dishesById = new Map()) {
  let ml = 0;
  for (const e of entries) {
    if (e.ref.type === 'water') ml += e.ml ?? 0;
    else if (e.ref.type === 'food' && isDrink(e.ref.id)) ml += e.grams ?? 0;
    else if (e.ref.type === 'dish') ml += (dishesById.get(e.ref.id)?.volumeMl ?? 0) * (e.servings ?? 1);
  }
  return Math.round(ml);
}

/** 5つの値（エネルギー・たんぱく質・脂質・炭水化物・食塩）から、100gあたりの値の配列を作る（ほかの栄養素は不明＝null） */
export function per100FromBasic({ energy, protein, fat, carbs, salt }) {
  const known = { energy, protein, fat, carbs, salt };
  return NUTRIENT_KEYS.map((k) => (k in known ? Math.max(0, Number(known[k]) || 0) : null));
}
