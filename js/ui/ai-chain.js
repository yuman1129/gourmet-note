// 外食: チェーン店の名前（＋料理名）から、AIで1食分の値段とカロリーの目安を出して候補にする
import { newId, store } from '../db/store.js';
import { aiAvailable } from '../ai/gemini.js';
import { h, toast } from './dom.js';
import { icon } from './icons.js';

/** よく行かれるチェーン店（押すだけで定番メニューを出す） */
export const POPULAR_CHAINS = ['ラーメン山岡家', 'マクドナルド', 'すき家', '吉野家', '松屋', 'サイゼリヤ', 'ガスト', 'CoCo壱番屋', '丸亀製麺', 'スシロー', 'モスバーガー', 'ケンタッキー', '日高屋', '餃子の王将', 'ミスタードーナツ', 'やよい軒'];

const CONF = { high: ['公表値に近い', 'mine'], medium: ['だいたい', 'menu'], low: ['推定', 'menu'] };
const cache = new Map();

/** 外食チェーンかどうか（マイ料理・お店のメニュー） */
export function isEatOutDish(d) {
  return !!d && (d.eatOut || d.category === '外食' || d.category === 'ファストフード');
}

/**
 * チェーン店をAIで調べる欄
 * @param {(dish:object)=>void} onPick 保存した料理を受け取る（量を選ぶ画面を開く）
 * @param {{shop?:string, menu?:string}} [initial]
 */
export function chainLookup(app, onPick, initial = {}) {
  const shopInput = h('input', { type: 'text', placeholder: '例：山岡家、すき家', value: initial.shop ?? '', 'aria-label': 'お店の名前', autocomplete: 'off', enterkeyhint: 'next' });
  const menuInput = h('input', { type: 'text', placeholder: '例：醤油ラーメン（空でもOK）', value: initial.menu ?? '', 'aria-label': '料理名', autocomplete: 'off', enterkeyhint: 'search' });
  const out = h('div', { class: 'chain-results', 'aria-live': 'polite' });

  const run = async (shopName = shopInput.value, menuName = menuInput.value) => {
    const shop = shopName.trim();
    const menu = menuName.trim();
    if (!shop) {
      shopInput.focus();
      return toast('お店の名前を入れてください');
    }
    if (!aiAvailable()) {
      toast('AIが使えないときは、下の「お店から選ぶ」から探してください');
      return;
    }
    shopInput.value = shop;
    const key = `${shop}|${menu}`;
    out.replaceChildren(h('div', { class: 'ai-busy' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('span', {}, `${shop}の${menu || '定番メニュー'}をAIが調べています…`)));
    try {
      const { lookupChainMenu } = await import('../ai/features.js');
      if (!cache.has(key)) cache.set(key, await lookupChainMenu(shop, menu));
      draw(cache.get(key));
    } catch (err) {
      console.error(err);
      out.replaceChildren(h('p', { class: 'scan-error small' }, err.message || 'AIで調べられませんでした'));
    }
  };

  const save = async (shop, p) => {
    const { chainToDish } = await import('../ai/features.js');
    const same = app.dishes.find((d) => d.ai && d.shop === shop && d.name === p.name);
    const dish = chainToDish(shop, p, same?.id ?? newId());
    await store.saveDish(dish);
    await app.loadDishes();
    toast(`${shop}の${dish.name}を保存しました（次からはAIなしで出てきます）`);
    onPick(app.dishesById.get(dish.id) ?? dish);
  };

  const draw = ({ shop, items }) => {
    if (!items.length) {
      out.replaceChildren(h('p', { class: 'muted small' }, `${shop}のメニューが見つかりませんでした。お店の名前を変えるか、料理名だけで検索してみてください。`));
      return;
    }
    out.replaceChildren(
      h('p', { class: 'results-head' }, `${shop}（押すと記録へ）`),
      ...items.map((p) => {
        const [conf, cls] = CONF[p.confidence] ?? CONF.low;
        return h(
          'button',
          { type: 'button', class: 'result chain-item', onclick: () => save(shop, p) },
          h('span', { class: 'result-name' }, p.name, h('span', { class: `tag ${cls}` }, conf)),
          h('span', { class: 'chain-figures' }, h('strong', {}, `${Math.round(p.energy).toLocaleString()} kcal`), p.price > 0 ? h('strong', {}, `約${p.price.toLocaleString()}円`) : h('span', { class: 'muted small' }, '値段不明')),
          h('span', { class: 'muted small' }, `たんぱく質${Math.round(p.protein)}g・脂質${Math.round(p.fat)}g・食塩${(Math.round(p.salt * 10) / 10).toFixed(1)}g`),
          icon('plus', 20),
        );
      }),
      h('p', { class: 'muted small' }, 'AIの目安です。値段や量はお店・地域で変わります。保存したあと、マイ料理で直せます。'),
    );
  };

  const form = h(
    'form',
    {
      class: 'chain-form',
      onsubmit: (e) => {
        e.preventDefault();
        run();
      },
    },
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'お店'), shopInput),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, '料理'), menuInput),
    h('button', { type: 'submit', class: 'btn primary block' }, icon('search', 18), ' 1食分の値段とカロリーを調べる'),
  );
  const chips = h(
    'div',
    { class: 'quick-chips chain-chips' },
    POPULAR_CHAINS.map((name) =>
      h(
        'button',
        {
          type: 'button',
          class: 'chip-btn',
          onclick: () => {
            menuInput.value = '';
            run(name, '');
          },
        },
        name,
      ),
    ),
  );
  return h(
    'div',
    { class: 'card-inset chain-lookup' },
    h('p', { class: 'results-head' }, 'チェーン店をAIで調べる'),
    form,
    h('p', { class: 'muted small' }, 'よく行くお店（押すと定番メニューが出ます）'),
    chips,
    out,
  );
}
