// 食費の画面（分析の中）: 月はカレンダー、年は月ごとのグラフで見る
import { store } from '../db/store.js';
import { mealBudget, householdSize } from '../domain/goals.js';
import { monthGrid, spendByDate, spendByMonth, spendByPlace, summarizeSpend } from '../domain/money.js';
import { cssVar, h } from './dom.js';

let mode = 'month';
let source = 'eaten'; // eaten: 食べた分（記録の値段） / shopping: 買い物
let chart;

export async function renderMoney(view, app, rerender) {
  const year = Number(app.moneyCursor?.year ?? app.date.slice(0, 4));
  const month = Number(app.moneyCursor?.month ?? app.date.slice(5, 7));
  const setCursor = (y, m) => {
    app.moneyCursor = { year: y, month: m };
    rerender();
  };
  const budgetMeal = mealBudget(app.profile);
  const dailyBudget = budgetMeal ? budgetMeal * 3 : null;
  const pending = sessionStorage.getItem('moneySource');
  if (pending) {
    source = pending;
    sessionStorage.removeItem('moneySource');
  }
  const fetchRange = (from, to) => (source === 'shopping' ? store.purchasesBetween(from, to) : store.logsBetween(from, to));
  const tabs = (label, items, current, set) =>
    h(
      'div',
      { class: 'segmented two', role: 'tablist', 'aria-label': label },
      items.map(([value, text]) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': String(current === value),
            onclick: () => {
              set(value);
              rerender();
            },
          },
          text,
        ),
      ),
    );

  view.append(
    tabs('食費の数え方', [['eaten', '食べた分'], ['shopping', '買い物']], source, (v) => (source = v)),
    h(
      'p',
      { class: 'muted small source-note' },
      source === 'shopping' ? 'スーパーなどで買った食材の合計です（買い物の画面で記録）。' : '食事の記録に入れた値段の合計です。自炊の料理は、買い物の値段から計算した目安が入ります。',
      source === 'shopping' && h('a', { href: '#/shopping' }, ' 買い物を記録 →'),
    ),
  );
  view.append(
    h(
      'div',
      { class: 'segmented two', role: 'tablist', 'aria-label': '食費の期間' },
      [
        ['month', '月'],
        ['year', '年'],
      ].map(([value, label]) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': String(mode === value),
            onclick: () => {
              mode = value;
              rerender();
            },
          },
          label,
        ),
      ),
    ),
  );

  if (mode === 'month') {
    const pad = (n) => String(n).padStart(2, '0');
    const from = `${year}-${pad(month)}-01`;
    const to = `${year}-${pad(month)}-${pad(new Date(year, month, 0).getDate())}`;
    const logs = await fetchRange(from, to);
    const byDate = spendByDate(logs);
    const estimated = source === 'eaten' ? logs.filter((l) => l.price != null && l.priceSource === 'estimate').reduce((s, l) => s + l.price, 0) : 0;
    const weeks = monthGrid(year, month);
    const sum = summarizeSpend(byDate, weeks.flat().filter(Boolean));
    const byPlace = source === 'eaten' ? spendByPlace(logs) : null;
    const prev = month === 1 ? [year - 1, 12] : [year, month - 1];
    const next = month === 12 ? [year + 1, 1] : [year, month + 1];

    view.append(
      h(
        'section',
        { class: 'card' },
        h(
          'div',
          { class: 'cal-head' },
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': '前の月', onclick: () => setCursor(...prev) }, '‹'),
          h('h2', {}, `${year}年${month}月の食費`),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': '次の月', onclick: () => setCursor(...next) }, '›'),
        ),
        h(
          'div',
          { class: 'stat-row money-stats' },
          h('div', { class: 'stat' }, h('span', { class: 'muted small' }, '合計'), h('strong', {}, `${sum.total.toLocaleString()}円`), estimated > 0 && h('span', { class: 'muted small' }, `うち目安 ${estimated.toLocaleString()}円`)),
          h('div', { class: 'stat' }, h('span', { class: 'muted small' }, '1日の平均'), h('strong', {}, `${sum.perDay.toLocaleString()}円`), h('span', { class: 'muted small' }, `記録 ${sum.days}日`)),
          h(
            'div',
            { class: `stat ${dailyBudget && sum.perDay > dailyBudget ? 'over' : 'good'}` },
            h('span', { class: 'muted small' }, '1日の予算'),
            h('strong', {}, dailyBudget ? `${dailyBudget.toLocaleString()}円` : '—'),
            h('span', { class: 'muted small' }, dailyBudget ? '年収から計算' : 'マイページで年収を入れると表示'),
          ),
        ),
        byPlace && byPlace.out + byPlace.home > 0 && placeBar(byPlace),
        h(
          'table',
          { class: 'money-cal' },
          h('thead', {}, h('tr', {}, ['日', '月', '火', '水', '木', '金', '土'].map((d) => h('th', { scope: 'col' }, d)))),
          h(
            'tbody',
            {},
            weeks.map((week) =>
              h(
                'tr',
                {},
                week.map((key) => {
                  if (!key) return h('td', {});
                  const yen = byDate.get(key);
                  const level = yen == null ? '' : dailyBudget && yen > dailyBudget ? 'over' : 'has';
                  return h(
                    'td',
                    {},
                    h(
                      'button',
                      {
                        type: 'button',
                        class: `money-day ${level} ${key === app.todayKey ? 'today' : ''}`,
                        'aria-label': `${Number(key.slice(8))}日 ${yen != null ? `${yen}円` : '記録なし'}`,
                        onclick: () => {
                          app.date = key;
                          app.go('log');
                        },
                      },
                      h('span', { class: 'money-date' }, Number(key.slice(8))),
                      h('span', { class: 'money-yen' }, yen != null ? yen.toLocaleString() : ''),
                    ),
                  );
                }),
              ),
            ),
          ),
        ),
        h('p', { class: 'muted small' }, `値段を入れた記録だけを合計しています。日付を押すと、その日の記録を開けます。${dailyBudget ? '予算を超えた日は赤で表示します。' : ''}`),
      ),
    );
    return;
  }

  // 年
  const logs = await fetchRange(`${year}-01-01`, `${year}-12-31`);
  const months = spendByMonth(logs, year);
  const total = months.reduce((s, v) => s + v, 0);
  const used = months.filter((v) => v > 0).length;
  const people = householdSize(app.profile);
  const canvas = h('canvas', { id: 'money-chart', 'aria-label': '月ごとの食費' });
  view.append(
    h(
      'section',
      { class: 'card' },
      h(
        'div',
        { class: 'cal-head' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': '前の年', onclick: () => setCursor(year - 1, month) }, '‹'),
        h('h2', {}, `${year}年の食費`),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': '次の年', onclick: () => setCursor(year + 1, month) }, '›'),
      ),
      h(
        'div',
        { class: 'stat-row money-stats' },
        h('div', { class: 'stat' }, h('span', { class: 'muted small' }, '1年の合計'), h('strong', {}, `${total.toLocaleString()}円`)),
        h('div', { class: 'stat' }, h('span', { class: 'muted small' }, '1か月の平均'), h('strong', {}, `${(used ? Math.round(total / used) : 0).toLocaleString()}円`), h('span', { class: 'muted small' }, `記録 ${used}か月`)),
        h('div', { class: 'stat' }, h('span', { class: 'muted small' }, '1か月の予算'), h('strong', {}, budgetMeal ? `${(budgetMeal * 90 * people).toLocaleString()}円` : '—'), h('span', { class: 'muted small' }, people > 1 ? '家族の分' : '1人分')),
      ),
      h('div', { class: 'chart-box' }, canvas),
      h('p', { class: 'muted small' }, '月ごとの食費です。予算は「手取りの約15%を食費にする」目安で計算しています。'),
    ),
  );
  chart?.destroy();
  if (window.Chart) {
    chart = new window.Chart(canvas, {
      type: 'bar',
      data: {
        labels: months.map((_, i) => `${i + 1}月`),
        datasets: [{ label: '食費（円）', data: months, backgroundColor: cssVar('--accent'), borderRadius: 6 }],
      },
      options: {
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.parsed.y.toLocaleString()}円` } } },
        scales: { y: { beginAtZero: true, ticks: { callback: (v) => `${Number(v).toLocaleString()}` } } },
      },
    });
  }
}

/** 外食と自炊の食費の割合 */
function placeBar({ out, home, other }) {
  const total = out + home + other;
  const pct = (v) => `${Math.round((v / total) * 100)}%`;
  return h(
    'div',
    { class: 'place-bar' },
    h('div', { class: 'place-bar-track', role: 'img', 'aria-label': `外食 ${out}円、自炊 ${home}円` }, h('span', { class: 'out', style: `width:${pct(out)}` }), h('span', { class: 'home', style: `width:${pct(home)}` })),
    h('p', { class: 'small' }, h('span', { class: 'tag place-out' }, '外食'), ` ${out.toLocaleString()}円（${pct(out)}）　`, h('span', { class: 'tag place-home' }, '自炊'), ` ${home.toLocaleString()}円（${pct(home)}）`, other > 0 ? h('span', { class: 'muted' }, `　分けていない記録 ${other.toLocaleString()}円`) : ''),
  );
}
