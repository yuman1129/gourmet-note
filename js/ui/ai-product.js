// 商品名からAIで栄養の目安を調べて、マイ料理に保存する（モンスター、レッドブル、ポテチの味違い など）
import { newId, store } from '../db/store.js';
import { aiAvailable } from '../ai/gemini.js';
import { h, toast } from './dom.js';
import { icon } from './icons.js';

const CONF = { high: ['表示に近い', 'mine'], medium: ['だいたい', 'menu'], low: ['推定', 'menu'] };
const cache = new Map();

/**
 * 「〇〇をAIで調べる」ボタンと、その結果
 * @param {(dish:object)=>void} onPick 保存した料理を受け取る（記録の量を選ぶ画面を開くなど）
 */
export function productLookup(app, query, onPick) {
  const q = String(query ?? '').trim();
  const box = h('div', { class: 'ai-product' });
  const run = async () => {
    if (!aiAvailable()) {
      toast('マイページでGeminiのAPIキーを登録すると使えます');
      location.hash = '#/settings';
      return;
    }
    box.replaceChildren(h('div', { class: 'ai-busy' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('span', {}, `「${q}」の商品をAIが調べています…`)));
    try {
      const { lookupProduct } = await import('../ai/features.js');
      if (!cache.has(q)) cache.set(q, await lookupProduct(q));
      draw(cache.get(q).products);
    } catch (err) {
      console.error(err);
      box.replaceChildren(h('p', { class: 'scan-error small' }, err.message || 'AIで調べられませんでした'), button);
    }
  };
  const save = async (p) => {
    const { productToDish } = await import('../ai/features.js');
    const same = app.dishes.find((d) => d.ai && d.name === productToDish(p, '').name);
    const dish = productToDish(p, same?.id ?? newId());
    await store.saveDish(dish);
    await app.loadDishes();
    toast(`${dish.name}をマイ料理に保存しました（次からはAIなしで出てきます）`);
    onPick(app.dishesById.get(dish.id) ?? dish);
  };
  const draw = (products) => {
    if (!products.length) {
      box.replaceChildren(h('p', { class: 'muted small' }, `「${q}」に当てはまる市販品が見つかりませんでした。商品名を変えるか、成分表示の写真から登録してください。`));
      return;
    }
    box.replaceChildren(
      h('p', { class: 'results-head' }, 'AIが見つけた商品（押すと保存して記録へ）'),
      ...products.map((p) => {
        const [conf, cls] = CONF[p.confidence] ?? CONF.low;
        const extra = [p.caffeine > 0 && `カフェイン${Math.round(p.caffeine)}mg`, p.alcohol > 0 && `アルコール${Math.round(p.alcohol * 10) / 10}g`].filter(Boolean).join('・');
        return h(
          'button',
          { type: 'button', class: 'result', onclick: () => save(p) },
          h('span', { class: 'result-name' }, p.name, h('span', { class: `tag ${cls}` }, conf)),
          h('span', { class: 'muted small' }, `${p.size || `${p.amount}${p.is_drink ? 'mL' : 'g'}`} ${Math.round(p.energy)}kcal・炭水化物${Math.round(p.carbs)}g${extra ? `・${extra}` : ''}`),
          icon('plus', 20),
        );
      }),
      h('p', { class: 'muted small' }, 'AIの目安なので、正確な値ではないことがあります。保存したあと、マイ料理で成分表示の数値に直せます。'),
    );
  };
  const button = h('button', { type: 'button', class: 'btn ghost block ai-lookup-btn', onclick: run }, icon('search', 18), ` 「${q}」の商品をAIで調べる`);
  box.append(button);
  return box;
}
