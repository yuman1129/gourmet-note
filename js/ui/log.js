// 記録画面: 食品を検索して、量を決めて記録する
import { newId, store } from '../db/store.js';
import { addDays, entryVector, scale, toRecord } from '../domain/calc.js';
import { formatAmount } from '../domain/nutrients.js';
import { search } from '../domain/search.js';
import { clear, h, toast } from './dom.js';
import { icon } from './icons.js';
import { MEALS, dateNav, mealForHour } from './components.js';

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

  // 検索
  const input = h('input', { type: 'search', placeholder: '食品名で検索（例：ごはん、たまご、納豆）', 'aria-label': '食品を検索', autocomplete: 'off', enterkeyhint: 'search' });
  const results = h('ul', { class: 'results', 'aria-live': 'polite' });
  view.append(h('section', { class: 'card' }, h('div', { class: 'search-box' }, icon('search', 20), input), results));

  const openSheet = (choice) =>
    amountSheet(app, choice, async (grams, label) => {
      await store.addLog({ id: newId(), date: app.date, meal, ref: { type: 'food', id: choice.id }, grams, label, createdAt: Date.now() });
      toast(`${label}を記録しました`);
      input.value = '';
      showSuggestions();
      refreshEntries();
    });

  const resultItem = (choice) =>
    h(
      'li',
      {},
      h(
        'button',
        { type: 'button', class: 'result', onclick: () => openSheet(choice) },
        h('span', { class: 'result-name' }, choice.name),
        h('span', { class: 'muted small' }, choice.sub),
        icon('plus', 20),
      ),
    );

  const toChoice = (hit) => {
    if (hit.type === 'common') {
      const c = hit.item;
      const kcal = Math.round((app.foodsById.get(c.id).v[0] * c.grams) / 100);
      return { id: c.id, name: c.name, portion: c.portion, grams: c.grams, sub: `${c.portion}（${c.grams}g）${kcal}kcal` };
    }
    const f = hit.item;
    return { id: f.id, name: f.n, portion: null, grams: 100, sub: `100gあたり ${f.v[0] ?? '—'}kcal` };
  };

  // 検索語が空のときは「よく食べるもの」を出す
  const recent = await recentChoices(app);
  function showSuggestions() {
    clear(results);
    const list = recent.length ? recent : app.common.slice(0, 8).map((c) => toChoice({ type: 'common', item: c }));
    results.append(h('li', { class: 'results-head muted small' }, recent.length ? 'よく食べるもの' : 'よく使われる食品'), ...list.map(resultItem));
  }

  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const q = input.value.trim();
      if (!q) return showSuggestions();
      const hits = search(app.index, q, 40).map(toChoice);
      clear(results);
      if (hits.length === 0) results.append(h('li', { class: 'muted' }, '見つかりませんでした。ひらがなや別の言い方でも試してみてください。'));
      else results.append(...hits.map(resultItem));
    }, 120);
  });
  showSuggestions();

  // この食事の記録一覧
  const entriesBox = h('section', { class: 'card' });
  view.append(entriesBox);

  async function refreshEntries() {
    const entries = (await store.logsByDate(app.date)).filter((e) => e.meal === meal).sort((a, b) => a.createdAt - b.createdAt);
    const label = MEALS.find((m) => m.key === meal).label;
    clear(entriesBox).append(h('h2', {}, `${label}に記録したもの`));
    if (entries.length === 0) {
      entriesBox.append(h('p', { class: 'muted' }, 'まだありません。上の検索から追加できます。'));
      return;
    }
    let kcalSum = 0;
    const list = h('ul', { class: 'entries' });
    for (const e of entries) {
      const n = toRecord(entryVector(e, app.foodsById, app.dishesById));
      kcalSum += n.energy;
      list.append(
        h(
          'li',
          {},
          h('div', {}, h('span', {}, app.entryName(e)), h('small', { class: 'muted' }, e.grams ? ` ${Math.round(e.grams)}g` : ` ${e.servings}人前`)),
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
    entriesBox.append(list, h('p', { class: 'total' }, `合計 ${Math.round(kcalSum)} kcal`));
  }
  refreshEntries();
}

/** 直近14日でよく記録した食品（最大8件） */
async function recentChoices(app) {
  const logs = await store.logsBetween(addDays(app.todayKey, -14), app.todayKey);
  const counts = new Map();
  for (const l of logs) {
    if (l.ref.type !== 'food') continue;
    const key = `${l.ref.id}|${l.label ?? ''}`;
    const c = counts.get(key) ?? { count: 0, log: l };
    c.count += 1;
    c.log = l;
    counts.set(key, c);
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)
    .map(({ log }) => {
      const common = app.common.find((c) => c.id === log.ref.id && c.name === log.label);
      const food = app.foodsById.get(log.ref.id);
      if (common) return { id: common.id, name: common.name, portion: common.portion, grams: common.grams, sub: `${common.portion}（${common.grams}g）` };
      return { id: food.id, name: food.n, portion: null, grams: log.grams, sub: `前回 ${Math.round(log.grams)}g` };
    });
}

/** 量を決めるシート（ダイアログ） */
function amountSheet(app, choice, onAdd) {
  const food = app.foodsById.get(choice.id);
  let grams = choice.grams;

  const gramsInput = h('input', { type: 'number', inputmode: 'decimal', min: 1, max: 3000, step: 1, value: grams, 'aria-label': 'グラム数' });
  const preview = h('dl', { class: 'preview-grid' });
  const update = () => {
    const n = toRecord(scale(food.v, grams));
    clear(preview).append(
      ...['energy', 'protein', 'fat', 'carbs', 'salt'].map((k) => h('div', {}, h('dt', {}, { energy: 'エネルギー', protein: 'たんぱく質', fat: '脂質', carbs: '炭水化物', salt: '食塩' }[k]), h('dd', {}, formatAmount(k, n[k])))),
    );
  };

  const portionButtons = choice.portion
    ? h(
        'div',
        { class: 'chips' },
        [0.5, 1, 1.5, 2].map((times) =>
          h(
            'button',
            {
              type: 'button',
              class: `chip-btn ${times === 1 ? 'active' : ''}`,
              onclick: (e) => {
                grams = Math.round(choice.grams * times);
                gramsInput.value = grams;
                for (const b of e.currentTarget.parentElement.children) b.classList.toggle('active', b === e.currentTarget);
                update();
              },
            },
            `${choice.portion}×${times}`,
          ),
        ),
      )
    : null;

  gramsInput.addEventListener('input', () => {
    grams = Math.max(0, Number(gramsInput.value) || 0);
    portionButtons?.querySelectorAll('.chip-btn').forEach((b) => b.classList.remove('active'));
    update();
  });

  const dialog = h(
    'dialog',
    { class: 'sheet', 'aria-labelledby': 'sheet-title' },
    h(
      'form',
      { method: 'dialog' },
      h('h2', { id: 'sheet-title' }, choice.name),
      choice.portion ? h('p', { class: 'muted small' }, food.n) : null,
      portionButtons,
      h('label', { class: 'field inline' }, h('span', { class: 'field-label' }, '量'), gramsInput, h('span', {}, 'g')),
      preview,
      h(
        'div',
        { class: 'sheet-actions' },
        h('button', { class: 'btn', value: 'cancel', type: 'submit' }, 'やめる'),
        h('button', { class: 'btn primary', value: 'add', type: 'submit' }, '記録する'),
      ),
    ),
  );
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'add' && grams > 0) onAdd(grams, choice.name);
    dialog.remove();
  });
  document.body.append(dialog);
  update();
  dialog.showModal();
}
