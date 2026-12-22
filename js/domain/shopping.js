// 買い物の記録から、食材の単価（1gあたりの円）を出し、自炊した料理の一食分の値段を計算する

// 買うときと食べるときで成分表の食品が違うもの（お米→ごはん など）。
// 値は「調理による重量変化率」の目安（例: 精白米 100g → ごはん 約210g）
export const COOKED_FROM = {
  '01088': { raw: '01083', ratio: 2.1 }, // ごはん ← 精白米
  '01085': { raw: '01080', ratio: 2.1 }, // 玄米ごはん ← 玄米
  '01064': { raw: '01063', ratio: 2.2 }, // スパゲッティ（ゆで） ← 乾
  '01039': { raw: '01038', ratio: 1.8 }, // うどん（ゆで） ← 生
  '01128': { raw: '01127', ratio: 1.9 }, // そば（ゆで） ← 生
  '01048': { raw: '01047', ratio: 1.9 }, // 中華めん（ゆで） ← 生
};

/** 買い物1件の合計の量（g または mL） */
export const totalAmount = (p) => (p.grams ?? 0) * (p.count ?? 1);

/**
 * 食材ごとの単価（円/g）。同じ食材を何度か買ったときは、新しい順に3回分の平均にする
 * @returns {Map<string, number>} foodId → 円/g
 */
export function unitPrices(purchases) {
  const byFood = new Map();
  const sorted = [...purchases].filter((p) => p.foodId && p.price > 0 && totalAmount(p) > 0).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? 0) - (a.createdAt ?? 0));
  for (const p of sorted) {
    const list = byFood.get(p.foodId) ?? [];
    if (list.length < 3) list.push(p);
    byFood.set(p.foodId, list);
  }
  const map = new Map();
  for (const [id, list] of byFood) {
    const yen = list.reduce((s, p) => s + p.price, 0);
    const amount = list.reduce((s, p) => s + totalAmount(p), 0);
    map.set(id, yen / amount);
  }
  return map;
}

/** 食材1つ分の値段（円）。買ったことがなければ null */
export function ingredientPrice(foodId, grams, prices) {
  if (prices.has(foodId)) return prices.get(foodId) * grams;
  const cooked = COOKED_FROM[foodId];
  if (cooked && prices.has(cooked.raw)) return (prices.get(cooked.raw) * grams) / cooked.ratio;
  return null;
}

/**
 * 材料の一覧から、買い物の値段で一食分の値段を出す
 * @param {{foodId:string, grams:number}[]} ingredients
 * @returns {{yen:number, known:number, total:number}} known は値段がわかった材料の数
 */
export function priceFromPurchases(ingredients, prices, servings = 1) {
  let yen = 0;
  let known = 0;
  for (const i of ingredients) {
    const v = ingredientPrice(i.foodId, i.grams, prices);
    if (v != null) {
      yen += v;
      known += 1;
    }
  }
  return { yen: Math.round(yen / (servings || 1)), known, total: ingredients.length };
}
