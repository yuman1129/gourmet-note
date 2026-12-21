// 「体への負担」: 甘い飲み物・お菓子の糖質、カフェイン、アルコール、食塩を1日分まとめる
import { NUTRIENT_KEYS } from './nutrients.js';
import { dishPerServing, scale } from './calc.js';

const CARBS = NUTRIENT_KEYS.indexOf('carbs');
const FIBER = NUTRIENT_KEYS.indexOf('fiber');

// 1日の目安（上限）
export const BURDEN_LIMITS = {
  // WHO「成人の糖類摂取に関するガイドライン」：遊離糖類はエネルギーの5%（約25g）未満が望ましい
  sugar: { label: '糖質（甘い飲み物・お菓子）', unit: 'g', limit: 25, source: 'WHO ガイドライン（遊離糖類 1日25g程度まで）' },
  // 食品安全委員会が紹介する海外の目安：健康な成人は1日400mgまで
  caffeine: { label: 'カフェイン', unit: 'mg', limit: 400, source: '食品安全委員会が紹介する海外の目安（成人 1日400mgまで）' },
  // 厚生労働省 健康日本21：節度ある適度な飲酒は純アルコールで1日平均約20g
  alcohol: { label: 'アルコール', unit: 'g', limit: 20, source: '厚生労働省「健康日本21」（純アルコール 1日約20g）' },
};

/**
 * 記録1件ぶんの負担
 * @param {object} entry 記録
 * @param {{foodsById: Map, dishesById: Map, commonFor: (entry) => object|undefined}} ctx
 */
export function entryBurden(entry, ctx) {
  const zero = { sugar: 0, caffeine: 0, alcohol: 0 };
  if (entry.ref.type === 'food') {
    const food = ctx.foodsById.get(entry.ref.id);
    const item = ctx.commonFor(entry);
    if (!food || !item) return zero;
    const ratio = (entry.grams ?? 0) / item.grams;
    const v = scale(food.v, entry.grams ?? 0);
    return {
      sugar: item.sweet ? Math.max(0, (v[CARBS] ?? 0) - (v[FIBER] ?? 0)) : 0,
      caffeine: (item.extras?.caffeine ?? 0) * ratio,
      alcohol: (item.extras?.alcohol ?? 0) * ratio,
    };
  }
  if (entry.ref.type === 'dish') {
    const dish = ctx.dishesById.get(entry.ref.id);
    if (!dish) return zero;
    const servings = entry.servings ?? 1;
    const v = dishPerServing(dish, ctx.foodsById);
    return {
      sugar: dish.sweet ? Math.max(0, (v[CARBS] ?? 0) - (v[FIBER] ?? 0)) * servings : 0,
      caffeine: (dish.extras?.caffeine ?? 0) * servings,
      alcohol: (dish.extras?.alcohol ?? 0) * servings,
    };
  }
  return zero;
}

/** 1日分の負担を合計する */
export function burdenTotals(entries, ctx) {
  const total = { sugar: 0, caffeine: 0, alcohol: 0 };
  for (const e of entries) {
    const b = entryBurden(e, ctx);
    total.sugar += b.sugar;
    total.caffeine += b.caffeine;
    total.alcohol += b.alcohol;
  }
  return { sugar: round1(total.sugar), caffeine: Math.round(total.caffeine), alcohol: round1(total.alcohol) };
}

/** 目安に対する割合から、状態を決める */
export function burdenStatus(value, limit) {
  const r = value / limit;
  if (r >= 1) return 'bad';
  if (r >= 0.7) return 'warn';
  return 'good';
}

const round1 = (x) => Math.round(x * 10) / 10;
