// 記録画面: 食べたものを文章で入力すると候補に結びつけ、量を決めて記録する
import { newId, store } from '../db/store.js';
import { addDays, dishPerServing, entryVector, scale, toRecord } from '../domain/calc.js';
import { formatAmount } from '../domain/nutrients.js';
import { parseMealText, portionMultiplier, splitItems } from '../domain/parse.js';
import { displayName, search } from '../domain/search.js';
import { clear, h, openSheet, toast } from './dom.js';
import { icon } from './icons.js';
import { MEALS, dateNav, defaultTime, mealForHour } from './components.js';

const ESTIMATE_NOTE = '「〜風」は成分表から計算した目安です。正確に記録したいときは、パッケージの栄養成分表示から登録してください。';

// 記録画面の「お店・ジャンルから選ぶ」
const SHOP_GROUPS = [
  { label: '飲み物', water: true, common: (c) => c.role === 'drink' || c.id === '13003' || c.id === '04052', match: (d) => d.category === '飲み物' || d.id === 'menu:cola-m', note: '水やお茶も記録すると、ホームで1日の水分量がわかります。' },
  { label: 'お菓子', common: (c) => c.role === 'snack', match: (d) => d.id === 'menu:melonpan' },
  { label: 'セブン-イレブン', shop: 'セブン-イレブン', match: (d) => d.shop === 'セブン-イレブン', note: ESTIMATE_NOTE },
  { label: 'ローソン', shop: 'ローソン', match: (d) => d.shop === 'ローソン', note: ESTIMATE_NOTE },
  { label: 'セイコーマート', shop: 'セイコーマート', match: (d) => d.shop === 'セイコーマート', note: ESTIMATE_NOTE },
  { label: 'コンビニ共通', match: (d) => d.category === 'コンビニ' && !d.shop, note: ESTIMATE_NOTE },
  { label: 'カップ麺', shop: 'カップ麺', match: (d) => d.category === 'カップ麺', note: '商品名（カップヌードル、どん兵衛、ペヤングなど）で検索しても出てきます。値は成分表の「即席カップめん」から計算した目安です。' },
  { label: 'ファストフード', match: (d) => d.category === 'ファストフード', note: ESTIMATE_NOTE },
  { label: '外食', match: (d) => d.category === '外食', note: ESTIMATE_NOTE },
];
const MY_GROUP = { label: 'マイ料理' };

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

  // 入力欄
  const input = h('input', { type: 'search', placeholder: '例：ラーメン、ライス、からあげ2個', 'aria-label': '食べたものを入力', autocomplete: 'off', enterkeyhint: 'done' });
  const results = h('div', { class: 'results', 'aria-live': 'polite' });
  view.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, '何を食べましたか？'),
      h('p', { class: 'muted small' }, '「、」で区切ると、まとめて入力できます。「大盛り」「2個」などの量も読み取ります。'),
      h('div', { class: 'search-box' }, icon('search', 20), input),
      results,
    ),
  );

  const addLog = async (choice, amount, extra = {}) => {
    const log =
      choice.kind === 'dish'
        ? { ref: { type: 'dish', id: choice.id }, servings: amount.servings }
        : { ref: { type: 'food', id: choice.id }, grams: amount.grams, label: choice.name };
    const eatenAt = extra.eatenAt || defaultTime(app, meal);
    const price = extra.price ?? estimatePrice(app, choice, amount);
    await store.addLog({ id: newId(), date: app.date, meal, createdAt: Date.now(), eatenAt, ...(price != null ? { price } : {}), ...log });
  };

  const afterAdd = (message) => {
    toast(message);
    input.value = '';
    update();
    refreshEntries();
  };

  const openAmount = (choice) =>
    amountSheet(app, choice, defaultTime(app, meal), async (amount, extra) => {
      await addLog(choice, amount, extra);
      afterAdd(`${choice.name}を記録しました`);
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

  // 検索語が空のときは「よく食べるもの」を出す
  const recent = await recentChoices(app);
  function showSuggestions() {
    const list = recent.length ? recent : app.common.slice(0, 6).map((c) => toChoice(app, { type: 'common', item: c }));
    const groupChips = h(
      'div',
      { class: 'quick-chips' },
      SHOP_GROUPS.map((g) => h('button', { type: 'button', class: 'chip-btn', onclick: () => showGroup(g) }, g.label)),
      h('button', { type: 'button', class: 'chip-btn', onclick: () => showGroup(MY_GROUP) }, 'マイ料理'),
      h('a', { class: 'chip-btn outline', href: '#/dishes?new=&scan=1' }, icon('camera', 16), ' 成分表示を撮って登録'),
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
      h('p', { class: 'results-head' }, 'お店・飲み物・お菓子から選ぶ'),
      groupChips,
    );
  }

  // 水はワンタップで記録する
  function waterRow() {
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
    const hits = search(app.index, q, 30).map((hit) => toChoice(app, hit));
    if (hits.length === 0) {
      results.replaceChildren(h('p', { class: 'muted' }, '見つかりませんでした。ひらがなや別の言い方でも試してみてください。'), notFound(q));
      return;
    }
    // マイ料理・外食・よく食べる食品と、成分表の食品を分けて見せる
    const top = hits.filter((c) => c.source !== 'food');
    const raw = hits.filter((c) => c.source === 'food');
    results.replaceChildren(
      ...(top.length ? [h('p', { class: 'results-head' }, '候補'), ...top.map(resultRow)] : []),
      ...(raw.length ? [h('p', { class: 'results-head' }, '食品成分表から'), ...raw.slice(0, 15).map(resultRow)] : []),
      notFound(q),
    );
  }

  // まとめて入力: それぞれの品目を一番近い候補に結びつけて、確認してから記録する
  function showBatch(text) {
    const rows = parseMealText(text).map((p) => {
      const options = search(app.index, p.query, 6).map((hit) => toChoice(app, hit));
      return { ...p, options, selected: options.length ? 0 : -1 };
    });
    const list = h('ul', { class: 'batch' });
    const submit = h('button', { type: 'button', class: 'btn primary block' });

    const draw = () => {
      let kcal = 0;
      list.replaceChildren(
        ...rows.map((r) => {
          const choice = r.options[r.selected];
          const amount = choice ? amountFromText(choice, r) : null;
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
      for (const r of chosen) await addLog(r.options[r.selected], amountFromText(r.options[r.selected], r));
      afterAdd(`${chosen.length}品を記録しました`);
    });
    draw();
    results.replaceChildren(h('p', { class: 'results-head' }, 'この内容で記録しますか？ 違うときは候補を選び直せます'), list, submit);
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
            h('span', {}, app.entryName(e)),
            h('small', { class: 'muted' }, e.ml ? ` ${e.ml}mL` : e.grams ? ` ${Math.round(e.grams)}g` : ` ${e.servings}人前`),
            h('small', { class: 'entry-meta' }, `${e.eatenAt ?? '時間なし'}${e.price != null ? `・${e.price.toLocaleString()}円` : ''}`),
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
      h('p', { class: 'muted small' }, '名前を押すと、食べた時間と値段を変えられます。'),
    );
  }
  refreshEntries();
}

/** 検索結果を、画面で扱う「選択肢」の形にそろえる */
function toChoice(app, hit) {
  if (hit.type === 'dish') {
    const d = hit.item;
    const kcal = Math.round(dishPerServing(d, app.foodsById)[0]);
    const tag = d.category ? d.shop ?? d.category : d.source === 'mom' ? '母のレシピ' : d.shop ?? 'マイ料理';
    return { kind: 'dish', source: 'dish', id: d.id, name: d.name, tag, tagClass: d.category ? 'menu' : 'mine', estimated: !!d.category, sub: `1人前 ${kcal}kcal` };
  }
  if (hit.type === 'common') {
    const c = hit.item;
    const kcal = Math.round((app.foodsById.get(c.id).v[0] * c.grams) / 100);
    return { kind: 'food', source: 'common', id: c.id, name: c.name, portion: c.portion, grams: c.grams, sub: `${c.portion}（${c.grams}g）${kcal}kcal` };
  }
  const f = hit.item;
  return { kind: 'food', source: 'food', id: f.id, name: displayName(f.n), portion: null, grams: 100, sub: `100gあたり ${f.v[0] ?? '—'}kcal` };
}

/** まとめて入力の量（「2個」「大盛り」「45g」）を、記録する量に変換する */
function amountFromText(choice, parsed) {
  if (choice.kind === 'dish') return { servings: parsed.multiplier };
  return { grams: parsed.grams ?? Math.round(choice.grams * portionMultiplier(parsed, choice.portion)) };
}

function amountLabel(choice, amount) {
  if (choice.kind === 'dish') return `${amount.servings}人前`;
  if (choice.portion) {
    const times = amount.grams / choice.grams;
    return Number.isInteger(times * 2) ? `${choice.portion}×${times}` : `${amount.grams}g`;
  }
  return `${amount.grams}g`;
}

function nutritionOf(app, choice, amount) {
  if (choice.kind === 'dish') return toRecord(dishPerServing(app.dishesById.get(choice.id), app.foodsById).map((v) => v * amount.servings));
  return toRecord(scale(app.foodsById.get(choice.id).v, amount.grams));
}

/** 直近14日でよく記録したもの（最大6件） */
async function recentChoices(app) {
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
      if (log.ref.type === 'water') return null;
      if (log.ref.type === 'dish') {
        const d = app.dishesById.get(log.ref.id);
        return d ? toChoice(app, { type: 'dish', item: d }) : null;
      }
      const common = app.common.find((c) => c.id === log.ref.id && c.name === log.label);
      if (common) return toChoice(app, { type: 'common', item: common });
      const food = app.foodsById.get(log.ref.id);
      return food ? { ...toChoice(app, { type: 'food', item: food }), grams: log.grams, sub: `前回 ${Math.round(log.grams)}g` } : null;
    })
    .filter(Boolean)
    .slice(0, 6);
}

/** 量を決めるシート */
function amountSheet(app, choice, initialTime, onAdd) {
  // 料理は人前、1人前の目安がある食品は倍率、それ以外はグラムで量を決める
  const isDish = choice.kind === 'dish';
  const step = isDish || choice.portion ? 0.5 : 10;
  let value = isDish || choice.portion ? 1 : choice.grams;
  const amount = () => (isDish ? { servings: value } : { grams: choice.portion ? Math.round(choice.grams * value) : value });

  const valueText = h('strong', { class: 'stepper-value' });
  const subText = h('span', { class: 'muted small' });
  const gramsInput = h('input', { type: 'number', inputmode: 'decimal', min: 1, max: 3000, 'aria-label': 'グラム数', class: 'grams-input' });
  const kcal = h('strong', { class: 'sheet-kcal' });
  const grid = h('dl', { class: 'nutri-grid' });
  const timeInput = h('input', { type: 'time', value: initialTime, 'aria-label': '食べた時間' });
  const priceInput = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 100000, placeholder: 'わからなければ空でOK', 'aria-label': '値段（円）' });
  let priceTouched = false;
  priceInput.addEventListener('input', () => (priceTouched = true));

  const draw = () => {
    const a = amount();
    if (isDish) valueText.textContent = `${value}人前`;
    else if (choice.portion) valueText.textContent = `${choice.portion} × ${Math.round(value * 100) / 100}`;
    else valueText.textContent = `${value}g`;
    subText.textContent = !isDish && choice.portion ? `= ${a.grams}g` : '';
    if (document.activeElement !== gramsInput) gramsInput.value = a.grams ?? '';
    if (!priceTouched) priceInput.value = estimatePrice(app, choice, a) ?? '';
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

  const body = [
    h(
      'div',
      { class: 'stepper' },
      h('button', { type: 'button', class: 'step-btn', 'aria-label': '減らす', onclick: () => stepBy(-1) }, '−'),
      h('div', { class: 'stepper-center' }, valueText, subText),
      h('button', { type: 'button', class: 'step-btn', 'aria-label': '増やす', onclick: () => stepBy(1) }, '＋'),
    ),
    !isDish && h('label', { class: 'grams-row' }, h('span', { class: 'muted small' }, 'グラムで入力'), gramsInput, h('span', { class: 'muted small' }, 'g')),
    h('div', { class: 'nutri-card' }, kcal, grid),
    h(
      'div',
      { class: 'row-2 sheet-extra' },
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, '食べた時間'), timeInput),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, '値段（円）'), priceInput),
    ),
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
        onClick: () => onAdd(amount(), { eatenAt: timeInput.value || initialTime, price: priceInput.value === '' ? null : Math.round(Number(priceInput.value)) }),
      },
    ],
  });
  draw();
}

/** 値段の目安（円）。外食・コンビニは購入価格、ジャンル別の料理は材料費、飲み物・お菓子は1本・1個の価格から計算する */
function estimatePrice(app, choice, amount) {
  if (choice.kind === 'dish') {
    const d = app.dishesById.get(choice.id);
    const unit = d?.price ?? d?.cost;
    return unit != null ? Math.round(unit * (amount.servings ?? 1)) : null;
  }
  const item = app.common.find((c) => c.id === choice.id && c.name === choice.name);
  if (item?.price == null) return null;
  return Math.round((item.price * (amount.grams ?? item.grams)) / item.grams);
}

/** 記録した後に、食べた時間と値段を直す */
function editEntrySheet(app, entry, onSaved) {
  const timeInput = h('input', { type: 'time', value: entry.eatenAt ?? '', 'aria-label': '食べた時間' });
  const priceInput = h('input', { type: 'number', inputmode: 'numeric', min: 0, value: entry.price ?? '', placeholder: '空でOK', 'aria-label': '値段（円）' });
  openSheet({
    title: app.entryName(entry),
    subtitle: '食べた時間と値段',
    body: [h('div', { class: 'row-2 sheet-extra' }, h('label', { class: 'field' }, h('span', { class: 'field-label' }, '食べた時間'), timeInput), h('label', { class: 'field' }, h('span', { class: 'field-label' }, '値段（円）'), priceInput))],
    actions: [
      { label: 'やめる' },
      {
        label: '保存する',
        primary: true,
        onClick: async () => {
          const next = { ...entry, eatenAt: timeInput.value || undefined };
          if (priceInput.value === '') delete next.price;
          else next.price = Math.round(Number(priceInput.value));
          await store.addLog(next);
          toast('保存しました');
          onSaved();
        },
      },
    ],
  });
}
