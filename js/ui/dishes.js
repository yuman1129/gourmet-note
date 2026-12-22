// マイ料理: 自分の料理・母のレシピ・コンビニ商品などを登録して、記録や提案に使う
import { newId, store } from '../db/store.js';
import { dishPerServing, per100FromBasic, toRecord } from '../domain/calc.js';
import { formatAmount } from '../domain/nutrients.js';
import { parseNutritionLabel } from '../domain/label.js';
import { displayName, search } from '../domain/search.js';
import { priceFromPurchases } from '../domain/shopping.js';
import { aiAvailable } from '../ai/gemini.js';
import { productLookup } from './ai-product.js';
import { clear, h, toast } from './dom.js';
import { icon } from './icons.js';

/** AIで調べた商品などが持つ、カフェイン・甘い飲み物・内容量の情報は、編集しても残す */
const keepExtras = (d) => Object.fromEntries(['extras', 'sweet', 'volumeMl', 'ai'].filter((k) => d[k] != null).map((k) => [k, d[k]]));

// 自分で追加した材料（成分表にないもの）。この端末に保存して、次から材料の候補に出す
const MY_FOODS_KEY = 'gourmet-note:my-foods';
function myFoods() {
  try {
    return JSON.parse(localStorage.getItem(MY_FOODS_KEY) ?? '[]');
  } catch {
    return [];
  }
}
function saveMyFood(food) {
  const list = myFoods().filter((f) => f.name !== food.name);
  localStorage.setItem(MY_FOODS_KEY, JSON.stringify([food, ...list].slice(0, 200)));
}

/** 候補にない材料を、100gあたりの栄養を入れて追加するフォーム（AIで目安を入れることもできる） */
function newFoodForm(initialName, onAdd) {
  const vals = { energy: '', protein: '', fat: '', carbs: '', salt: '' };
  const box = h('div', { class: 'new-food' });
  const nameInput = h('input', { type: 'text', value: initialName, 'aria-label': '材料の名前' });
  const fields = LABEL_FIELDS.map(([k, label, unit]) => {
    const input = h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', 'aria-label': `${label}（${unit}）`, oninput: (e) => (vals[k] = e.target.value) });
    return [k, h('label', { class: 'field' }, h('span', { class: 'field-label' }, `${label}（${unit}）`), input), input];
  });
  const status = h('p', { class: 'muted small' });
  const fillByAi = async () => {
    status.textContent = 'AIが調べています…';
    try {
      const { estimateIngredient } = await import('../ai/features.js');
      const r = await estimateIngredient(nameInput.value.trim());
      if (!r.found) throw new Error('この名前ではわかりませんでした。別の言い方で試すか、数字を入れてください。');
      for (const [k, , input] of fields) {
        vals[k] = String(r.per100[k] ?? 0);
        input.value = vals[k];
      }
      status.textContent = 'AIの目安を入れました。パッケージに表示があれば、その数字に直してください。';
    } catch (err) {
      status.textContent = err.message || 'AIで調べられませんでした';
    }
  };
  const add = () => {
    const n = nameInput.value.trim();
    if (!n) return toast('材料の名前を入れてください');
    if (LABEL_FIELDS.every(([k]) => vals[k] === '')) return toast('100gあたりの数字を入れるか、AIで目安を入れてください');
    const food = { id: `my:${newId()}`, name: n, per100: per100FromBasic(vals) };
    saveMyFood(food);
    onAdd({ foodId: food.id, grams: 100, label: n, per100: food.per100, seasoning: false });
    toast(`${n}を材料に追加しました。量（g）を直してください`);
  };
  const open = h('button', { type: 'button', class: 'result add-food-btn', onclick: () => { open.hidden = true; form.hidden = false; } }, h('span', { class: 'result-name' }, `「${initialName}」を材料として追加`), h('span', { class: 'muted small' }, '候補にないとき'), icon('plus', 20));
  const form = h(
    'div',
    { class: 'new-food-form', hidden: true },
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, '材料の名前'), nameInput),
    h('p', { class: 'muted small' }, '100gあたりの栄養を入れます。わからないときはAIに目安を出してもらえます。'),
    aiAvailable() && h('button', { type: 'button', class: 'btn ghost block', onclick: fillByAi }, 'AIで100gあたりの目安を入れる'),
    status,
    h('div', { class: 'label-grid' }, fields.map(([, el]) => el)),
    h('button', { type: 'button', class: 'btn primary block', onclick: add }, 'この材料を追加する'),
  );
  box.append(open, form);
  return box;
}

export const SHOPS = ['セブン-イレブン', 'ローソン', 'セイコーマート', 'カップ麺'];

const LABEL_FIELDS = [
  ['energy', 'エネルギー', 'kcal'],
  ['protein', 'たんぱく質', 'g'],
  ['fat', '脂質', 'g'],
  ['carbs', '炭水化物', 'g'],
  ['salt', '食塩相当量', 'g'],
];

export function renderDishes(view, app) {
  const params = new URLSearchParams(location.hash.split('?')[1] ?? '');
  if (params.has('edit')) return renderEditor(view, app, app.dishes.find((d) => d.id === params.get('edit')));
  if (params.has('new')) return renderEditor(view, app, null, params.get('new'), params.get('shop') ?? '');

  view.append(
    h('div', { class: 'page-head' }, h('button', { type: 'button', class: 'icon-btn', 'aria-label': '戻る', onclick: () => (history.length > 1 ? history.back() : (location.hash = '#/home')) }, icon('chevronLeft')), h('h1', { class: 'page-title' }, 'マイ料理')),
    h(
      'section',
      { class: 'card' },
      h('p', { class: 'muted small' }, 'よく食べるコンビニ商品や外食、自炊の料理、お母さんのレシピを登録しておくと、記録のときに名前で呼び出せます。'),
      h('a', { class: 'btn primary block', href: '#/dishes?new=' }, '＋ 新しく登録する'),
    ),
    aiAvailable() && aiLookupCard(app),
  );

  if (app.dishes.length === 0) {
    view.append(h('section', { class: 'card' }, h('p', { class: 'muted' }, 'まだ登録がありません。')));
    return;
  }
  view.append(
    h(
      'section',
      { class: 'card' },
      h(
        'ul',
        { class: 'dish-list' },
        app.dishes.map((d) => {
          const n = toRecord(dishPerServing(d, app.foodsById));
          return h(
            'li',
            {},
            h(
              'a',
              { href: `#/dishes?edit=${d.id}` },
              h('span', { class: 'result-name' }, d.name, h('span', { class: `tag ${d.source === 'mom' ? 'mom' : 'mine'}` }, d.source === 'mom' ? '母のレシピ' : d.ai ? 'AIの目安' : d.nutrition ? '成分表示' : 'マイ料理'), d.shop && h('span', { class: 'tag menu' }, d.shop)),
              h('span', { class: 'muted small' }, `1人前 ${Math.round(n.energy)}kcal・たんぱく質 ${formatAmount('protein', n.protein)}・食塩 ${formatAmount('salt', n.salt)}`),
            ),
          );
        }),
      ),
    ),
  );
}

/** 商品名（例：モンスター ウルトラ）から、AIに栄養の目安を調べてもらって登録する */
function aiLookupCard(app) {
  const out = h('div');
  const input = h('input', { type: 'search', placeholder: '例：モンスター、じゃがりこ、ザバス', 'aria-label': '商品名', autocomplete: 'off', enterkeyhint: 'search' });
  const submit = (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    const box = productLookup(app, q, (dish) => (location.hash = `#/dishes?edit=${dish.id}`));
    out.replaceChildren(box);
    box.querySelector('button')?.click();
  };
  return h(
    'section',
    { class: 'card' },
    h('h2', {}, '商品名からAIで調べる'),
    h('p', { class: 'muted small' }, 'エナジードリンクやお菓子など、味や種類の違う市販品をAIが探して、1個あたりの栄養の目安を出します。保存すると次からはAIなしで記録できます。'),
    h('form', { class: 'add-row', onsubmit: submit }, input, h('button', { type: 'submit', class: 'btn small' }, '調べる')),
    out,
  );
}

function renderEditor(view, app, dish, initialName = '', initialShop = '') {
  const isNew = !dish;
  const state = dish
    ? structuredClone(dish)
    : { id: newId(), name: initialName, source: 'self', shop: initialShop, servings: 1, ingredients: [], seasonings: [], nutrition: { energy: '', protein: '', fat: '', carbs: '', salt: '' } };
  const wantsLabel = new URLSearchParams(location.hash.split('?')[1] ?? '').has('scan');
  // 新しく登録するときは、いちばん手軽な「AIにおまかせ」から（AIが使えないときは成分表示から）
  let mode = dish ? (state.nutrition ? 'label' : 'recipe') : wantsLabel || !aiAvailable() ? 'label' : 'ai';
  const rows = [...(state.ingredients ?? []).map((i) => ({ ...i, seasoning: false })), ...(state.seasonings ?? []).map((i) => ({ ...i, seasoning: true }))];

  const name = h('input', { type: 'text', value: state.name, placeholder: '例：からあげ弁当、母の肉じゃが', 'aria-label': '料理名', required: true });
  const preview = h('div', { class: 'nutri-card' });
  const body = h('div');

  const sourceChips = h(
    'div',
    { class: 'chips' },
    [
      ['self', '自分の料理・商品'],
      ['mom', '母のレシピ'],
    ].map(([value, label]) =>
      h('label', { class: 'chip' }, h('input', { type: 'radio', name: 'source', value, checked: state.source === value, onchange: () => (state.source = value) }), h('span', {}, label)),
    ),
  );

  // 買ったお店（記録画面の「お店から選ぶ」に出てくる）
  const shopSelect = h(
    'select',
    { 'aria-label': '買ったお店', onchange: (e) => (state.shop = e.target.value) },
    ['', ...SHOPS].map((v) => h('option', { value: v, selected: (state.shop ?? '') === v }, v || 'なし（自炊・その他）')),
  );

  const priceInput = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 100000, value: state.price ?? '', placeholder: '任意（例：550）', oninput: (e) => (state.price = e.target.value) });

  const METHODS = [
    ...(aiAvailable() ? [['ai', 'camera', '料理の写真・料理名から', 'AIが材料と栄養の目安を出します（手作りの料理・外食）']] : []),
    ['label', 'book', '商品の栄養成分表示から', 'パッケージの表示を撮るか、数字を入れます（コンビニ商品など）'],
    ['recipe', 'log', '材料を自分で入れる', '材料と量を入れて計算します（家のレシピ）'],
  ];
  const modeTabs = h('div', { class: 'method-choices', role: 'radiogroup', 'aria-label': '登録のしかた' });
  const drawTabs = () =>
    modeTabs.replaceChildren(
      ...METHODS.map(([value, ic, label, hint]) =>
        h(
          'button',
          {
            type: 'button',
            role: 'radio',
            class: 'method-choice',
            'aria-checked': String(mode === value),
            onclick: () => setMode(value),
          },
          icon(ic, 22),
          h('span', {}, h('strong', {}, label), h('small', { class: 'muted' }, hint)),
        ),
      ),
    );
  const setMode = (value) => {
    mode = value;
    drawTabs();
    drawBody();
  };
  drawTabs();

  const toPart = ({ foodId, grams, label, per100 }) => ({ foodId, grams: Number(grams) || 0, ...(label ? { label } : {}), ...(per100 ? { per100 } : {}) });
  const currentDish = () => {
    if (mode === 'label') return { nutrition: Object.fromEntries(LABEL_FIELDS.map(([k]) => [k, Number(state.nutrition?.[k]) || 0])) };
    return {
      servings: Number(state.servings) || 1,
      ingredients: rows.filter((r) => !r.seasoning).map(toPart),
      seasonings: rows.filter((r) => r.seasoning).map(toPart),
    };
  };

  const drawPreview = () => {
    const n = toRecord(dishPerServing(currentDish(), app.foodsById));
    preview.replaceChildren(
      h('span', { class: 'muted small' }, '1人前あたり'),
      h('strong', { class: 'sheet-kcal' }, `${Math.round(n.energy)} kcal`),
      h(
        'dl',
        { class: 'nutri-grid' },
        ['protein', 'fat', 'carbs', 'salt'].map((k) => h('div', {}, h('dt', {}, { protein: 'たんぱく質', fat: '脂質', carbs: '炭水化物', salt: '食塩' }[k]), h('dd', {}, formatAmount(k, n[k])))),
      ),
      costLine() ?? '',
    );
  };

  // 自炊の値段: 買い物で記録した食材の値段から、1人前の値段を計算する
  const costLine = () => {
    if (mode === 'label') return null;
    const d = currentDish();
    const all = [...d.ingredients, ...d.seasonings];
    if (all.length === 0) return null;
    const r = priceFromPurchases(all, app.prices ?? new Map(), d.servings);
    if (r.known === 0) return h('p', { class: 'muted small cost-line' }, '「買い物」に食材の値段を記録すると、1人前の値段を自動で計算します。', h('a', { href: '#/shopping' }, ' 買い物を記録 →'));
    return h(
      'div',
      { class: 'cost-line' },
      h('span', {}, `買い物の値段から：1人前 約${r.yen.toLocaleString()}円`),
      h('small', { class: 'muted' }, r.known === r.total ? 'すべての材料の値段がわかっています' : `${r.total}品中${r.known}品の値段から計算（残りは買い物に記録すると足されます）`),
      h(
        'button',
        {
          type: 'button',
          class: 'btn small ghost',
          onclick: () => {
            priceInput.value = r.yen;
            state.price = r.yen;
            toast('値段に入れました');
          },
        },
        'この値段を使う',
      ),
    );
  };

  // 栄養成分表示の写真を読み取って、数値を入れる
  const scan = { status: '', ratio: 0, busy: false, filled: [], notes: [], text: '', error: '' };
  const wantsScan = new URLSearchParams(location.hash.split('?')[1] ?? '').has('scan');
  // 撮った写真から、成分表示の部分だけを囲んでもらう（文字が大きくなって読みやすくなる）
  async function pickArea(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return null;
    const { cropPhoto } = await import('./crop.js');
    return cropPhoto(file, { title: '成分表示の部分を囲んでください', hint: '指でなぞって「栄養成分表示」の表を四角で囲むと、そこだけを大きくして読みます。' });
  }

  function scanBox() {
    const fileInput = h('input', {
      type: 'file',
      accept: 'image/*',
      class: 'visually-hidden',
      'aria-label': '栄養成分表示の写真',
      onchange: async (e) => {
        const file = await pickArea(e);
        if (!file) return;
        Object.assign(scan, { busy: true, error: '', filled: [], notes: [], status: '写真を準備しています', ratio: 0 });
        drawBody();
        try {
          const { recognizeImage } = await import('./ocr.js');
          const text = await recognizeImage(file, (status, ratio) => {
            scan.status = status;
            scan.ratio = ratio;
            const bar = body.querySelector('.scan-progress');
            if (bar) {
              bar.querySelector('span').textContent = status;
              bar.querySelector('progress').value = ratio;
            }
          }, { score: (t) => parseNutritionLabel(t).found.length, maxScore: LABEL_FIELDS.length });
          const result = parseNutritionLabel(text);
          for (const k of result.found) state.nutrition[k] = String(result.values[k]);
          Object.assign(scan, { filled: result.found, notes: result.notes, text });
          if (result.found.length === 0) scan.error = '数字を読み取れませんでした。表示に近づいて、明るい場所でまっすぐ撮り直してみてください。';
          else toast(`${result.found.length}項目を読み取りました。数字が合っているか確認してください`);
        } catch (err) {
          console.error(err);
          scan.error = err.message || '読み取りに失敗しました';
        } finally {
          scan.busy = false;
          drawBody();
          drawPreview();
        }
      },
    });
    // AI（Gemini）で読む: 曲がったペットボトルや小さな文字でも読みやすい
    const aiInput = h('input', {
      type: 'file',
      accept: 'image/*',
      class: 'visually-hidden',
      'aria-label': '栄養成分表示の写真（AI）',
      onchange: async (e) => {
        const file = await pickArea(e);
        if (!file) return;
        Object.assign(scan, { busy: true, error: '', filled: [], notes: [], text: '', status: 'AIが写真を読んでいます…（10秒ほど）', ratio: 0.3 });
        drawBody();
        try {
          const { readLabel } = await import('../ai/features.js');
          const r = await readLabel(file);
          if (!r.found) throw new Error('栄養成分表示が見つかりませんでした。表が写るように撮り直してください。');
          const keys = LABEL_FIELDS.map(([k]) => k);
          for (const k of keys) state.nutrition[k] = String(r.values[k]);
          const notes = [`AIが読み取りました（表示：${r.per_text || '単位不明'}）`];
          if (r.factor !== 1) notes.push(`「${r.per_text}」の値を、内容量 ${r.package_amount}（1個分）に直しました`);
          Object.assign(scan, { filled: keys, notes, text: '' });
          toast('読み取りました。数字が合っているか確認してください');
        } catch (err) {
          console.error(err);
          scan.error = err.message || '読み取りに失敗しました';
        } finally {
          scan.busy = false;
          drawBody();
          drawPreview();
        }
      },
    });
    const useAi = aiAvailable();
    const aiButton = h('label', { class: `btn ${useAi && !scan.busy ? 'primary' : 'ghost'} block scan-btn` }, icon('camera', 20), scan.filled.length ? 'AIで読み取り直す' : '成分表示を撮ってAIで読み取る', aiInput);
    aiButton.addEventListener('click', (e) => {
      if (aiAvailable()) return;
      e.preventDefault();
      toast('マイページでGeminiのAPIキーを登録すると使えます');
      location.hash = '#/settings';
    });
    const missing = LABEL_FIELDS.filter(([k]) => !scan.filled.includes(k)).map(([, label]) => label);
    return h(
      'div',
      { class: `scan-box ${wantsScan && !scan.text ? 'attention' : ''}` },
      useAi && !scan.busy && aiButton,
      h(
        'label',
        { class: `btn ${scan.busy ? '' : useAi ? 'ghost' : 'primary'} block scan-btn`, 'aria-disabled': String(scan.busy) },
        icon('camera', 20),
        scan.busy ? '読み取り中…' : useAi ? 'AIを使わずに読み取る（写真を送らない）' : scan.text ? '別の写真で読み取り直す' : '栄養成分表示を撮って読み取る',
        scan.busy ? null : fileInput,
      ),
      !useAi && !scan.busy && aiButton,
      scan.busy && h('div', { class: 'scan-progress' }, h('span', { class: 'small muted' }, scan.status), h('progress', { max: 1, value: scan.ratio })),
      !scan.busy && !scan.text && h('p', { class: 'muted small' }, '撮ったあと、表の部分を指でなぞって囲むと読みやすくなります。カメラで撮った写真や、ペットボトル・缶の曲がった面は「AIで読み取る」が得意です（写真はGoogleに送られます）。「AIを使わずに読み取る」はスマホの中だけで読みますが、表が大きくまっすぐ写っていないと読めないことがあります。'),
      scan.error && h('p', { class: 'scan-error small' }, scan.error),
      scan.filled.length > 0 && h('p', { class: 'scan-ok small' }, `オレンジの枠の数字を読み取りました。${missing.length ? `${missing.join('・')}は読み取れなかったので、手で入れてください。` : '念のため写真と見くらべてください。'}`),
      ...scan.notes.map((n) => h('p', { class: 'muted small' }, `※${n}`)),
      scan.text && h('details', { class: 'scan-text' }, h('summary', { class: 'small' }, '読み取った文字を見る'), h('pre', {}, scan.text)),
    );
  }

  // AIにおまかせ: 料理の写真か料理名から、材料と量・栄養の目安を出してもらい、材料の一覧に入れる
  const ai = { busy: false, error: '', note: '' };
  async function runEstimate(input) {
    Object.assign(ai, { busy: true, error: '', note: '' });
    drawBody();
    try {
      const { estimateDish } = await import('../ai/features.js');
      const r = await estimateDish(input);
      if (!r.is_food || r.ingredients.length === 0) throw new Error(input.image ? '料理が見つかりませんでした。料理が大きく写るように撮り直してください。' : 'この料理名ではわかりませんでした。別の言い方で試してください。');
      if (!name.value.trim()) name.value = r.dish_name;
      const { matchFoodStrict } = await import('./shopping.js');
      rows.length = 0;
      for (const i of r.ingredients) {
        const m = matchFoodStrict(app, i.name);
        // 成分表で見つかった材料は成分表の値（ビタミンなども計算できる）、見つからないものはAIの値を使う
        rows.push(m ? { foodId: m.foodId, grams: Math.round(i.grams), label: i.name, seasoning: !!i.seasoning } : { foodId: `my:${newId()}`, grams: Math.round(i.grams), label: `${i.name}（AIの目安）`, seasoning: !!i.seasoning, per100: per100FromBasic(i.per100) });
      }
      state.servings = 1;
      state.ai = true;
      ai.note = `AIが「${r.dish_name}」の材料を${rows.length}つ出しました。量は目安なので、違うところは直してください。${r.note ? `（${r.note}）` : ''}`;
      ai.busy = false;
      setMode('recipe');
      toast('材料と量を入れました。確認してから登録してください');
    } catch (err) {
      console.error(err);
      Object.assign(ai, { busy: false, error: err.message || 'AIで推定できませんでした' });
      drawBody();
    }
  }

  function aiBox() {
    const photo = h('input', {
      type: 'file',
      accept: 'image/*',
      class: 'visually-hidden',
      'aria-label': '料理の写真',
      onchange: (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) runEstimate({ image: file });
      },
    });
    if (ai.busy) return h('div', { class: 'ai-busy' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('span', {}, 'AIが材料と量を考えています…（10秒ほど）'));
    return h(
      'div',
      { class: 'ai-dish-box' },
      h('label', { class: 'btn primary block big-btn' }, icon('camera', 22), ' 料理の写真を撮る・選ぶ', photo),
      h('p', { class: 'divider' }, 'または'),
      h(
        'button',
        {
          type: 'button',
          class: 'btn ghost block big-btn',
          onclick: () => {
            const n = name.value.trim();
            if (!n) {
              toast('上の「料理名」に、料理の名前を入れてください');
              name.focus();
              return;
            }
            runEstimate({ name: n });
          },
        },
        '料理名からAIに聞く',
      ),
      h('p', { class: 'muted small' }, '「ハンバーグ」のように料理名を入れて押すと、一般的な作り方の1人前の材料と量が入ります。出てきた材料と量は、あとから直せます。'),
      ai.error && h('p', { class: 'scan-error small' }, ai.error),
    );
  }

  function drawBody() {
    if (mode === 'ai') {
      body.replaceChildren(aiBox());
      drawPreview();
      return;
    }
    if (mode === 'label') {
      state.nutrition ??= { energy: '', protein: '', fat: '', carbs: '', salt: '' };
      body.replaceChildren(
        scanBox(),
        h('p', { class: 'muted small' }, '写真から読み取るか、パッケージやお店の公式サイトにある「栄養成分表示（1食あたり）」の数字を入れてください。'),
        h(
          'div',
          { class: 'label-grid' },
          LABEL_FIELDS.map(([k, label, unit]) =>
            h(
              'label',
              { class: 'field' },
              h('span', { class: 'field-label' }, `${label}（${unit}）`),
              h('input', {
                type: 'number',
                inputmode: 'decimal',
                min: 0,
                step: 'any',
                class: scan.filled.includes(k) ? 'ocr-filled' : null,
                value: state.nutrition[k],
                oninput: (e) => {
                  state.nutrition[k] = e.target.value;
                  drawPreview();
                },
              }),
            ),
          ),
        ),
        h('p', { class: 'muted small' }, '「ナトリウム ○mg」しか書いていない場合は、ナトリウム(mg) × 2.54 ÷ 1000 が食塩相当量(g)です。'),
      );
    } else {
      const list = h('ul', { class: 'ingredient-list' });
      const drawRows = () => {
        list.replaceChildren(
          ...rows.map((r, i) =>
            h(
              'li',
              {},
              h('span', { class: 'ing-name' }, r.label ?? app.foodName(r.foodId)),
              h('input', {
                type: 'number',
                inputmode: 'decimal',
                min: 0,
                value: r.grams,
                'aria-label': 'グラム',
                oninput: (e) => {
                  r.grams = e.target.value;
                  drawPreview();
                },
              }),
              h('span', { class: 'muted small' }, 'g'),
              h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: r.seasoning, onchange: (e) => (r.seasoning = e.target.checked) }), '調味料'),
              h(
                'button',
                {
                  type: 'button',
                  class: 'icon-btn danger',
                  'aria-label': '材料を削除',
                  onclick: () => {
                    rows.splice(i, 1);
                    drawRows();
                    drawPreview();
                  },
                },
                icon('trash', 18),
              ),
            ),
          ),
        );
        if (rows.length === 0) list.append(h('li', { class: 'muted small' }, 'まだ材料がありません。下で検索して追加してください。'));
      };
      const q = h('input', { type: 'search', placeholder: '材料を検索（例：豚肉、しょうゆ）', 'aria-label': '材料を検索', autocomplete: 'off' });
      const hits = h('div', { class: 'results compact' });
      const addRow = (row) => {
        rows.push(row);
        q.value = '';
        hits.replaceChildren();
        drawRows();
        drawPreview();
      };
      q.addEventListener('input', () => {
        const text = q.value.trim();
        const found = text ? search(app.index, q.value, 12).filter((r) => r.type !== 'dish') : [];
        const mine = text ? myFoods().filter((f) => f.name.includes(text)) : [];
        hits.replaceChildren(
          ...mine.map((f) =>
            h(
              'button',
              { type: 'button', class: 'result', onclick: () => addRow({ foodId: f.id, grams: 100, label: f.name, per100: f.per100, seasoning: false }) },
              h('span', { class: 'result-name' }, f.name, h('span', { class: 'tag mine' }, '自分で追加')),
              h('span', { class: 'muted small' }, '100g で追加'),
              icon('plus', 20),
            ),
          ),
          ...found.map((r) => {
            const foodId = r.item.id;
            const label = r.type === 'common' ? r.item.name : displayName(r.item.n);
            const grams = r.type === 'common' ? r.item.grams : 100;
            return h(
              'button',
              {
                type: 'button',
                class: 'result',
                onclick: () => addRow({ foodId, grams, label, seasoning: r.type === 'common' ? r.item.role === 'seasoning' : foodId.startsWith('17') }),
              },
              h('span', { class: 'result-name' }, label),
              h('span', { class: 'muted small' }, `${grams}g で追加`),
              icon('plus', 20),
            );
          }),
          text && newFoodForm(text, addRow),
        );
      });
      drawRows();
      body.replaceChildren(
        h(
          'label',
          { class: 'field inline' },
          h('span', { class: 'field-label' }, '何人分のレシピ？'),
          h('input', {
            type: 'number',
            min: 1,
            max: 20,
            value: state.servings ?? 1,
            oninput: (e) => {
              state.servings = e.target.value;
              drawPreview();
            },
          }),
          h('span', {}, '人分'),
        ),
        h('h3', {}, '材料と調味料'),
        ai.note && h('p', { class: 'ai-note small' }, ai.note),
        list,
        h('p', { class: 'muted small' }, '材料を追加：名前を入れて、出てきた候補を押してください。候補にないときは「材料として追加」で自分で登録できます。'),
        h('div', { class: 'search-box' }, icon('search', 20), q),
        hits,
      );
    }
    drawPreview();
  }

  const save = async () => {
    const trimmed = name.value.trim();
    if (!trimmed) {
      toast('料理名を入れてください');
      name.focus();
      return;
    }
    const data = currentDish();
    if (mode !== 'label' && data.ingredients.length + data.seasonings.length === 0) {
      toast(mode === 'ai' ? '写真か料理名からAIに材料を出してもらうか、材料を追加してください' : '材料を1つ以上追加してください');
      return;
    }
    // 成分表示から登録したときは、AIの目安の印を外す（材料からのときはAIの材料が残っていれば残す）
    if (mode === 'label') delete state.ai;
    else if (ai.note || rows.some((r) => r.per100 && String(r.label ?? '').includes('AIの目安'))) state.ai = true;
    const saved = { id: state.id, name: trimmed, source: state.source, shop: state.shop || undefined, price: state.price === '' || state.price == null ? undefined : Math.round(Number(state.price)), role: state.role ?? 'set', aliases: state.aliases ?? [], note: state.note ?? '', updatedAt: Date.now(), ...keepExtras(state), ...data };
    await store.saveDish(saved);
    await app.loadDishes();
    toast(`${trimmed}を${isNew ? '登録' : '更新'}しました`);
    location.hash = '#/dishes';
  };

  const remove = async () => {
    if (!window.confirm(`${state.name}を削除しますか？`)) return;
    await store.deleteDish(state.id);
    await app.loadDishes();
    toast('削除しました');
    location.hash = '#/dishes';
  };

  view.append(
    h('div', { class: 'page-head' }, h('a', { class: 'icon-btn', href: '#/dishes', 'aria-label': 'マイ料理に戻る' }, icon('chevronLeft')), h('h1', { class: 'page-title' }, isNew ? 'マイ料理を登録' : 'マイ料理を編集')),
    // ① 登録のしかた → ② 入力（手で入れるところはここにまとめる） → ③ 確認して登録
    h('section', { class: 'card' }, h('h2', { class: 'step-title' }, h('span', { class: 'step-num' }, '1'), '登録のしかたを選ぶ'), modeTabs),
    h(
      'section',
      { class: 'card form-card input-area' },
      h('h2', { class: 'step-title' }, h('span', { class: 'step-num' }, '2'), '入力する'),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, '料理名'), name),
      body,
      h(
        'details',
        { class: 'more-settings' },
        h('summary', {}, 'くわしい設定（なくても大丈夫）'),
        h('fieldset', { class: 'field' }, h('legend', { class: 'field-label' }, '種類'), sourceChips),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, '買ったお店・ジャンル'), shopSelect),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, '値段（1人前・円）'), priceInput, h('small', { class: 'hint' }, '空のままなら、買い物で記録した食材の値段から自動で計算します')),
      ),
    ),
    h(
      'section',
      { class: 'card' },
      h('h2', { class: 'step-title' }, h('span', { class: 'step-num' }, '3'), '確認して登録する'),
      preview,
      h('button', { type: 'button', class: 'btn primary block big-btn', onclick: save }, isNew ? '登録する' : '保存する'),
      !isNew && h('button', { type: 'button', class: 'btn danger-text', onclick: remove }, 'この料理を削除'),
    ),
  );
  drawBody();
  if (isNew && !initialName) name.focus();
}
