// ホーム画面: 今日の摂取量、栄養素の達成率、次の食事のおすすめ
import { newId, store } from '../db/store.js';
import { pfcRatio } from '../domain/calc.js';
import { NUTRIENT_BY_KEY, NUTRIENT_KEYS } from '../domain/nutrients.js';
import { nextMealLabel, recommend } from '../domain/recommend.js';
import { clear, cssVar, h, toast } from './dom.js';
import { MEALS, dateNav, emptyState, mealForHour, nutrientBar } from './components.js';

let pfcChart;

export async function renderHome(view, app) {
  const rerender = () => renderHome(clear(view), app);
  const { entries, totals } = await app.totalsFor(app.date);
  const { targets, kind, ranges } = app.targetInfo;
  const isToday = app.date === app.todayKey;

  view.append(dateNav(app, rerender));

  // エネルギーのまとめ
  const eaten = Math.round(totals.energy);
  const left = targets.energy - eaten;
  const ratio = Math.min(eaten / targets.energy, 1.2);
  view.append(
    h(
      'section',
      { class: 'card energy-card' },
      h('div', { class: 'energy-main' }, h('span', { class: 'energy-num' }, eaten.toLocaleString()), h('span', { class: 'energy-unit' }, `/ ${targets.energy.toLocaleString()} kcal`)),
      h('div', { class: 'energy-track' }, h('div', { class: `energy-fill ${ratio > 1.1 ? 'over' : ''}`, style: { width: `${(ratio / 1.2) * 100}%` } })),
      h('p', { class: 'muted' }, left >= 0 ? `あと ${left.toLocaleString()} kcal` : `${(-left).toLocaleString()} kcal オーバー`),
    ),
  );

  if (entries.length === 0) {
    view.append(
      h(
        'section',
        { class: 'card' },
        emptyState(isToday ? 'まだ今日の記録がありません。食べたものを記録してみましょう。' : 'この日の記録はありません。', h('a', { class: 'btn primary', href: '#/log' }, '記録する')),
      ),
    );
  }

  // 次の食事のおすすめ（今日のみ）
  if (isToday && entries.length > 0) view.append(recommendSection(app, totals, targets, rerender));

  // 栄養素の達成率
  const list = h('ul', { class: 'nbars' });
  for (const key of NUTRIENT_KEYS) {
    if (key === 'energy') continue;
    list.append(nutrientBar(key, totals[key], targets[key], kind[key]));
  }
  view.append(h('section', { class: 'card' }, h('h2', {}, '栄養素の達成率'), h('p', { class: 'muted small' }, '縦線が1日の目標（食事摂取基準2025年版）です。'), list));

  // PFCバランス
  if (entries.length > 0) view.append(pfcSection(totals, targets, ranges));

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
            h('a', { href: '#/log', onclick: () => sessionStorage.setItem('meal', m.key) }, h('span', { class: 'meal-name' }, m.label), h('span', { class: 'muted' }, m.items.length ? m.items.map((e) => e.label ?? app.entryName(e)).join('、') : '未記録')),
          ),
        ),
      ),
    ),
  );
}

function recommendSection(app, totals, targets, rerender) {
  const hour = new Date().getHours();
  const { focus, items } = recommend(totals, targets, app.candidates());
  const section = h('section', { class: 'card recommend' }, h('h2', {}, `${nextMealLabel(hour)}のおすすめ`));

  if (focus.length === 0) {
    section.append(h('p', {}, 'ビタミン・ミネラルは目標近くまでとれています。この調子です。'));
    return section;
  }
  section.append(
    h('p', { class: 'muted small' }, '不足している栄養素：', focus.map((f) => `${NUTRIENT_BY_KEY[f.key].label}（あと${Math.round(f.ratio * 100)}%）`).join('、')),
  );
  const meal = hour >= 20 ? 'breakfast' : mealForHour(hour);
  const list = h('ul', { class: 'rec-list' });
  for (const item of items) {
    const reason = `${NUTRIENT_BY_KEY[item.reason.key].label}の不足分の約${Math.round(item.reason.coverage * 100)}%を補えます`;
    const canAdd = hour < 20 && item.source === 'common';
    list.append(
      h(
        'li',
        { class: 'rec-item' },
        h('div', {}, h('strong', {}, item.name), h('span', { class: 'muted small' }, ` ${item.portion}`), h('p', { class: 'small' }, reason)),
        canAdd &&
          h(
            'button',
            {
              class: 'btn small',
              type: 'button',
              onclick: async () => {
                const c = app.common.find((x) => x.id === item.id);
                await store.addLog({ id: newId(), date: app.date, meal, ref: { type: 'food', id: c.id }, grams: c.grams, label: c.name, createdAt: Date.now() });
                toast(`${c.name}を記録しました`);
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

function pfcSection(totals, targets, ranges) {
  const r = pfcRatio(totals);
  const canvas = h('canvas', { width: 160, height: 160, role: 'img', 'aria-label': `PFCバランス たんぱく質${Math.round(r.protein)}% 脂質${Math.round(r.fat)}% 炭水化物${Math.round(r.carbs)}%` });
  const pct = (g, kcalPerG) => Math.round(((g * kcalPerG) / targets.energy) * 100);
  const legend = [
    ['protein', 'たんぱく質', r.protein, `${pct(ranges.protein[0], 4)}〜${pct(ranges.protein[1], 4)}%`, '--c-protein'],
    ['fat', '脂質', r.fat, '20〜30%', '--c-fat'],
    ['carbs', '炭水化物', r.carbs, '50〜65%', '--c-carbs'],
  ];
  const section = h(
    'section',
    { class: 'card' },
    h('h2', {}, 'PFCバランス'),
    h(
      'div',
      { class: 'pfc' },
      h('div', { class: 'pfc-chart' }, canvas),
      h(
        'ul',
        { class: 'pfc-legend' },
        legend.map(([, label, value, goal, color]) =>
          h('li', {}, h('span', { class: 'dot', style: { background: `var(${color})` } }), h('span', {}, label), h('strong', {}, `${Math.round(value)}%`), h('small', { class: 'muted' }, `目標 ${goal}`)),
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
        datasets: [{ data: legend.map((l) => l[2]), backgroundColor: legend.map((l) => cssVar(l[4])), borderWidth: 0 }],
      },
      options: { cutout: '62%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${c.label} ${Math.round(c.raw)}%` } } }, animation: { duration: 400 } },
    });
  });
  return section;
}
