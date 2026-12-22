// ホーム画面: 今日の摂取量、栄養素の達成率、次の食事のおすすめ、明日の献立
import { priceEstimate } from './log.js';
import { newId, store } from '../db/store.js';
import { dishPerServing, fluidIntake, pfcRatio, sumVectors, toRecord } from '../domain/calc.js';
import { NUTRIENT_BY_KEY, NUTRIENT_KEYS, formatAmount } from '../domain/nutrients.js';
import { GENRES, planDay } from '../domain/planner.js';
import { GOALS, HOUSEHOLDS, householdSize, mealBudget } from '../domain/goals.js';
import { BURDEN_LIMITS, burdenStatus, burdenTotals } from '../domain/burden.js';
import { findShortfalls, nextMealLabel, recommend } from '../domain/recommend.js';
import { clear, cssVar, h, toast } from './dom.js';
import { homeLines } from '../domain/guide.js';
import { talk } from './guide.js';
import { installBanner } from './install.js';
import { icon } from './icons.js';
import { timelineSection } from './timing.js';
import { MEALS, dateNav, defaultTime, mealForHour, nutrientBar, openAdvice, statusOf } from './components.js';

let pfcChart;
const planExclude = new Set();

export async function renderHome(view, app) {
  const rerender = () => renderHome(clear(view), app);
  const { entries, totals } = await app.totalsFor(app.date);
  const { targets, kind, ranges } = app.targetInfo;
  const isToday = app.date === app.todayKey;

  view.append(dateNav(app, rerender));

  const [recommended] = isToday && entries.length > 0 ? recommend(totals, targets, app.candidates({ includeMenu: false })).items : [];
  const burden = burdenTotals(entries, burdenContext(app));
  const guide = talk(homeLines({ isToday, hour: new Date().getHours(), count: entries.length, totals, targets, burden, recommended }));
  if (guide) view.append(guide);

  const install = installBanner();
  if (install) view.append(install);

  if (app.profile.isDefault) {
    view.append(
      h('a', { class: 'banner', href: '#/settings' }, h('strong', {}, 'プロフィール未設定'), h('span', {}, '25歳・標準体型の目安で計算しています。年齢や体重を入れると、あなたに合った目標になります →')),
    );
  }

  // エネルギーのまとめ
  const eaten = Math.round(totals.energy);
  const left = targets.energy - eaten;
  const ratio = Math.min(eaten / targets.energy, 1.2);
  view.append(
    h(
      'section',
      { class: 'card energy-card' },
      h('p', { class: 'muted small' }, 'エネルギー'),
      h('div', { class: 'energy-main' }, h('span', { class: 'energy-num' }, eaten.toLocaleString()), h('span', { class: 'energy-unit' }, `/ ${targets.energy.toLocaleString()} kcal`)),
      h('div', { class: 'energy-track' }, h('div', { class: `energy-fill ${ratio > 1.1 ? 'over' : ''}`, style: { width: `${(ratio / 1.2) * 100}%` } }), h('div', { class: 'energy-goal', style: { left: `${100 / 1.2}%` } })),
      h('p', { class: left >= 0 ? 'muted' : 'over-text' }, left >= 0 ? `あと ${left.toLocaleString()} kcal` : `${(-left).toLocaleString()} kcal オーバー`),
      todaySpend(entries, app),
      h('div', { class: 'macro-row' }, ['protein', 'fat', 'carbs', 'salt'].map((k) => h('div', {}, h('span', { class: 'muted small' }, NUTRIENT_BY_KEY[k].label.replace('相当量', '')), h('strong', {}, formatAmount(k, totals[k]))))),
    ),
  );

  // 主な入力の入口（記録画面や買い物画面を探さなくてもいいように、ホームの上にまとめる）
  view.append(quickActions(entries.length === 0 && isToday));

  // 次の食事のおすすめ（今日のみ）
  if (isToday && entries.length > 0) view.append(fold(recommendSection(app, totals, targets, rerender), 'recommend', { open: true }));

  // マイ料理（ワンタップで記録）
  view.append(fold(myDishesSection(app, rerender), 'dishes', { open: true }));

  // 水分と、体への負担
  view.append(fold(waterSection(app, entries, rerender), 'water', { open: true }));
  if (entries.length > 0) view.append(fold(burdenSection(app, entries, totals, targets), 'burden'));

  // 栄養素の達成率（気をつけたいものを先に）
  const order = { low: 0, over: 1, neutral: 2, good: 3 };
  const keys = NUTRIENT_KEYS.filter((k) => k !== 'energy').sort((a, b) => {
    const sa = statusOf(kind[a], (totals[a] / targets[a]) * 100);
    const sb = statusOf(kind[b], (totals[b] / targets[b]) * 100);
    return order[sa] - order[sb];
  });
  const list = h('ul', { class: 'nbars' }, keys.map((key) => nutrientBar(key, totals[key], targets[key], kind[key], () => openAdvice(app, key, { value: totals[key], target: targets[key], kind: kind[key] }))));
  const lows = keys.filter((k) => statusOf(kind[k], (totals[k] / targets[k]) * 100) === 'low').map((k) => NUTRIENT_BY_KEY[k].label.replace('相当量', ''));
  const nbarHint = entries.length === 0 ? '' : lows.length ? `足りない：${lows.slice(0, 3).join('・')}${lows.length > 3 ? ` ほか${lows.length - 3}つ` : ''}` : '足りないものはありません';
  view.append(fold(h('section', { class: 'card' }, h('h2', {}, '栄養素の達成率'), h('p', { class: 'muted small' }, '気をつけたいものから順に並んでいます。押すと、はたらきと多く含む食品がわかります。'), list), 'nbars', { hint: nbarHint }));

  // PFCバランス
  if (entries.length > 0) view.append(fold(pfcSection(totals, targets, ranges), 'pfc'));

  // 明日の献立
  if (isToday) view.append(fold(planSection(app, totals, targets), 'plan', { hint: '朝・昼・夜の献立と買い物リスト' }));

  // 食事の時間
  const timeline = timelineSection(app, entries);
  if (timeline) view.append(fold(timeline, 'timeline'));

  // 食事ごとの記録
  const byMeal = MEALS.map((m) => ({ ...m, items: entries.filter((e) => e.meal === m.key) }));
  view.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, '食べたもの'),
      h(
        'ul',
        { class: 'meal-summary' },
        byMeal.map((m) =>
          h(
            'li',
            {},
            h('a', { href: '#/log', onclick: () => sessionStorage.setItem('meal', m.key) }, h('span', { class: 'meal-name' }, m.label), h('span', { class: 'muted' }, m.items.length ? m.items.map((e) => app.entryName(e)).join('、') : '未記録')),
          ),
        ),
      ),
    ),
  );
}

function recommendSection(app, totals, targets, rerender) {
  const hour = new Date().getHours();
  const { focus, items } = recommend(totals, targets, app.candidates({ includeMenu: false }));
  const section = h('section', { class: 'card recommend' }, h('h2', {}, `${nextMealLabel(hour)}のおすすめ`));

  if (focus.length === 0) {
    section.append(h('p', {}, 'ビタミン・ミネラルは目標近くまでとれています。この調子です。'));
    return section;
  }
  section.append(
    h('div', { class: 'focus-chips' }, h('span', { class: 'muted small' }, '足りないもの'), focus.map((f) => h('button', { type: 'button', class: 'focus-chip', onclick: () => openAdvice(app, f.key, { value: totals[f.key], target: targets[f.key], kind: 'min' }) }, `${NUTRIENT_BY_KEY[f.key].label} あと${Math.round(f.ratio * 100)}%`))),
  );
  const meal = hour >= 20 ? 'breakfast' : mealForHour(hour);
  const list = h('ul', { class: 'rec-list' });
  for (const item of items) {
    const reason = `${NUTRIENT_BY_KEY[item.reason.key].label}の不足分の約${Math.round(item.reason.coverage * 100)}%`;
    const canAdd = hour < 20;
    list.append(
      h(
        'li',
        { class: 'rec-item' },
        h('div', {}, h('strong', {}, item.name), h('span', { class: 'muted small' }, ` ${item.portion}`), h('p', { class: 'small' }, h('span', { class: 'reason' }, reason), 'を補えます')),
        canAdd &&
          h(
            'button',
            {
              class: 'btn small',
              type: 'button',
              onclick: async () => {
                const common = app.common.find((x) => x.id === item.id);
                const log = common
                  ? { ref: { type: 'food', id: common.id }, grams: common.grams, label: common.name }
                  : { ref: { type: 'dish', id: item.id }, servings: 1 };
                await store.addLog({ id: newId(), date: app.date, meal, createdAt: Date.now(), eatenAt: defaultTime(app, meal), ...log });
                toast(`${item.name}を記録しました`);
                rerender();
              },
            },
            '食べた',
          ),
      ),
    );
  }
  section.append(list);
  return section;
}

const ROLE_LABEL = { staple: '主食', main: '主菜', side: '副菜', soup: '汁物', onedish: '一品' };

function planSection(app, totals, targets) {
  const section = h('section', { class: 'card plan' });
  let genre = localStorage.getItem('planGenre') ?? 'おまかせ';
  const draw = () => {
    const profile = app.profile;
    const goalEmphasis = app.targetInfo.meta.goalEmphasis ?? [];
    const emphasis = [...new Set([...goalEmphasis, ...findShortfalls(totals, targets).map((f) => f.key)])];
    const budget = mealBudget(profile);
    const life = { budget, household: profile.household ?? 'single', children: profile.children ?? 0, largeMain: profile.goal === 'muscle', goal: profile.goal ?? 'health' };
    let plan = planDay(targets, app.planDishes(), { genre, emphasis, exclude: planExclude, life });
    // 別の案を出し尽くしたら、最初から
    if (plan.meals.some((m) => m.items.length === 0)) {
      planExclude.clear();
      plan = planDay(targets, app.planDishes(), { genre, emphasis, life });
    }
    app.lastPlan = plan;
    const people = householdSize(profile);
    const householdLabel = HOUSEHOLDS.find((x) => x.value === life.household)?.label ?? '一人暮らし';
    const goalLabel = GOALS.find((g) => g.value === (profile.goal ?? 'health'))?.label;
    const conditions = [goalLabel, householdLabel, budget ? `1食の予算 約${budget.toLocaleString()}円` : null].filter(Boolean).join('・');
    const sum = plan.totals;
    const chips = h(
      'div',
      { class: 'chips genre-chips', role: 'radiogroup', 'aria-label': '料理のジャンル' },
      ['おまかせ', ...GENRES].map((g) =>
        h(
          'button',
          {
            type: 'button',
            class: `chip-btn ${g === genre ? 'selected' : ''}`,
            role: 'radio',
            'aria-checked': String(g === genre),
            onclick: () => {
              genre = g;
              localStorage.setItem('planGenre', g);
              planExclude.clear();
              draw();
            },
          },
          g,
        ),
      ),
    );
    section.replaceChildren(
      h('h2', {}, '明日の献立案'),
      chips,
      h('p', { class: 'goal-note' }, `「${conditions}」に合わせて組みました。`, h('a', { class: 'link', href: '#/settings' }, ' 変更 →')),
      h('p', { class: 'muted small' }, emphasis.length ? `${emphasis.slice(0, 4).map((k) => NUTRIENT_BY_KEY[k].label).join('・')}${emphasis.length > 4 ? 'など' : ''}を多めにとれるようにしています。` : '1日の目標に近づくように組みました。'),
      h(
        'div',
        { class: 'plan-meals' },
        plan.meals.map((m) =>
          h(
            'div',
            { class: 'plan-meal' },
            h('h3', {}, m.label, m.genre && h('span', { class: 'tag menu' }, m.genre), h('span', { class: 'plan-cost' }, `約${m.cost.toLocaleString()}円`)),
            h('ul', {}, m.items.map((i) => h('li', {}, h('span', { class: 'role-tag' }, ROLE_LABEL[i.role]), i.name, h('small', { class: 'muted' }, ` ${Math.round(i.vector[0])}kcal`)))),
          ),
        ),
      ),
      h('p', { class: 'small' }, `合計 約${Math.round(sum.energy).toLocaleString()} kcal・たんぱく質 ${Math.round(sum.protein)} g・食塩 ${sum.salt.toFixed(1)} g`),
      h(
        'p',
        { class: 'small' },
        `材料費の目安：1人 約${plan.cost.toLocaleString()}円／日`,
        people > 1 ? `（家族${Number.isInteger(people) ? people : people.toFixed(1)}人分 約${(Math.round((plan.cost * people) / 10) * 10).toLocaleString()}円）` : '',
      ),
      h('p', { class: 'muted small' }, '値段はスーパーで材料を買って作ったときの目安です。調味料の一部は含みません。'),
      h(
        'button',
        {
          type: 'button',
          class: 'btn small',
          onclick: () => {
            // 主食以外を入れ替えた別の案を出す
            plan.meals.flatMap((m) => m.items).filter((i) => i.role !== 'staple').forEach((i) => planExclude.add(i.id));
            draw();
          },
        },
        '別の案を見る',
      ),
      h('a', { class: 'btn small ghost', href: '#/recipes?tab=list' }, 'この献立の買い物リスト'),
    );
  };
  draw();
  return section;
}

function pfcSection(totals, targets, ranges) {
  const r = pfcRatio(totals);
  const canvas = h('canvas', { width: 160, height: 160, role: 'img', 'aria-label': `PFCバランス たんぱく質${Math.round(r.protein)}% 脂質${Math.round(r.fat)}% 炭水化物${Math.round(r.carbs)}%` });
  const pct = (g, kcalPerG) => Math.round(((g * kcalPerG) / targets.energy) * 100);
  const legend = [
    ['protein', 'たんぱく質', r.protein, [pct(ranges.protein[0], 4), pct(ranges.protein[1], 4)], '--c-protein'],
    ['fat', '脂質', r.fat, [20, 30], '--c-fat'],
    ['carbs', '炭水化物', r.carbs, [50, 65], '--c-carbs'],
  ];
  const judge = (v, [lo, hi]) => (v < lo ? '少なめ' : v > hi ? '多め' : 'ちょうどいい');
  const section = h(
    'section',
    { class: 'card' },
    h('h2', {}, 'PFCバランス'),
    h('p', { class: 'muted small' }, 'エネルギーのうち、たんぱく質・脂質・炭水化物からとった割合です。'),
    h(
      'div',
      { class: 'pfc' },
      h('div', { class: 'pfc-chart' }, canvas),
      h(
        'ul',
        { class: 'pfc-legend' },
        legend.map(([, label, value, goal, color]) =>
          h(
            'li',
            {},
            h('span', { class: 'dot', style: { background: `var(${color})` } }),
            h('span', {}, label),
            h('strong', {}, `${Math.round(value)}%`),
            h('small', { class: `muted ${judge(value, goal) !== 'ちょうどいい' ? 'warn-text' : ''}` }, `目標 ${goal[0]}〜${goal[1]}%・${judge(value, goal)}`),
          ),
        ),
      ),
    ),
  );

  requestAnimationFrame(() => {
    if (!window.Chart) return;
    pfcChart?.destroy();
    pfcChart = new window.Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: legend.map((l) => l[1]),
        datasets: [{ data: legend.map((l) => l[2]), backgroundColor: legend.map((l) => cssVar(l[4])), borderWidth: 2, borderColor: cssVar('--card') }],
      },
      options: { cutout: '60%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${c.label} ${Math.round(c.raw)}%` } } }, animation: { duration: 400 } },
    });
  });
  return section;
}

/** マイ料理をホームからワンタップで記録できるようにする */
function myDishesSection(app, rerender) {
  const head = h('div', { class: 'card-head' }, h('h2', {}, 'マイ料理'), h('a', { class: 'link small', href: '#/dishes' }, '一覧・編集 →'));
  if (app.dishes.length === 0) {
    return h(
      'section',
      { class: 'card' },
      head,
      h('p', { class: 'muted small' }, 'よく買うコンビニ商品や自炊の料理を登録すると、ここからワンタップで記録できます。'),
      h('a', { class: 'btn ghost block', href: '#/dishes?new=' }, '＋ マイ料理を登録する'),
    );
  }
  const meal = mealForHour(new Date().getHours());
  const mealLabel = MEALS.find((m) => m.key === meal).label;
  return h(
    'section',
    { class: 'card' },
    head,
    h('p', { class: 'muted small' }, `押すと${mealLabel}に1人前を記録します。`),
    h(
      'div',
      { class: 'dish-quick' },
      app.dishes.slice(0, 6).map((d) => {
        const kcal = Math.round(dishPerServing(d, app.foodsById)[0]);
        return h(
          'button',
          {
            type: 'button',
            class: 'dish-quick-btn',
            onclick: async () => {
              await store.addLog({ id: newId(), date: app.date, meal, createdAt: Date.now(), eatenAt: defaultTime(app, meal), ref: { type: 'dish', id: d.id }, servings: 1, ...priceFields(app, d) });
              toast(`${d.name}を${mealLabel}に記録しました`);
              rerender();
            },
          },
          h('span', { class: 'dish-quick-name' }, d.name),
          h('span', { class: 'muted small' }, `${kcal}kcal`),
        );
      }),
      h('a', { class: 'dish-quick-btn add', href: '#/dishes?new=' }, h('span', { class: 'dish-quick-name' }, '＋ 登録')),
    ),
  );
}

// 飲み水の目安（厚生労働省「健康のため水を飲もう」推進運動：食事以外に飲み水として1日約1.2L）
const WATER_GOAL_ML = 1200;

function waterSection(app, entries, rerender) {
  const ml = fluidIntake(entries, (id) => app.isDrink(id), app.dishesById);
  const ratio = Math.min(ml / WATER_GOAL_ML, 1);
  const add = async (amount) => {
    const meal = mealForHour(new Date().getHours());
    await store.addLog({ id: newId(), date: app.date, meal, createdAt: Date.now(), eatenAt: defaultTime(app, meal), ref: { type: 'water' }, ml: amount });
    toast(`水 ${amount}mL を記録しました`);
    rerender();
  };
  return h(
    'section',
    { class: 'card water-card' },
    h('div', { class: 'card-head' }, h('h2', {}, '水分'), h('span', { class: 'muted small' }, `目安 ${WATER_GOAL_ML.toLocaleString()}mL`)),
    h('div', { class: 'water-main' }, h('strong', {}, `${ml.toLocaleString()}`), h('span', { class: 'muted' }, ' mL')),
    h('div', { class: 'water-track' }, h('div', { class: 'water-fill', style: { width: `${ratio * 100}%` } })),
    h(
      'div',
      { class: 'water-actions' },
      h('button', { type: 'button', class: 'btn small ghost', onclick: () => add(200) }, '＋水 200mL'),
      h('button', { type: 'button', class: 'btn small ghost', onclick: () => add(500) }, '＋水 500mL'),
      h('a', { class: 'btn small ghost', href: '#/log' }, 'ほかの飲み物'),
    ),
    h('p', { class: 'muted small' }, 'お茶・コーヒー・ジュースなどの記録も合計しています。目安は食事以外に飲む量です。'),
  );
}

const burdenContext = (app) => ({ foodsById: app.foodsById, dishesById: app.dishesById, commonFor: (e) => app.commonFor(e) });

const BURDEN_TEXT = { good: 'だいじょうぶ', warn: 'そろそろ控えめに', bad: 'とりすぎ' };

/** 体への負担（甘い飲み物・お菓子の糖質、カフェイン、アルコール、食塩）を目安と比べて見せる */
function burdenSection(app, entries, totals, targets) {
  const b = burdenTotals(entries, burdenContext(app));
  const rows = [
    { key: 'sugar', value: b.sugar, ...BURDEN_LIMITS.sugar, extra: b.sugar > 0 ? `角砂糖 約${Math.round(b.sugar / 4)}個分` : '' },
    { key: 'caffeine', value: b.caffeine, ...BURDEN_LIMITS.caffeine, extra: b.caffeine > 0 ? `コーヒー 約${(b.caffeine / 90).toFixed(1)}杯分` : '' },
    { key: 'alcohol', value: b.alcohol, ...BURDEN_LIMITS.alcohol, extra: b.alcohol > 0 ? `ビール350mL 約${(b.alcohol / 14).toFixed(1)}本分` : '' },
    { key: 'salt', value: Math.round(totals.salt * 10) / 10, label: '食塩相当量', unit: 'g', limit: targets.salt, extra: '', source: '厚生労働省「日本人の食事摂取基準（2025年版）」' },
  ];
  const worst = rows.reduce((w, r) => Math.max(w, r.value / r.limit), 0);
  const overall = worst >= 1 ? 'bad' : worst >= 0.7 ? 'warn' : 'good';
  const HEAD = { good: '今日はからだにやさしい1日です', warn: '少しとりすぎに近づいています', bad: 'とりすぎているものがあります' };
  return h(
    'section',
    { class: `card burden-card ${overall}` },
    h('h2', {}, 'からだへの負担'),
    h('p', { class: `burden-head ${overall}` }, HEAD[overall]),
    h(
      'ul',
      { class: 'burden-list' },
      rows.map((r) => {
        const status = burdenStatus(r.value, r.limit);
        const pct = Math.min((r.value / r.limit) * 100, 150);
        return h(
          'li',
          {},
          h('div', { class: 'burden-label' }, h('span', {}, r.label), h('span', { class: `badge ${status === 'good' ? 'good' : status === 'warn' ? 'low' : 'over'}` }, BURDEN_TEXT[status])),
          h('div', { class: 'burden-track' }, h('div', { class: `burden-fill ${status}`, style: { width: `${(pct / 150) * 100}%` } }), h('div', { class: 'burden-limit', style: { left: `${(100 / 150) * 100}%` } })),
          h('div', { class: 'burden-nums small' }, h('span', {}, `${r.value}${r.unit} ／ 目安 ${r.limit}${r.unit}まで`), r.extra && h('span', { class: 'muted' }, r.extra)),
        );
      }),
    ),
    h('details', { class: 'small muted' }, h('summary', {}, '目安の出典'), h('ul', {}, rows.map((r) => h('li', {}, `${r.label}：${r.source}`)))),
  );
}

/** その日の食費（値段を入れた記録の合計）と、1日の予算 */
function todaySpend(entries, app) {
  const priced = entries.filter((e) => e.price != null);
  if (priced.length === 0) return null;
  const yen = priced.reduce((s, e) => s + e.price, 0);
  const budget = mealBudget(app.profile);
  const over = budget && yen > budget * 3;
  return h(
    'a',
    { class: `spend-line ${over ? 'over' : ''}`, href: '#/analysis' , onclick: () => sessionStorage.setItem('analysisMode', 'money') },
    `食費 ${yen.toLocaleString()}円`,
    budget ? h('span', { class: 'muted small' }, ` ／ 1日の予算 ${(budget * 3).toLocaleString()}円`) : null,
    ' →',
  );
}

/** マイ料理をワンタップで記録するときの値段（登録した値段、なければ買い物から計算した目安） */
function priceFields(app, d) {
  const est = priceEstimate(app, { kind: 'dish', id: d.id }, { servings: 1 });
  if (!est) return {};
  return { price: est.yen, priceSource: est.source === 'set' ? 'actual' : 'estimate' };
}

/**
 * カードをたためるようにする。カードの見出しを押すと開いたり閉じたりでき、開いているかどうかは覚えておく
 * @param {HTMLElement} section h2 の見出しを持つカード
 */
export function fold(section, key, { open = false, hint = '', prefix = 'homeOpen' } = {}) {
  const storeKey = `${prefix}:${key}`;
  const saved = localStorage.getItem(storeKey);
  const isOpen = saved == null ? open : saved === '1';
  const heading = section.querySelector('h2');
  const title = heading?.textContent ?? '';
  // カード自身は中身として残す（献立案のように、あとで自分の中身を描き直すカードがあるため）。
  // 見出しは summary に出すので、中身の先頭の h2 は CSS で隠す
  const cls = section.className;
  section.className = 'fold-body';
  const details = h(
    'details',
    { class: `${cls} fold`, open: isOpen },
    h('summary', {}, h('span', { class: 'fold-title' }, title), hint && h('span', { class: 'fold-hint muted small' }, hint), h('span', { class: 'fold-mark', 'aria-hidden': 'true' })),
    section,
  );
  details.addEventListener('toggle', () => localStorage.setItem(storeKey, details.open ? '1' : '0'));
  return details;
}

/** 主な入力の入口: 食べたもの・飲み物・買ったもの・マイ料理 */
function quickActions(empty) {
  const go = (kind) => () => sessionStorage.setItem('logKind', kind);
  return h(
    'section',
    { class: 'card quick-actions' },
    empty && h('p', { class: 'muted small' }, 'まだ今日の記録がありません。下のボタンから記録しましょう。'),
    h(
      'div',
      { class: 'qa-grid' },
      h('a', { class: 'qa-btn primary', href: '#/log', onclick: go('food') }, icon('log', 26), h('span', {}, '食べたものを記録')),
      h('a', { class: 'qa-btn', href: '#/log', onclick: go('drink') }, icon('plus', 26), h('span', {}, '飲み物・水を記録')),
      h('a', { class: 'qa-btn', href: '#/shopping' }, icon('cart', 26), h('span', {}, '買ったものを記録')),
      h('a', { class: 'qa-btn', href: '#/dishes?new=' }, icon('book', 26), h('span', {}, 'マイ料理を登録')),
    ),
  );
}
