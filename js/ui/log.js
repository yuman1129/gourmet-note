// 記録画面: 食べたものを文章で入力すると候補に結びつけ、量を決めて記録する
import { newId, store } from '../db/store.js';
import { addDays, dishPerServing, entryVector, scale, toRecord } from '../domain/calc.js';
import { formatAmount } from '../domain/nutrients.js';
import { parseMealText, portionMultiplier, splitItems } from '../domain/parse.js';
import { displayName, normalize, search } from '../domain/search.js';
import { ingredientPrice, priceFromPurchases } from '../domain/shopping.js';
import { clear, h, openSheet, toast } from './dom.js';
import { icon } from './icons.js';
import { MEALS, dateNav, defaultTime, mealForHour } from './components.js';
import { aiAvailable } from '../ai/gemini.js';
import { productLookup } from './ai-product.js';
import { chainLookup, isEatOutDish } from './ai-chain.js';

const ESTIMATE_NOTE = '「〜風」は成分表から計算した目安です。正確に記録したいときは、パッケージの栄養成分表示から登録してください。';

// 記録画面の「お店・ジャンルから選ぶ」
const SHOP_GROUPS = [
  { label: '飲み物', water: true, common: (c) => c.role === 'drink' || c.id === '13003' || c.id === '04052', match: (d) => d.category === '飲み物' || d.id === 'menu:cola-m', note: '水やお茶も記録すると、ホームで1日の水分量がわかります。' },
  { label: 'お菓子', common: (c) => c.role === 'snack', match: (d) => d.category === 'お菓子' || d.id === 'menu:melonpan' },
  { label: 'セブン-イレブン', shop: 'セブン-イレブン', match: (d) => d.shop === 'セブン-イレブン', note: ESTIMATE_NOTE },
  { label: 'ローソン', shop: 'ローソン', match: (d) => d.shop === 'ローソン', note: ESTIMATE_NOTE },
  { label: 'セイコーマート', shop: 'セイコーマート', match: (d) => d.shop === 'セイコーマート', note: ESTIMATE_NOTE },
  { label: 'コンビニ共通', match: (d) => d.category === 'コンビニ' && !d.shop, note: ESTIMATE_NOTE },
  { label: 'カップ麺', shop: 'カップ麺', match: (d) => d.category === 'カップ麺', note: '商品名（カップヌードル、どん兵衛、ペヤングなど）で検索しても出てきます。値は成分表の「即席カップめん」から計算した目安です。' },
  { label: 'ファストフード', match: (d) => d.category === 'ファストフード', note: ESTIMATE_NOTE },
  { label: '外食', match: (d) => d.category === '外食', note: ESTIMATE_NOTE },
];
const MY_GROUP = { label: 'マイ料理' };
// 外食で出すお店のグループ（コンビニ・ファストフード・外食メニュー）
const OUT_GROUPS = SHOP_GROUPS.filter((g) => !['飲み物', 'お菓子'].includes(g.label));
// 家（自炊）で出すグループ
const HOME_GROUPS = SHOP_GROUPS.filter((g) => ['お菓子'].includes(g.label));

/** 外食（お店で食べた・買った）の料理か */
function isOutChoice(app, choice) {
  if (choice.kind !== 'dish') return false;
  const d = app.dishesById.get(choice.id);
  return isEatOutDish(d) || !!d?.shop || ['コンビニ', 'カップ麺'].includes(d?.category);
}

// 「水」と入れたときは、水の記録（エネルギー0・水分量に入る）にする
const WATER_WORDS = ['水', 'お水', 'みず', 'ミネラルウォーター', '水道水', '白湯', 'さゆ', '炭酸水', '天然水'].map(normalize);
const WATER_CHOICE = { kind: 'water', source: 'water', id: 'water', name: '水', sub: 'エネルギー 0kcal・水分に入ります', drink: true };
const isWaterQuery = (q) => WATER_WORDS.includes(normalize(q));
const ML_PRESETS = [200, 350, 500, 1000];

// 飲み物の一覧の分け方
const DRINK_GROUPS = ['お茶・水', 'ジュース', '牛乳・豆乳・ヨーグルト', '炭酸・スポーツドリンク', 'コーヒー・紅茶・エナジー', 'お酒'];
function drinkGroup(app, choice) {
  const item = choice.kind === 'dish' ? app.dishesById.get(choice.id) : app.common.find((c) => c.id === choice.id && c.name === choice.name);
  const name = choice.name;
  if (item?.extras?.alcohol) return 'お酒';
  if (/エナジー|コーヒー|紅茶|ココア/.test(name) && !/牛乳/.test(name)) return 'コーヒー・紅茶・エナジー';
  if (/^(13|04)/.test(choice.id) && choice.kind !== 'dish') return '牛乳・豆乳・ヨーグルト';
  if (/ジュース|ネクター/.test(name)) return 'ジュース';
  if (/炭酸|コーラ|サイダー|スポーツ|ソーダ/.test(name)) return '炭酸・スポーツドリンク';
  return 'お茶・水';
}

// 記録画面の「料理のジャンルから選ぶ」（主食・主菜・副菜・汁物の順に並べる）
const ROLE_ORDER = { onedish: 0, main: 1, side: 2, soup: 3, staple: 4 };
const GENRE_GROUPS = ['和食', '洋食', '中華', 'イタリアン', 'フレンチ', 'からだづくり'].map((genre) => ({
  label: genre,
  genre,
  note: '1人前の量と栄養は、成分表から計算した目安です。量は記録するときに変えられます。',
}));

export async function renderLog(view, app) {
  const rerender = () => renderLog(clear(view), app);
  let meal = sessionStorage.getItem('meal') ?? mealForHour(new Date().getHours());
  sessionStorage.removeItem('meal');

  view.append(dateNav(app, rerender));

  // 食事区分のタブ
  const tabs = h(
    'div',
    { class: 'segmented', role: 'tablist', 'aria-label': '食事の区分' },
    MEALS.map((m) =>
      h(
        'button',
        {
          type: 'button',
          role: 'tab',
          'aria-selected': String(m.key === meal),
          onclick: (e) => {
            meal = m.key;
            for (const b of tabs.children) b.setAttribute('aria-selected', String(b === e.currentTarget));
            refreshEntries();
          },
        },
        m.label,
      ),
    ),
  );
  view.append(tabs);

  // 食べ物と飲み物の切り替え
  let kind = sessionStorage.getItem('logKind') === 'drink' ? 'drink' : 'food';
  const KIND_TEXT = {
    food: { title: '何を食べましたか？', placeholder: '例：ごはん、みそ汁、からあげ2個', hint: '「、」で区切ると、まとめて入力できます。「大盛り」「2個」などの量も読み取ります。' },
    out: { title: 'お店で何を食べましたか？', placeholder: '例：牛丼、醤油ラーメン、ビッグマック', hint: 'メニュー名で探せます。チェーン店なら、下の「チェーン店をAIで調べる」で1食分の値段とカロリーの目安が出ます。' },
    drink: { title: '何を飲みましたか？', placeholder: '例：水 300ml、コーラ 500ml', hint: '量は「500ml」「350cc」「1.5L」のように書けます。ペットボトルの大きさに合わせて入れてください。' },
  };
  const kindTabs = h(
    'div',
    { class: 'segmented two kind-tabs', role: 'tablist', 'aria-label': '食べ物と飲み物' },
    [
      ['food', '食べ物'],
      ['drink', '飲み物'],
    ].map(([value, label]) =>
      h(
        'button',
        {
          type: 'button',
          role: 'tab',
          'aria-selected': String(value === kind),
          onclick: (e) => {
            kind = value;
            sessionStorage.setItem('logKind', kind);
            for (const b of kindTabs.children) b.setAttribute('aria-selected', String(b === e.currentTarget));
            applyKind();
            input.value = '';
            update();
          },
        },
        label,
      ),
    ),
  );

  // 家で作った（自炊）か、外食・お店か
  let place = sessionStorage.getItem('logPlace') === 'out' ? 'out' : 'home';
  const placeTabs = h(
    'div',
    { class: 'segmented two place-tabs', role: 'tablist', 'aria-label': '自炊と外食' },
    [
      ['home', '家で作った（自炊）'],
      ['out', '外食・お店'],
    ].map(([value, label]) =>
      h(
        'button',
        {
          type: 'button',
          role: 'tab',
          'aria-selected': String(value === place),
          onclick: (e) => {
            place = value;
            sessionStorage.setItem('logPlace', place);
            for (const b of placeTabs.children) b.setAttribute('aria-selected', String(b === e.currentTarget));
            applyKind();
            input.value = '';
            update();
          },
        },
        label,
      ),
    ),
  );

  // 入力欄
  const input = h('input', { type: 'search', 'aria-label': '食べたもの・飲んだものを入力', autocomplete: 'off', enterkeyhint: 'done' });
  const results = h('div', { class: 'results', 'aria-live': 'polite' });
  const title = h('h2', {});
  const hint = h('p', { class: 'muted small' });
  // AI（Gemini）で料理の写真から推測する
  const photoInput = h('input', { type: 'file', accept: 'image/*', class: 'visually-hidden', 'aria-label': '料理の写真', onchange: (e) => guessFromPhoto(e.target.files?.[0]) });
  const aiButton = h('label', { class: 'btn ghost block ai-photo-btn' }, icon('camera', 18), ' 料理の写真からAIで推測', photoInput);
  aiButton.addEventListener('click', (e) => {
    if (aiAvailable()) return;
    e.preventDefault();
    toast('マイページでGeminiのAPIキーを登録すると使えます');
    location.hash = '#/settings';
  });
  async function guessFromPhoto(file) {
    if (!file) return;
    photoInput.value = '';
    results.replaceChildren(h('div', { class: 'ai-busy' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('span', {}, 'AIが写真を見ています…（10秒ほど）')));
    try {
      const { guessMeal } = await import('../ai/features.js');
      const r = await guessMeal(file);
      if (!r.is_food || r.items.length === 0) {
        results.replaceChildren(h('p', { class: 'scan-error small' }, '食べ物が見つかりませんでした。料理が大きく写るように撮り直してください。'));
        return;
      }
      const text = r.items.map((i) => `${i.name} ${Math.round(i.grams)}g`).join('、');
      input.value = text;
      const conf = { high: '自信あり', medium: 'たぶん', low: '自信なし' }[r.confidence] ?? '';
      showBatch(
        text,
        h(
          'div',
          { class: 'ai-result' },
          h('p', {}, h('strong', {}, `AIの推測：${r.dish_name}`), conf && h('span', { class: `tag ${r.confidence === 'high' ? 'mine' : 'menu'}` }, conf)),
          r.note && h('p', { class: 'muted small' }, r.note),
          h('p', { class: 'muted small' }, '量は写真からの推測です。違うときは候補や量（入力欄の「150g」など）を直してください。'),
          h('a', { class: 'not-found', href: `#/dishes?new=${encodeURIComponent(r.dish_name)}` }, `「${r.dish_name}」をマイ料理として登録する →`),
        ),
      );
    } catch (err) {
      console.error(err);
      results.replaceChildren(h('p', { class: 'scan-error small' }, err.message || 'AIの読み取りに失敗しました'));
    }
  }

  const applyKind = () => {
    const text = KIND_TEXT[kind === 'food' && place === 'out' ? 'out' : kind];
    aiButton.hidden = kind !== 'food' || place === 'out';
    placeTabs.hidden = kind !== 'food';
    title.textContent = text.title;
    hint.textContent = text.hint;
    input.placeholder = text.placeholder;
  };
  applyKind();
  view.append(
    h(
      'section',
      { class: 'card' },
      kindTabs,
      placeTabs,
      title,
      hint,
      h('div', { class: 'search-box' }, icon('search', 20), input),
      aiButton,
      results,
    ),
  );

  const addLog = async (choice, amount, extra = {}) => {
    const log =
      choice.kind === 'water'
        ? { ref: { type: 'water' }, ml: amount.ml }
        : choice.kind === 'dish'
          ? { ref: { type: 'dish', id: choice.id }, servings: amount.servings }
          : { ref: { type: 'food', id: choice.id }, grams: amount.grams, label: choice.name };
    const eatenAt = extra.eatenAt || defaultTime(app, meal);
    // 値段: 入力した金額は「実際」、入れなかったときは目安を入れて「目安」とする
    const est = extra.price == null ? priceEstimate(app, choice, amount) : null;
    const price = extra.price ?? est?.yen ?? null;
    const priceSource = extra.price != null ? (extra.priceSource ?? 'actual') : 'estimate';
    // 食べ物は「自炊」か「外食」かを残す（お店の料理を選んだときは、タブに関係なく外食）
    const where = choice.kind === 'water' || isDrinkChoice(app, choice) ? {} : { place: isOutChoice(app, choice) ? 'out' : place };
    await store.addLog({ id: newId(), date: app.date, meal, createdAt: Date.now(), eatenAt, ...(price != null ? { price, priceSource } : {}), ...where, ...log });
  };

  const afterAdd = (message) => {
    toast(message);
    input.value = '';
    update();
    refreshEntries();
  };

  const openAmount = (choice) =>
    (choice.kind === 'water' ? waterSheet : amountSheet)(app, choice, defaultTime(app, meal), async (amount, extra) => {
      await addLog(choice, amount, extra);
      afterAdd(choice.kind === 'water' ? `水 ${amount.ml}mL を記録しました` : `${choice.name}を記録しました`);
    });

  const resultRow = (choice) =>
    h(
      'button',
      { type: 'button', class: 'result', onclick: () => openAmount(choice) },
      h('span', { class: 'result-name' }, choice.name, choice.tag && h('span', { class: `tag ${choice.tagClass ?? ''}` }, choice.tag)),
      h('span', { class: 'muted small' }, choice.sub),
      icon('plus', 20),
    );

  const notFound = (q) =>
    h('a', { class: 'not-found', href: `#/dishes?new=${encodeURIComponent(q)}&scan=1` }, `「${q}」が見つからない？ 成分表示の写真から登録 →`);
  // 商品名（銘柄・味）で探したいときは、AIで市販品を調べてマイ料理に保存する
  const aiLookup = (q) => (aiAvailable() && q.trim().length >= 2 ? productLookup(app, q, (dish) => openAmount(toChoice(app, { type: 'dish', item: dish }))) : '');

  // 外食で探しているときは、チェーン店のメニューとしてAIで調べられるようにする
  const outLookup = (q) => (kind === 'food' && place === 'out' && aiAvailable() ? chainLookup(app, (dish) => openAmount(toChoice(app, { type: 'dish', item: dish })), { menu: q }) : '');

  // 検索語が空のときは「よく食べるもの」を出す
  const recentAll = await recentChoices(app, 20);
  const recentFood = recentAll.filter((c) => !isDrinkChoice(app, c));
  const recent = recentFood.filter((c) => c.place !== 'out').slice(0, 6);
  const recentOut = recentFood.filter((c) => c.place === 'out').slice(0, 6);
  function showSuggestions() {
    if (kind === 'drink') return showDrinks();
    if (place === 'out') return showEatOut();
    const list = recent.length ? recent : app.common.slice(0, 6).map((c) => toChoice(app, { type: 'common', item: c }));
    const groupChips = h(
      'div',
      { class: 'quick-chips' },
      HOME_GROUPS.map((g) => h('button', { type: 'button', class: 'chip-btn', onclick: () => showGroup(g) }, g.label)),
      h('button', { type: 'button', class: 'chip-btn', onclick: () => showGroup(MY_GROUP) }, 'マイ料理'),
      h('a', { class: 'chip-btn outline', href: '#/dishes?new=&scan=1' }, icon('camera', 16), ' 成分表示を撮って登録'),
      h('a', { class: 'chip-btn outline', href: '#/shopping' }, icon('cart', 16), ' 買い物を記録'),
    );
    const genreChips = h(
      'div',
      { class: 'quick-chips' },
      GENRE_GROUPS.map((g) => h('button', { type: 'button', class: 'chip-btn', onclick: () => showGroup(g) }, g.label)),
    );
    results.replaceChildren(
      h('p', { class: 'results-head' }, recent.length ? 'よく食べるもの' : 'よく使われる食品'),
      ...list.map(resultRow),
      h('p', { class: 'results-head' }, '料理のジャンルから選ぶ'),
      genreChips,
      h('p', { class: 'results-head' }, 'マイ料理・お菓子から選ぶ'),
      groupChips,
    );
  }

  // 外食のときの候補: よく行くお店のメニュー＋チェーン店をAIで調べる＋お店から選ぶ
  function showEatOut() {
    const myShops = [...new Set(app.dishes.filter((d) => d.shop && isEatOutDish(d)).map((d) => d.shop))];
    const shopChips = h(
      'div',
      { class: 'quick-chips' },
      myShops.map((shop) => h('button', { type: 'button', class: 'chip-btn selected-soft', onclick: () => showGroup({ label: shop, shop, match: () => false }) }, shop)),
      OUT_GROUPS.map((g) => h('button', { type: 'button', class: 'chip-btn', onclick: () => showGroup(g) }, g.label)),
    );
    results.replaceChildren(
      ...(recentOut.length ? [h('p', { class: 'results-head' }, 'よく食べる外食'), ...recentOut.map(resultRow)] : []),
      chainLookup(app, (dish) => openAmount(toChoice(app, { type: 'dish', item: dish }))),
      h('p', { class: 'results-head' }, 'お店から選ぶ'),
      shopChips,
    );
  }

  // 飲み物のときの候補: 水（量を選ぶ）＋最近飲んだもの＋飲み物の一覧
  function showDrinks() {
    const recentDrinks = recentAll.filter((c) => isDrinkChoice(app, c)).slice(0, 4);
    const drinks = [
      ...app.common.filter((c) => c.role === 'drink' || ['13003', '04052'].includes(c.id)).map((c) => toChoice(app, { type: 'common', item: c })),
      ...app.menu.filter((d) => d.category === '飲み物' || d.volumeMl).map((d) => toChoice(app, { type: 'dish', item: d })),
    ];
    const seen = new Set(recentDrinks.map((c) => `${c.id}|${c.name}`));
    results.replaceChildren(
      waterRow(true),
      ...(recentDrinks.length ? [h('p', { class: 'results-head' }, 'よく飲むもの'), ...recentDrinks.map(resultRow)] : []),
      h('p', { class: 'results-head' }, '飲み物の一覧'),
      ...DRINK_GROUPS.map((g) => {
        const list = drinks.filter((c) => !seen.has(`${c.id}|${c.name}`) && drinkGroup(app, c) === g);
        return list.length ? h('details', { class: 'drink-group' }, h('summary', {}, g, h('span', { class: 'muted small' }, ` ${list.length}品`)), ...list.map(resultRow)) : null;
      }),
      h('p', { class: 'muted small' }, 'お茶やジュースも水分量に入ります。甘い飲み物の糖質・カフェイン・アルコールは、ホームの「からだへの負担」で確認できます。'),
    );
  }

  // 水はワンタップで記録する（量は自由に入れられる）
  function waterRow(custom = false) {
    const add = async (ml) => {
      await store.addLog({ id: newId(), date: app.date, meal, createdAt: Date.now(), eatenAt: defaultTime(app, meal), ref: { type: 'water' }, ml });
      toast(`水 ${ml}mL を記録しました`);
      refreshEntries();
    };
    return h(
      'div',
      { class: 'water-row' },
      h('span', { class: 'result-name' }, '水'),
      h('button', { type: 'button', class: 'btn small ghost', onclick: () => add(200) }, '＋コップ1杯 200mL'),
      h('button', { type: 'button', class: 'btn small ghost', onclick: () => add(500) }, '＋1本 500mL'),
      custom && h('button', { type: 'button', class: 'btn small ghost', onclick: () => openAmount(WATER_CHOICE) }, '量を入れる'),
    );
  }

  // お店やジャンルごとの一覧（外食メニュー＋そのお店で登録したマイ料理）
  function showGroup(group) {
    const mine = app.dishes.filter((d) => (group === MY_GROUP ? true : d.shop === group.shop && group.shop));
    const menu =
      group === MY_GROUP
        ? []
        : group.genre
          ? app.genreDishes.filter((d) => d.genres.includes(group.genre)).sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role])
          : app.menu.filter(group.match);
    const choices = [
      ...(group.common ? app.common.filter(group.common).map((c) => toChoice(app, { type: 'common', item: c })) : []),
      ...[...mine, ...menu].map((d) => toChoice(app, { type: 'dish', item: d })),
    ];
    const registerHref = `#/dishes?new=&scan=1${group.shop ? `&shop=${encodeURIComponent(group.shop)}` : ''}`;
    results.replaceChildren(
      h('button', { type: 'button', class: 'back-link', onclick: showSuggestions }, icon('chevronLeft', 18), group.label),
      group.water && waterRow(),
      ...(choices.length ? choices.map(resultRow) : [h('p', { class: 'muted' }, 'まだ登録した料理がありません。')]),
      group.note && h('p', { class: 'muted small' }, group.note),
      h('a', { class: 'not-found', href: registerHref }, group.shop ? `${group.shop}の商品を成分表示の写真から登録 →` : '＋ 成分表示の写真などから登録する →'),
    );
  }

  function showSearch(q) {
    let hits = search(app.index, q, 40).map((hit) => toChoice(app, hit));
    if (kind === 'drink') hits = hits.filter((c) => isDrinkChoice(app, c));
    if (isWaterQuery(q) || (kind === 'drink' && normalize('水').startsWith(normalize(q)))) hits.unshift(WATER_CHOICE);
    if (hits.length === 0) {
      results.replaceChildren(h('p', { class: 'muted' }, '見つかりませんでした。ひらがなや別の言い方でも試してみてください。'), outLookup(q), aiLookup(q), notFound(q));
      return;
    }
    // マイ料理・外食・よく食べる食品と、成分表の食品を分けて見せる
    let top = hits.filter((c) => c.source !== 'food');
    const raw = hits.filter((c) => c.source === 'food');
    // 外食のときは、お店の料理を先に出す
    if (kind === 'food' && place === 'out') top = [...top.filter((c) => isOutChoice(app, c)), ...top.filter((c) => !isOutChoice(app, c))];
    results.replaceChildren(
      ...(top.length ? [h('p', { class: 'results-head' }, '候補'), ...top.map(resultRow)] : []),
      outLookup(q),
      aiLookup(q),
      ...(raw.length ? [h('p', { class: 'results-head' }, '食品成分表から'), ...raw.slice(0, 15).map(resultRow)] : []),
      notFound(q),
    );
  }

  // まとめて入力: それぞれの品目を一番近い候補に結びつけて、確認してから記録する
  function showBatch(text, header = null) {
    const rows = parseMealText(text).map((p) => {
      let options = search(app.index, p.query, 12).map((hit) => toChoice(app, hit));
      // 見つからないときは「鶏の唐揚げ」→「唐揚げ」「鶏」のように分けて探す
      if (options.length === 0) {
        for (const part of p.query.split(/[のと・]/).filter((x) => x.length > 1).reverse()) {
          options = search(app.index, part, 12).map((hit) => toChoice(app, hit));
          if (options.length) break;
        }
      }
      // 飲み物のときや「500ml」と書いたときは、飲み物の候補を先に出す
      if (kind === 'drink' || p.ml) options = [...options.filter((c) => isDrinkChoice(app, c)), ...options.filter((c) => !isDrinkChoice(app, c))];
      options = options.slice(0, 6);
      if (isWaterQuery(p.query)) options.unshift(WATER_CHOICE);
      return { ...p, options, selected: options.length ? 0 : -1 };
    });
    const list = h('ul', { class: 'batch' });
    const submit = h('button', { type: 'button', class: 'btn primary block' });

    const draw = () => {
      let kcal = 0;
      list.replaceChildren(
        ...rows.map((r) => {
          const choice = r.options[r.selected];
          const amount = choice ? amountFromText(choice, r, app) : null;
          const energy = choice ? nutritionOf(app, choice, amount).energy : 0;
          kcal += energy;
          const select = h(
            'select',
            {
              'aria-label': `${r.raw}の候補`,
              onchange: (e) => {
                r.selected = Number(e.target.value);
                draw();
              },
            },
            r.options.map((o, i) => h('option', { value: i, selected: i === r.selected }, o.name)),
            h('option', { value: -1, selected: r.selected === -1 }, '記録しない'),
          );
          return h(
            'li',
            { class: choice ? '' : 'unmatched' },
            h('span', { class: 'batch-raw' }, r.raw),
            h(
              'div',
              { class: 'batch-match' },
              r.options.length ? select : h('span', { class: 'muted small' }, '見つかりませんでした'),
              choice ? h('span', { class: 'muted small' }, `${amountLabel(choice, amount)}・${Math.round(energy)}kcal`) : notFound(r.query),
            ),
          );
        }),
      );
      const count = rows.filter((r) => r.selected >= 0).length;
      submit.textContent = `${count}品を記録する（約${Math.round(kcal)}kcal）`;
      submit.disabled = count === 0;
    };
    submit.addEventListener('click', async () => {
      const chosen = rows.filter((r) => r.selected >= 0);
      for (const r of chosen) await addLog(r.options[r.selected], amountFromText(r.options[r.selected], r, app));
      afterAdd(`${chosen.length}品を記録しました`);
    });
    draw();
    results.replaceChildren(header ?? '', h('p', { class: 'results-head' }, 'この内容で記録しますか？ 違うときは候補を選び直せます'), list, submit);
  }

  let timer;
  function update() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const text = input.value.trim();
      if (!text) return showSuggestions();
      if (splitItems(text).length > 1) return showBatch(text);
      const [p] = parseMealText(text);
      return showSearch(p?.query ?? text);
    }, 150);
  }
  input.addEventListener('input', update);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const text = input.value.trim();
      if (text) showBatch(text);
    }
  });
  showSuggestions();

  // この食事の記録一覧
  const entriesBox = h('section', { class: 'card' });
  view.append(entriesBox);
  // 買い物の記録は、食事の記録が終わったあとに（入力するところを上にまとめるため、いちばん下へ）
  view.append(h('a', { class: 'shop-link', href: '#/shopping' }, icon('cart', 18), h('span', {}, '買い物を記録する'), h('small', { class: 'muted' }, '買った食材の値段から、自炊の食費を計算します')));

  async function refreshEntries() {
    const entries = (await store.logsByDate(app.date)).filter((e) => e.meal === meal).sort((a, b) => (a.eatenAt ?? '').localeCompare(b.eatenAt ?? '') || a.createdAt - b.createdAt);
    const label = MEALS.find((m) => m.key === meal).label;
    clear(entriesBox).append(h('h2', {}, `${label}に記録したもの`));
    if (entries.length === 0) {
      entriesBox.append(h('p', { class: 'muted' }, 'まだありません。'));
      return;
    }
    let kcalSum = 0;
    let yenSum = 0;
    const list = h('ul', { class: 'entries' });
    for (const e of entries) {
      const n = toRecord(entryVector(e, app.foodsById, app.dishesById));
      kcalSum += n.energy;
      yenSum += e.price ?? 0;
      list.append(
        h(
          'li',
          {},
          h(
            'button',
            { type: 'button', class: 'entry-main', 'aria-label': `${app.entryName(e)}の時間と値段を変える`, onclick: () => editEntrySheet(app, e, refreshEntries) },
            h('span', {}, app.entryName(e), e.place && h('span', { class: `tag place-${e.place}` }, e.place === 'out' ? '外食' : '自炊')),
            h('small', { class: 'muted' }, e.ml ? ` ${e.ml}mL` : e.grams ? ` ${Math.round(e.grams)}${app.isDrink(e.ref.id) ? 'mL' : 'g'}` : ` ${e.servings}人前`),
            h('small', { class: 'entry-meta' }, `${e.eatenAt ?? '時間なし'}${e.price != null ? `・${e.priceSource === 'estimate' ? '約' : ''}${e.price.toLocaleString()}円${e.priceSource === 'estimate' ? '（目安）' : ''}` : ''}`),
          ),
          h('span', { class: 'kcal' }, `${Math.round(n.energy)}kcal`),
          h(
            'button',
            {
              class: 'icon-btn danger',
              type: 'button',
              'aria-label': `${app.entryName(e)}を削除`,
              onclick: async () => {
                await store.deleteLog(e.id);
                toast('削除しました');
                refreshEntries();
              },
            },
            icon('trash', 18),
          ),
        ),
      );
    }
    entriesBox.append(
      list,
      h('p', { class: 'total' }, `合計 ${Math.round(kcalSum)} kcal${yenSum ? `・${yenSum.toLocaleString()}円` : ''}`),
      h('p', { class: 'muted small' }, '名前を押すと、食べた時間と値段を変えられます。「目安」の値段は、実際に払った金額に直すと食費が正確になります。'),
    );
  }
  refreshEntries();
}

/** 検索結果を、画面で扱う「選択肢」の形にそろえる */
function toChoice(app, hit) {
  if (hit.type === 'dish') {
    const d = hit.item;
    const kcal = Math.round(dishPerServing(d, app.foodsById)[0]);
    const tag = d.category ? d.shop ?? d.category : d.source === 'mom' ? '母のレシピ' : d.ai ? (d.shop ? `${d.shop}・AIの目安` : 'AIの目安') : d.shop ?? 'マイ料理';
    const price = d.price ? `・約${d.price.toLocaleString()}円` : '';
    return { kind: 'dish', source: 'dish', id: d.id, name: d.name, tag, tagClass: d.category ? 'menu' : 'mine', estimated: !!d.category, sub: `1人前 ${kcal}kcal${isEatOutDish(d) ? price : ''}` };
  }
  if (hit.type === 'common') {
    const c = hit.item;
    const kcal = Math.round((app.foodsById.get(c.id).v[0] * c.grams) / 100);
    return { kind: 'food', source: 'common', id: c.id, name: c.name, portion: c.portion, grams: c.grams, sub: `${c.portion}（${c.grams}g）${kcal}kcal` };
  }
  const f = hit.item;
  return { kind: 'food', source: 'food', id: f.id, name: displayName(f.n), portion: null, grams: 100, sub: `100gあたり ${f.v[0] ?? '—'}kcal` };
}

/** 飲み物として扱う選択肢か（水分量に入るもの） */
function isDrinkChoice(app, choice) {
  if (choice.kind === 'water') return true;
  if (choice.kind === 'dish') {
    const d = app.dishesById.get(choice.id);
    return !!(d?.volumeMl || d?.category === '飲み物');
  }
  return app.isDrink(choice.id);
}

/** まとめて入力の量（「2個」「大盛り」「45g」「500ml」）を、記録する量に変換する */
function amountFromText(choice, parsed, app) {
  if (choice.kind === 'water') return { ml: parsed.ml ?? parsed.grams ?? Math.round(200 * parsed.multiplier) };
  if (choice.kind === 'dish') {
    const vol = app?.dishesById.get(choice.id)?.volumeMl;
    return { servings: parsed.ml && vol ? Math.round((parsed.ml / vol) * 100) / 100 : parsed.multiplier };
  }
  return { grams: parsed.grams ?? Math.round(choice.grams * portionMultiplier(parsed, choice.portion)) };
}

function amountLabel(choice, amount) {
  if (choice.kind === 'water') return `${amount.ml}mL`;
  if (choice.kind === 'dish') return `${amount.servings}人前`;
  if (choice.portion) {
    const times = amount.grams / choice.grams;
    return Number.isInteger(times * 2) ? `${choice.portion}×${times}` : `${amount.grams}g`;
  }
  return `${amount.grams}g`;
}

function nutritionOf(app, choice, amount) {
  if (choice.kind === 'water') return toRecord(new Array(13).fill(0));
  if (choice.kind === 'dish') return toRecord(dishPerServing(app.dishesById.get(choice.id), app.foodsById).map((v) => v * amount.servings));
  return toRecord(scale(app.foodsById.get(choice.id).v, amount.grams));
}

/** 直近14日でよく記録したもの */
async function recentChoices(app, limit = 6) {
  const logs = await store.logsBetween(addDays(app.todayKey, -14), app.todayKey);
  const counts = new Map();
  for (const l of logs) {
    const key = `${l.ref.type}|${l.ref.id}|${l.label ?? ''}`;
    const c = counts.get(key) ?? { count: 0, log: l };
    c.count += 1;
    c.log = l;
    counts.set(key, c);
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .map(({ log }) => {
      const c = recentChoice(app, log);
      return c ? { ...c, place: log.place ?? (isOutChoice(app, c) ? 'out' : 'home') } : null;
    })
    .filter(Boolean)
    .slice(0, limit);
}

function recentChoice(app, log) {
  if (log.ref.type === 'water') return null;
  if (log.ref.type === 'dish') {
    const d = app.dishesById.get(log.ref.id);
    return d ? toChoice(app, { type: 'dish', item: d }) : null;
  }
  const common = app.common.find((c) => c.id === log.ref.id && c.name === log.label);
  if (common) return toChoice(app, { type: 'common', item: common });
  const food = app.foodsById.get(log.ref.id);
  return food ? { ...toChoice(app, { type: 'food', item: food }), grams: log.grams, sub: `前回 ${Math.round(log.grams)}g` } : null;
}

/** 量を決めるシート */
function amountSheet(app, choice, initialTime, onAdd) {
  // 料理は人前、1人前の目安がある食品は倍率、それ以外はグラムで量を決める
  const isDish = choice.kind === 'dish';
  const isDrink = !isDish && isDrinkChoice(app, choice);
  const unit = isDrink ? 'mL' : 'g';
  const step = isDish || choice.portion ? 0.5 : 10;
  let value = isDish || choice.portion ? 1 : choice.grams;
  const amount = () => (isDish ? { servings: value } : { grams: choice.portion ? Math.round(choice.grams * value) : value });

  const valueText = h('strong', { class: 'stepper-value' });
  const subText = h('span', { class: 'muted small' });
  const gramsInput = h('input', { type: 'number', inputmode: 'decimal', min: 1, max: 3000, 'aria-label': isDrink ? 'ミリリットル' : 'グラム数', class: 'grams-input' });
  const priceNote = h('small', { class: 'hint' });
  const kcal = h('strong', { class: 'sheet-kcal' });
  const grid = h('dl', { class: 'nutri-grid' });
  const timeInput = h('input', { type: 'time', value: initialTime, 'aria-label': '食べた時間' });
  const priceInput = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 100000, placeholder: '払った金額', 'aria-label': '値段（円）' });
  let priceTouched = false;
  priceInput.addEventListener('input', () => {
    priceTouched = true;
    priceNote.textContent = '実際に払った金額として記録します。';
  });

  const draw = () => {
    const a = amount();
    if (isDish) valueText.textContent = `${value}人前`;
    else if (choice.portion) valueText.textContent = `${choice.portion} × ${Math.round(value * 100) / 100}`;
    else valueText.textContent = `${value}${unit}`;
    subText.textContent = !isDish && choice.portion ? `= ${a.grams}${unit}` : '';
    if (document.activeElement !== gramsInput) gramsInput.value = a.grams ?? '';
    if (!priceTouched) {
      const est = priceEstimate(app, choice, a);
      priceInput.value = est?.yen ?? '';
      priceNote.textContent = est ? `目安：${PRICE_SOURCE[est.source]}。実際に払った金額に直すと正確になります。` : '払った金額を入れると、食費に入ります（空でもOK）。';
    } else {
      priceNote.textContent = '実際に払った金額として記録します。';
    }
    const n = nutritionOf(app, choice, a);
    kcal.textContent = `${Math.round(n.energy)} kcal`;
    grid.replaceChildren(
      ...[
        ['たんぱく質', 'protein'],
        ['脂質', 'fat'],
        ['炭水化物', 'carbs'],
        ['食塩', 'salt'],
      ].map(([label, k]) => h('div', {}, h('dt', {}, label), h('dd', {}, formatAmount(k, n[k])))),
    );
  };

  const stepBy = (dir) => {
    value = Math.max(step, Math.round((value + dir * step) * 10) / 10);
    draw();
  };
  gramsInput.addEventListener('input', () => {
    const g = Number(gramsInput.value);
    if (!(g > 0)) return;
    value = choice.portion ? g / choice.grams : g;
    draw();
  });
  // 飲み物は、ペットボトルや缶の大きさから選べる
  const setMl = (ml) => {
    value = choice.portion ? ml / choice.grams : ml;
    draw();
  };
  const mlChips =
    isDrink &&
    h(
      'div',
      { class: 'quick-chips ml-chips' },
      ML_PRESETS.map((ml) => h('button', { type: 'button', class: 'chip-btn', onclick: () => setMl(ml) }, ml >= 1000 ? `${ml / 1000}L` : `${ml}mL`)),
    );

  const body = [
    h(
      'div',
      { class: 'stepper' },
      h('button', { type: 'button', class: 'step-btn', 'aria-label': '減らす', onclick: () => stepBy(-1) }, '−'),
      h('div', { class: 'stepper-center' }, valueText, subText),
      h('button', { type: 'button', class: 'step-btn', 'aria-label': '増やす', onclick: () => stepBy(1) }, '＋'),
    ),
    mlChips,
    !isDish && h('label', { class: 'grams-row' }, h('span', { class: 'muted small' }, isDrink ? 'mLで入力' : 'グラムで入力'), gramsInput, h('span', { class: 'muted small' }, unit)),
    h('div', { class: 'nutri-card' }, kcal, grid),
    h(
      'div',
      { class: 'row-2 sheet-extra' },
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, '食べた時間'), timeInput),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, '値段（円）'), priceInput),
    ),
    priceNote,
    choice.estimated && h('p', { class: 'muted small' }, '※ 食品成分表から推計した目安です。お店や商品の表示があれば「マイ料理」に登録すると正確になります。'),
  ];
  openSheet({
    title: choice.name,
    subtitle: choice.source === 'common' ? displayName(app.foodsById.get(choice.id).n) : choice.tag,
    body,
    actions: [
      { label: 'やめる' },
      {
        label: '記録する',
        primary: true,
        onClick: () =>
          onAdd(amount(), {
            eatenAt: timeInput.value || initialTime,
            price: priceInput.value === '' ? null : Math.round(Number(priceInput.value)),
            priceSource: priceTouched ? 'actual' : 'estimate',
          }),
      },
    ],
  });
  draw();
}

const PRICE_SOURCE = {
  menu: 'お店の価格の目安',
  shopping: '買い物の値段から計算',
  partial: '買い物の値段から計算（一部の材料のみ）',
  cost: '材料費の目安',
  common: '1本・1個の価格の目安',
  set: 'マイ料理に登録した値段',
};

/**
 * 値段の目安（円）と、その出どころ
 * 1. マイ料理に登録した値段・お店のメニューの価格
 * 2. 買い物で記録した食材の値段（自炊）
 * 3. ジャンル別の料理の材料費、飲み物・お菓子の1本・1個の価格
 * @returns {{yen:number, source:string}|null}
 */
export function priceEstimate(app, choice, amount) {
  const prices = app.prices ?? new Map();
  if (choice.kind === 'water') return null;
  if (choice.kind === 'dish') {
    const d = app.dishesById.get(choice.id);
    if (!d) return null;
    const servings = amount.servings ?? 1;
    if (d.price != null) return { yen: Math.round(d.price * servings), source: d.category ? 'menu' : 'set' };
    // 自炊: 買い物の値段から計算する（ジャンル別の料理は、すべての材料の値段がわかるときだけ）
    const parts = [...(d.ingredients ?? []), ...(d.seasonings ?? [])];
    if (parts.length) {
      const r = priceFromPurchases(parts, prices, d.servings ?? 1);
      if (r.known === r.total) return { yen: Math.round(r.yen * servings), source: 'shopping' };
      if (r.known > 0 && !d.category) return { yen: Math.round(r.yen * servings), source: 'partial' };
    }
    return d.cost != null ? { yen: Math.round(d.cost * servings), source: 'cost' } : null;
  }
  const grams = amount.grams ?? choice.grams;
  const fromShop = ingredientPrice(choice.id, grams, prices);
  if (fromShop != null) return { yen: Math.round(fromShop), source: 'shopping' };
  const item = app.common.find((c) => c.id === choice.id && c.name === choice.name);
  if (item?.price == null) return null;
  return { yen: Math.round((item.price * grams) / item.grams), source: 'common' };
}

/** 水の量を決めるシート */
function waterSheet(app, choice, initialTime, onAdd) {
  const mlInput = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 5000, value: 200, 'aria-label': '飲んだ量（mL）' });
  const timeInput = h('input', { type: 'time', value: initialTime, 'aria-label': '飲んだ時間' });
  openSheet({
    title: '水',
    subtitle: '飲んだ量',
    body: [
      h('div', { class: 'quick-chips ml-chips' }, ML_PRESETS.map((ml) => h('button', { type: 'button', class: 'chip-btn', onclick: () => (mlInput.value = ml) }, ml >= 1000 ? `${ml / 1000}L` : `${ml}mL`))),
      h('div', { class: 'row-2 sheet-extra' }, h('label', { class: 'field' }, h('span', { class: 'field-label' }, '量（mL）'), mlInput), h('label', { class: 'field' }, h('span', { class: 'field-label' }, '飲んだ時間'), timeInput)),
    ],
    actions: [
      { label: 'やめる' },
      { label: '記録する', primary: true, onClick: () => onAdd({ ml: Math.max(1, Math.round(Number(mlInput.value) || 200)) }, { eatenAt: timeInput.value || initialTime }) },
    ],
  });
}

/** 記録した後に、食べた時間と値段を直す */
function editEntrySheet(app, entry, onSaved) {
  const timeInput = h('input', { type: 'time', value: entry.eatenAt ?? '', 'aria-label': '食べた時間' });
  const priceInput = h('input', { type: 'number', inputmode: 'numeric', min: 0, value: entry.price ?? '', placeholder: '空でOK', 'aria-label': '値段（円）' });
  const note = entry.priceSource === 'estimate' ? '今の値段は目安です。実際に払った金額に直すと、食費が正確になります。' : '';
  // 自炊か外食か（食べ物だけ）
  let place = entry.place;
  const placeSeg =
    entry.place &&
    h(
      'div',
      { class: 'segmented two', role: 'radiogroup', 'aria-label': '自炊と外食' },
      [
        ['home', '自炊'],
        ['out', '外食'],
      ].map(([value, label]) =>
        h(
          'button',
          {
            type: 'button',
            role: 'radio',
            'aria-checked': String(value === place),
            'aria-selected': String(value === place),
            onclick: (e) => {
              place = value;
              for (const b of placeSeg.children) b.setAttribute('aria-selected', String(b === e.currentTarget));
            },
          },
          label,
        ),
      ),
    );
  openSheet({
    title: app.entryName(entry),
    subtitle: entry.place ? '食べた時間・値段・自炊か外食か' : '食べた時間と値段',
    body: [h('div', { class: 'row-2 sheet-extra' }, h('label', { class: 'field' }, h('span', { class: 'field-label' }, '食べた時間'), timeInput), h('label', { class: 'field' }, h('span', { class: 'field-label' }, '値段（円）'), priceInput)), placeSeg, note && h('p', { class: 'muted small' }, note)],
    actions: [
      { label: 'やめる' },
      {
        label: '保存する',
        primary: true,
        onClick: async () => {
          const next = { ...entry, eatenAt: timeInput.value || undefined, ...(place ? { place } : {}) };
          if (priceInput.value === '') delete next.price;
          else if (Math.round(Number(priceInput.value)) !== entry.price) {
            next.price = Math.round(Number(priceInput.value));
            next.priceSource = 'actual';
          }
          await store.addLog(next);
          toast('保存しました');
          onSaved();
        },
      },
    ],
  });
}
