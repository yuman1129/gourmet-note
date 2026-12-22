// 買い物の画面: その日に買った食材の量・個数・値段を記録する。
// ここで入れた値段から食材の単価を出し、自炊した料理（マイ料理）の一食分の値段を計算する。
import { newId, store } from '../db/store.js';
import { totalAmount } from '../domain/shopping.js';
import { displayName, search } from '../domain/search.js';
import { clear, h, toast } from './dom.js';
import { icon } from './icons.js';
import { dateNav } from './components.js';
import { aiAvailable } from '../ai/gemini.js';

// 買い物でよく使う名前（成分表の名前だと見つけにくいもの）
const SHOPPING_WORDS = [
  { words: ['米', 'お米', 'こめ', '白米', '精白米'], foodId: '01083', name: 'お米（精白米）' },
  { words: ['玄米'], foodId: '01080', name: '玄米' },
  { words: ['パスタ', 'スパゲッティ', 'スパゲティ', 'マカロニ'], foodId: '01063', name: 'パスタ（乾）' },
  { words: ['中華麺', '中華めん', 'ラーメン 生麺', '焼きそば麺'], foodId: '01047', name: '中華めん（生）' },
  { words: ['ゆでうどん', 'うどん'], foodId: '01039', name: 'うどん（ゆで）' },
  { words: ['ゆでそば', 'そば'], foodId: '01128', name: 'そば（ゆで）' },
  { words: ['冷凍うどん'], foodId: '01039', name: 'うどん（ゆで）' },
  { words: ['豚肉', '豚こま', '豚こま切れ', '豚こま切れ肉', '豚小間', '豚ロース', '豚もも', '豚肩ロース'], foodId: '11123', name: '豚肉' },
  { words: ['豚バラ', '豚ばら', '豚バラ肉', '豚ばら肉'], foodId: '11129', name: '豚バラ肉' },
  { words: ['牛肉', '牛こま', '牛こま切れ', '牛こま切れ肉', '牛小間', '牛もも', '牛切り落とし'], foodId: '11075', name: '牛肉' },
  { words: ['ひき肉', '豚ひき肉', '合いびき肉', '合挽き肉', 'あいびき肉'], foodId: '11163', name: '豚ひき肉' },
  { words: ['鶏ひき肉', '鶏ひき'], foodId: '11230', name: '鶏ひき肉' },
  { words: ['ねぎ', '長ねぎ', '長ネギ', '白ねぎ', 'ネギ'], foodId: '06226', name: '長ねぎ' },
  { words: ['なす', 'ナス', '茄子'], foodId: '06191', name: 'なす' },
  { words: ['もやし', 'モヤシ'], foodId: '06291', name: 'もやし' },
];

/** 名前から成分表の食品を1つ選ぶ（買い物の別名 → よく食べる食品 → 成分表） */
export function matchFood(app, name) {
  const q = String(name ?? '').trim();
  if (!q) return null;
  const w = SHOPPING_WORDS.find((x) => x.words.includes(q));
  if (w) return { foodId: w.foodId, foodName: displayName(app.foodsById.get(w.foodId).n) };
  const hit = search(app.index, q, 10).find((r) => r.type !== 'dish');
  if (!hit) return null;
  const f = hit.type === 'common' ? app.foodsById.get(hit.item.id) : hit.item;
  return { foodId: f.id, foodName: displayName(f.n) };
}

const toHira = (t) => String(t ?? '').replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/**
 * 名前から成分表の食品を選ぶ（きびしめ）。名前が食品名に含まれるときだけ選ぶ
 * AIが出した材料名を成分表に結びつけるときに使う（違う食品に結びつけるより、結びつけないほうが安全）
 */
export function matchFoodStrict(app, name) {
  const q = String(name ?? '').trim();
  if (!q) return null;
  const w = SHOPPING_WORDS.find((x) => x.words.includes(q));
  if (w) return { foodId: w.foodId, foodName: w.name };
  const c = app.common.find((x) => x.name === q || x.aliases?.includes(q));
  if (c) return { foodId: c.id, foodName: c.name };
  const key = toHira(q);
  for (const hit of search(app.index, q, 10)) {
    if (hit.type === 'dish') continue;
    const f = hit.type === 'common' ? app.foodsById.get(hit.item.id) : hit.item;
    if (toHira(displayName(f.n)).includes(key)) return { foodId: f.id, foodName: displayName(f.n) };
  }
  return null;
}

export async function renderShopping(view, app) {
  const rerender = () => renderShopping(clear(view), app);

  view.append(
    h(
      'div',
      { class: 'page-head' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': '記録に戻る', onclick: () => (location.hash = '#/log') }, icon('chevronLeft')),
      h('h1', { class: 'page-title' }, '買い物'),
    ),
    dateNav(app, rerender),
  );

  const all = await store.allPurchases();
  const unitOf = (foodId) => (foodId && app.isDrink(foodId) ? 'mL' : 'g');

  // ---- 追加フォーム ----
  let picked = null; // { foodId, name }
  const nameInput = h('input', { type: 'search', placeholder: '例：鶏むね肉、お米、牛乳', 'aria-label': '買ったもの', autocomplete: 'off' });
  const hits = h('div', { class: 'results compact' });
  const gramsInput = h('input', { type: 'number', inputmode: 'decimal', min: 1, max: 100000, placeholder: '例：300', 'aria-label': '1個の量' });
  const unitLabel = h('span', { class: 'muted small' }, 'g');
  const countInput = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 999, value: 1, 'aria-label': '個数' });
  const priceInput = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 1000000, placeholder: 'レシートの金額', 'aria-label': '支払った金額（円）' });
  const shops = [...new Set(all.map((p) => p.shop).filter(Boolean))];
  const shopList = h('datalist', { id: 'shop-list' }, shops.map((s) => h('option', { value: s })));
  const shopInput = h('input', { type: 'text', list: 'shop-list', placeholder: '任意（例：イオン）', 'aria-label': 'お店', value: sessionStorage.getItem('lastShop') ?? '' });
  const pickedNote = h('p', { class: 'muted small picked-note' });

  const setPicked = (p) => {
    picked = p;
    if (p) {
      nameInput.value = p.name;
      if (!gramsInput.value && p.grams) gramsInput.value = p.grams;
      pickedNote.textContent = `成分表の「${p.foodName}」として記録します。自炊したときの値段の計算に使います。`;
    } else {
      pickedNote.textContent = '';
    }
    unitLabel.textContent = unitOf(p?.foodId);
    hits.replaceChildren();
  };

  // 過去に買ったものは、前回の量と値段を出す
  const lastBought = new Map();
  for (const p of [...all].sort((a, b) => a.date.localeCompare(b.date))) lastBought.set(p.foodId ?? p.name, p);

  const showHits = () => {
    const q = nameInput.value.trim();
    if (picked && q !== picked.name) setPicked(null);
    if (!q) return hits.replaceChildren();
    const special = SHOPPING_WORDS.filter((w) => w.words.some((x) => x.startsWith(q) || q === x)).map((w) => ({ foodId: w.foodId, name: w.name, foodName: displayName(app.foodsById.get(w.foodId).n), grams: null }));
    const found = search(app.index, q, 20)
      .filter((r) => r.type !== 'dish')
      .slice(0, 8)
      .map((r) => {
        const f = r.type === 'common' ? app.foodsById.get(r.item.id) : r.item;
        return { foodId: f.id, name: r.type === 'common' ? r.item.name : displayName(f.n), foodName: displayName(f.n), grams: r.type === 'common' && r.item.role === 'drink' ? r.item.grams : null };
      })
      .filter((c) => !special.some((x) => x.foodId === c.foodId));
    hits.replaceChildren(
      ...[...special, ...found].slice(0, 8).map((c) => {
        const last = lastBought.get(c.foodId);
        return h(
          'button',
          {
            type: 'button',
            class: 'result',
            onclick: () => {
              setPicked(c);
              if (last) {
                gramsInput.value = last.grams;
                priceInput.value = Math.round(last.price / (last.count ?? 1));
              }
            },
          },
          h('span', { class: 'result-name' }, c.name),
          h('span', { class: 'muted small' }, last ? `前回 ${last.grams}${unitOf(c.foodId)}・${Math.round(last.price / (last.count ?? 1))}円` : c.foodName),
          icon('plus', 20),
        );
      }),
      h('p', { class: 'muted small' }, '候補にないものは、そのまま名前を入れて保存できます（値段は食費に入ります）。'),
    );
  };
  nameInput.addEventListener('input', showHits);

  const save = async (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    const price = Number(priceInput.value);
    if (!name) return toast('買ったものの名前を入れてください');
    if (!(price >= 0) || priceInput.value === '') return toast('支払った金額を入れてください');
    const shop = shopInput.value.trim();
    if (shop) sessionStorage.setItem('lastShop', shop);
    await store.savePurchase({
      id: newId(),
      date: app.date,
      createdAt: Date.now(),
      name,
      ...(picked ? { foodId: picked.foodId } : {}),
      grams: Number(gramsInput.value) || null,
      count: Math.max(1, Math.round(Number(countInput.value) || 1)),
      price: Math.round(price),
      ...(shop ? { shop } : {}),
    });
    await app.loadPrices();
    toast(`${name}を記録しました`);
    rerender();
  };

  view.append(
    h('a', { class: 'shop-link', href: '#/recipes?tab=cook' }, icon('book', 18), h('span', {}, '買った食材で作れる料理を見る'), h('small', { class: 'muted' }, '最近7日の買い物から、作れる料理を提案します')),
  );
  view.append(receiptCard(app, rerender));

  view.append(
    h(
      'form',
      { class: 'card shopping-form', onsubmit: save },
      h('h2', {}, '買ったものを追加'),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, '買ったもの'), h('div', { class: 'search-box' }, icon('search', 20), nameInput)),
      hits,
      pickedNote,
      h(
        'div',
        { class: 'row-2' },
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, '1個の量'), h('div', { class: 'with-unit' }, gramsInput, unitLabel)),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, '個数'), countInput),
      ),
      h(
        'div',
        { class: 'row-2' },
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, '支払った金額（合計・円）'), priceInput),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'お店'), shopInput, shopList),
      ),
      h('p', { class: 'muted small' }, '量はパッケージの表示（例：鶏むね肉 320g、お米 5kg → 5000）を入れてください。量がわかると、自炊した料理の一食分の値段を計算できます。'),
      h('button', { type: 'submit', class: 'btn primary block' }, '保存する'),
    ),
  );

  // ---- その日の買い物 ----
  const today = all.filter((p) => p.date === app.date).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  const dayTotal = today.reduce((s, p) => s + p.price, 0);
  view.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, 'この日に買ったもの'),
      today.length === 0
        ? h('p', { class: 'muted' }, 'まだありません。')
        : h(
            'ul',
            { class: 'entries' },
            today.map((p) => {
              const unit = unitOf(p.foodId);
              const amount = totalAmount(p);
              return h(
                'li',
                {},
                h(
                  'div',
                  { class: 'entry-main' },
                  h('span', {}, p.name),
                  h('small', { class: 'muted' }, `${p.grams ? `${p.grams.toLocaleString()}${unit}` : '量なし'} × ${p.count ?? 1}${p.shop ? `・${p.shop}` : ''}`),
                  amount > 0 && h('small', { class: 'entry-meta' }, `100${unit}あたり ${Math.round((p.price / amount) * 100).toLocaleString()}円`),
                ),
                h('span', { class: 'kcal' }, `${p.price.toLocaleString()}円`),
                h(
                  'button',
                  {
                    class: 'icon-btn danger',
                    type: 'button',
                    'aria-label': `${p.name}を削除`,
                    onclick: async () => {
                      await store.deletePurchase(p.id);
                      await app.loadPrices();
                      toast('削除しました');
                      rerender();
                    },
                  },
                  icon('trash', 18),
                ),
              );
            }),
          ),
      today.length > 0 && h('p', { class: 'total' }, `合計 ${dayTotal.toLocaleString()}円`),
    ),
  );

  // ---- 今月の合計 ----
  const month = app.date.slice(0, 7);
  const monthTotal = all.filter((p) => p.date.startsWith(month)).reduce((s, p) => s + p.price, 0);
  view.append(
    h(
      'section',
      { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, `${Number(month.slice(5))}月の買い物`), h('strong', {}, `${monthTotal.toLocaleString()}円`)),
      h('p', { class: 'muted small' }, '買った食材の値段は、マイ料理（自炊）の「1人前の値段」の計算に使います。カレンダーで見るときは、分析の「食費」で「買い物」を選んでください。'),
      h('a', { class: 'btn ghost block', href: '#/analysis', onclick: () => { sessionStorage.setItem('analysisMode', 'money'); sessionStorage.setItem('moneySource', 'shopping'); } }, '食費カレンダーで見る'),
    ),
  );
}

/** レシートを撮って、AIで買い物の一覧にする */
function receiptCard(app, rerender) {
  const box = h('div', { class: 'receipt-box' });
  const fileInput = h('input', { type: 'file', accept: 'image/*', class: 'visually-hidden', 'aria-label': 'レシートの写真', onchange: (e) => read(e.target.files?.[0]) });
  const button = h('label', { class: 'btn primary block' }, icon('camera', 18), ' レシートを撮ってAIで読み取る', fileInput);
  button.addEventListener('click', (e) => {
    if (aiAvailable()) return;
    e.preventDefault();
    toast('マイページでGeminiのAPIキーを登録すると使えます');
    location.hash = '#/settings';
  });

  async function read(picked) {
    fileInput.value = '';
    if (!picked) return;
    // レシートの部分だけを囲んでもらう（背景が写っていると、そのぶん文字が小さくなる）
    const { cropPhoto } = await import('./crop.js');
    const file = await cropPhoto(picked, { title: 'レシートの部分を囲んでください', hint: '指でなぞってレシートを四角で囲むと、そこだけを大きくして読みます。長いレシートは自動で分けて読みます。' });
    if (!file) return;
    box.replaceChildren(h('div', { class: 'ai-busy' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('span', {}, 'AIがレシートを読んでいます…（10〜20秒）')));
    try {
      const { readReceipt, fitToTotal } = await import('../ai/features.js');
      const r = await readReceipt(file);
      if (!r.is_receipt || r.items.length === 0) {
        box.replaceChildren(h('p', { class: 'scan-error small' }, 'レシートを読み取れませんでした。レシート全体がまっすぐ写るように撮り直してください。'));
        return;
      }
      review(r, fitToTotal);
    } catch (err) {
      console.error(err);
      box.replaceChildren(h('p', { class: 'scan-error small' }, err.message || '読み取りに失敗しました'));
    }
  }

  function review(r, fitToTotal) {
    const sum = r.items.reduce((s, i) => s + (i.price || 0), 0);
    const taxGap = r.total > sum;
    let fit = taxGap;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(r.date ?? '') && r.date <= app.todayKey ? r.date : app.date;
    const rows = r.items.map((it) => ({ ...it, checked: it.is_food !== false, match: matchFood(app, it.name), grams: it.grams || '' }));
    const list = h('ul', { class: 'receipt-list' });
    const totalLine = h('p', { class: 'total' });
    const prices = () => (fit ? fitToTotal(rows, r.total) : rows).map((x) => x.price);

    const draw = () => {
      const ps = prices();
      list.replaceChildren(
        ...rows.map((row, i) =>
          h(
            'li',
            { class: row.checked ? '' : 'off' },
            h('input', { type: 'checkbox', checked: row.checked, 'aria-label': `${row.name}を保存する`, onchange: (e) => { row.checked = e.target.checked; draw(); } }),
            h(
              'div',
              { class: 'receipt-main' },
              h('input', {
                type: 'text',
                value: row.name,
                'aria-label': '食材名',
                onchange: (e) => {
                  row.name = e.target.value;
                  row.match = matchFood(app, row.name);
                  draw();
                },
              }),
              h('small', { class: 'muted' }, `${row.original}${row.match ? ` → 成分表「${row.match.foodName}」` : ''}`),
              h(
                'div',
                { class: 'receipt-nums' },
                h('label', {}, h('input', { type: 'number', inputmode: 'decimal', min: 0, value: row.grams, placeholder: '量', 'aria-label': '1個の量', onchange: (e) => (row.grams = e.target.value) }), h('span', { class: 'muted small' }, 'g/mL ×')),
                h('label', {}, h('input', { type: 'number', inputmode: 'numeric', min: 1, value: row.count || 1, 'aria-label': '個数', onchange: (e) => (row.count = Number(e.target.value) || 1) }), h('span', { class: 'muted small' }, '個')),
              ),
            ),
            h('label', { class: 'receipt-price' }, h('input', { type: 'number', inputmode: 'numeric', min: 0, value: ps[i], 'aria-label': '金額', onchange: (e) => { row.price = Number(e.target.value) || 0; fit = false; draw(); } }), h('span', { class: 'muted small' }, '円')),
          ),
        ),
      );
      const chosen = rows.map((row, i) => (row.checked ? ps[i] : 0)).reduce((a, b) => a + b, 0);
      totalLine.textContent = `保存する合計 ${chosen.toLocaleString()}円${r.total ? `（レシートの合計 ${r.total.toLocaleString()}円）` : ''}`;
    };

    const save = async () => {
      const ps = prices();
      let n = 0;
      for (const [i, row] of rows.entries()) {
        if (!row.checked) continue;
        await store.savePurchase({
          id: newId(),
          date,
          createdAt: Date.now() + i,
          name: row.name,
          ...(row.match ? { foodId: row.match.foodId } : {}),
          grams: Number(row.grams) || null,
          count: Math.max(1, Number(row.count) || 1),
          price: Math.round(ps[i]),
          ...(r.shop ? { shop: r.shop } : {}),
          source: 'receipt',
        });
        n += 1;
      }
      await app.loadPrices();
      app.date = date;
      toast(`${n}品を保存しました`);
      rerender();
    };

    draw();
    box.replaceChildren(
      h('p', {}, h('strong', {}, `${r.shop || 'お店'}・${Number(date.slice(5, 7))}月${Number(date.slice(8))}日`), h('span', { class: 'muted small' }, ` ${rows.length}行を読み取りました`)),
      taxGap &&
        h(
          'label',
          { class: 'field inline' },
          h('input', { type: 'checkbox', checked: fit, onchange: (e) => { fit = e.target.checked; draw(); } }),
          h('span', { class: 'small' }, `合計（税込 ${r.total.toLocaleString()}円）に合わせて、消費税を各商品に割り振る`),
        ),
      list,
      totalLine,
      h('p', { class: 'muted small' }, '食べ物以外（袋・日用品）はチェックを外してください。量（g/mL）を入れると、自炊の一食分の値段を計算できます。'),
      h('button', { type: 'button', class: 'btn primary block', onclick: save }, 'チェックしたものを保存'),
    );
  }

  return h(
    'section',
    { class: 'card' },
    h('h2', {}, 'レシートから入れる'),
    button,
    h('p', { class: 'muted small' }, aiAvailable() ? 'AI（Gemini）がレシートの商品と金額を読み取ります。保存する前に確認・修正できます。' : 'マイページでGeminiのAPIキー（無料）を登録すると使えます。'),
    box,
  );
}
