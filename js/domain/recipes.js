// レシピの提案: ①買った食材で作れる料理 ②献立に必要な材料の買い物リスト
import { COOKED_FROM } from './shopping.js';

// 調味料（17）と油（14）は家にあるものとして数える
const PANTRY_GROUPS = new Set([14, 17]);
const STATE_WORDS = /\s(生|ゆで|焼き|水煮|油いため|蒸し|電子レンジ調理|フライ|天ぷら|から揚げ|ソテー|乾|冷凍|目玉焼き|いり|皮なし|皮つき|脂身つき|皮下脂肪なし|通年平均|結球葉|果実|根|りん茎|葉|花序|根茎|軟白|土耕栽培|成魚|主品目|副品目)(?=\s|$)/g;

/** 成分表の名前から「同じ食材」とみなすための鍵を作る（生・ゆで・焼き などの違いは無視） */
export function foodKey(name) {
  let s = ` ${String(name ?? '')} `
    .replace(/＜[^＞]*＞/g, ' ')
    .replace(/（[^）]*）/g, ' ')
    .replace(/\[([^\]]*)\]/g, ' $1 ');
  // 2回かけて、連続する状態の言葉も取る
  s = s.replace(STATE_WORDS, ' ').replace(STATE_WORDS, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * 部位や種類の違いを気にしない、ゆるい鍵（豚こま・豚ロース・豚バラは「豚肉」として同じに扱う）
 * ハム・ベーコン・ひき肉のような加工品や、当てはまらない食材は null
 */
export function looseKey(name) {
  const n = String(name ?? '');
  if (/\[(ひき肉|二次品目)\]|ひき肉/.test(n)) return null;
  if (/＜畜肉類＞ ぶた \[(大型種肉|中型種肉)\]/.test(n)) return '豚肉';
  if (/＜畜肉類＞ うし \[(和牛肉|乳用肥育牛肉|交雑牛肉|輸入牛肉)\]/.test(n)) return '牛肉';
  if (/＜鳥肉類＞ にわとり \[(若どり・主品目|若どり・副品目|親・主品目)\]/.test(n)) return '鶏肉';
  if (/（もやし類）/.test(n)) return 'もやし';
  if (/（ねぎ類） (根深ねぎ|葉ねぎ|こねぎ)/.test(n)) return 'ねぎ';
  return null;
}

/** 家にある食材で、その食品をまかなえるか */
export function inPantry(pantry, food) {
  if (pantry.has(foodKey(food.n))) return true;
  const loose = looseKey(food.n);
  return !!loose && pantry.has(`~${loose}`);
}

/** 家にある食材の鍵の集合（最近買ったもの）。お米を買っていればごはんも作れる */
export function pantryKeys(purchases, foodsById) {
  const keys = new Set();
  const ids = new Set(purchases.map((p) => p.foodId).filter(Boolean));
  for (const [cooked, { raw }] of Object.entries(COOKED_FROM)) if (ids.has(raw)) ids.add(cooked);
  for (const id of ids) {
    const f = foodsById.get(id);
    if (!f) continue;
    keys.add(foodKey(f.n));
    const loose = looseKey(f.n);
    if (loose) keys.add(`~${loose}`);
  }
  return keys;
}

const isPantryStaple = (f) => PANTRY_GROUPS.has(f?.g);

/**
 * 料理ごとに、家にある食材でどれだけ作れるか（主な材料の重さの割合）
 * @returns {{dish, coverage:number, have:object[], missing:object[]}[]}
 */
export function cookableDishes(dishes, pantry, foodsById, { minCoverage = 0.5, limit = 12 } = {}) {
  const out = [];
  for (const d of dishes) {
    const main = (d.ingredients ?? []).map((i) => ({ ...i, food: foodsById.get(i.foodId) })).filter((i) => i.food && !isPantryStaple(i.food));
    if (main.length === 0) continue;
    // 材料が1つだけの料理（ゆで卵・ごはんなど）は、提案するまでもないので出さない
    if (main.length < 2) continue;
    const have = main.filter((i) => inPantry(pantry, i.food));
    if (have.length === 0) continue;
    const total = main.reduce((s, i) => s + i.grams, 0);
    const coverage = have.reduce((s, i) => s + i.grams, 0) / total;
    if (coverage < minCoverage) continue;
    out.push({ dish: d, coverage, have, missing: main.filter((i) => !have.includes(i)) });
  }
  // 買った食材を多く使う順 → 重さでまかなえる割合 → 足りない材料が少ない順 → 安い順
  return out.sort((a, b) => Math.min(b.have.length, 3) - Math.min(a.have.length, 3) || b.coverage - a.coverage || a.missing.length - b.missing.length || (a.dish.cost ?? 0) - (b.dish.cost ?? 0)).slice(0, limit);
}

/**
 * 献立に必要な材料をまとめる（同じ食材は合計する）
 * @param {object[]} items 献立の料理
 * @param {number} people 何人分
 * @returns {{buy:object[], have:object[], seasonings:object[]}}
 */
export function shoppingList(items, foodsById, pantry, people = 1) {
  const map = new Map();
  for (const d of items) {
    const per = people / (d.servings ?? 1);
    for (const orig of [...(d.ingredients ?? []), ...(d.seasonings ?? [])]) {
      // ごはん・ゆでた麺は、買うときの形（お米・乾麺）に直す
      const cooked = COOKED_FROM[orig.foodId];
      const i = cooked ? { foodId: cooked.raw, grams: orig.grams / cooked.ratio } : orig;
      const f = foodsById.get(i.foodId);
      if (!f) continue;
      const key = foodKey(f.n);
      const row = map.get(key) ?? { key, foodId: i.foodId, food: f, grams: 0, dishes: new Set() };
      row.grams += i.grams * per;
      row.dishes.add(d.name);
      map.set(key, row);
    }
  }
  const rows = [...map.values()].map((r) => ({ ...r, grams: Math.round(r.grams), dishes: [...r.dishes] }));
  return {
    buy: rows.filter((r) => !isPantryStaple(r.food) && !inPantry(pantry, r.food)),
    have: rows.filter((r) => !isPantryStaple(r.food) && inPantry(pantry, r.food)),
    seasonings: rows.filter((r) => isPantryStaple(r.food)),
  };
}

/** 画面に出す短い食材名（よく食べる食品の名前 → 成分表の名前の最後の言葉） */
const ID_LABEL = { '01083': 'お米', '01080': '玄米', '01063': 'パスタ（乾）', '01038': 'うどん', '01127': 'そば', '01047': '中華めん', '12004': '卵', '12005': '卵' };

export function ingredientLabel(food, common = []) {
  if (ID_LABEL[food.id]) return ID_LABEL[food.id];
  const c = common.find((x) => x.id === food.id);
  if (c) return c.name.replace(/（.*?）/g, '');
  const parts = foodKey(food.n).split(' ');
  const last = parts.at(-1);
  const kind = food.n.match(/（([^）]+?)類）/)?.[1];
  if (last === '缶詰' || parts.includes('缶詰')) return kind ? `${kind}缶` : '缶詰';
  if (/型$/.test(last) || parts.length > 1 && last.length <= 2 && !['むね', 'もも'].includes(last)) return parts[0];
  const PARTS = { むね: '鶏むね肉', もも: '鶏もも肉', ささみ: 'ささみ', 全卵: '卵' };
  return PARTS[last] ?? last;
}
