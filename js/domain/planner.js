// 明日の献立（朝・昼・夕）を組み立てる。
// 1日の目標を食事ごとに配分し、足りない栄養素を一番よく埋める組み合わせを順番に選ぶ（貪欲法）。
import { BOOST_KEYS, NUTRIENT_KEYS } from './nutrients.js';
import { findShortfalls, scoreCandidate } from './recommend.js';

/** 食事ごとの構成と、1日の目標のうちその食事までに満たしたい割合（累積） */
export const MEAL_PLAN = [
  { meal: 'breakfast', label: '朝食', share: 0.3, slots: [{ role: 'staple', only: ['01026', '01088', '01004'] }, { role: 'main' }, { role: ['fruit', 'dairy'] }] },
  { meal: 'lunch', label: '昼食', share: 0.65, slots: [{ role: 'staple' }, { role: 'main' }, { role: 'side' }] },
  { meal: 'dinner', label: '夕食', share: 1, slots: [{ role: 'staple', only: ['01088', '01085'] }, { role: 'main' }, { role: 'side' }, { role: 'soup' }] },
];

const scaleTargets = (targets, share) => Object.fromEntries(Object.entries(targets).map(([k, v]) => [k, v * share]));

/**
 * @param {object} targets 1日の目標
 * @param {{id:string, role:string, vector:number[]}[]} candidates 役割（主食・主菜など）つきの候補
 * @param {{emphasis?:string[], exclude?:Set<string>}} options emphasis: 今日不足していて特に補いたい栄養素
 */
export function planDay(targets, candidates, { emphasis = [], exclude = new Set() } = {}) {
  const running = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0]));
  const used = new Set(exclude);
  const meals = [];

  for (const plan of MEAL_PLAN) {
    const goal = scaleTargets(targets, plan.share);
    const items = [];
    for (const slot of plan.slots) {
      const roles = [slot.role].flat();
      const pool = candidates.filter((c) => roles.includes(c.role) && !used.has(c.id) && (!slot.only || slot.only.includes(c.id)));
      if (pool.length === 0) continue;
      const focus = findShortfalls(running, goal, BOOST_KEYS, 0).map((f) => (emphasis.includes(f.key) ? { ...f, ratio: f.ratio * 1.5 } : f));
      let best = null;
      for (const c of pool) {
        const { score } = scoreCandidate(c, focus, running, goal);
        if (!best || score > best.score) best = { c, score };
      }
      if (best.c.role !== 'staple') used.add(best.c.id); // 主食（ごはん等）は毎食同じでもよい
      items.push(best.c);
      best.c.vector.forEach((v, i) => {
        running[NUTRIENT_KEYS[i]] += v;
      });
    }
    meals.push({ meal: plan.meal, label: plan.label, items });
  }
  return { meals, totals: running };
}
