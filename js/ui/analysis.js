// 分析画面: 直近7日間の推移と、その日の栄養素の一覧
import { addDays } from '../domain/calc.js';
import { NUTRIENTS, formatAmount } from '../domain/nutrients.js';
import { clear, cssVar, h } from './dom.js';
import { dateNav, statusOf } from './components.js';

const charts = [];

export async function renderAnalysis(view, app) {
  const rerender = () => renderAnalysis(clear(view), app);
  const { targets, kind } = app.targetInfo;
  view.append(dateNav(app, rerender));

  // 選んだ日を最後とする7日分
  const days = Array.from({ length: 7 }, (_, i) => addDays(app.date, i - 6));
  const daily = await Promise.all(days.map((d) => app.totalsFor(d)));
  const labels = days.map((d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`);
  const recorded = daily.filter((d) => d.entries.length > 0);

  const energyCanvas = h('canvas', { role: 'img', 'aria-label': '直近7日間のエネルギー摂取量' });
  const saltCanvas = h('canvas', { role: 'img', 'aria-label': '直近7日間の食塩相当量' });
  const avg = (key) => (recorded.length ? recorded.reduce((s, d) => s + d.totals[key], 0) / recorded.length : 0);

  view.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, '直近7日間'),
      recorded.length === 0
        ? h('p', { class: 'muted' }, 'この期間の記録がありません。')
        : h('p', { class: 'muted small' }, `記録した${recorded.length}日の平均：${Math.round(avg('energy')).toLocaleString()} kcal・食塩 ${avg('salt').toFixed(1)} g`),
      h('h3', {}, 'エネルギー（kcal）'),
      h('div', { class: 'chart-box' }, energyCanvas),
      h('h3', {}, '食塩相当量（g）'),
      h('div', { class: 'chart-box' }, saltCanvas),
    ),
  );

  // その日の一覧表
  const { totals } = daily.at(-1);
  view.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, 'この日の栄養素'),
      h(
        'table',
        { class: 'ntable' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '栄養素'), h('th', { scope: 'col' }, '摂取量'), h('th', { scope: 'col' }, '目標'), h('th', { scope: 'col' }, '達成率'))),
        h(
          'tbody',
          {},
          NUTRIENTS.map((n) => {
            const pct = (totals[n.key] / targets[n.key]) * 100;
            return h(
              'tr',
              { class: statusOf(kind[n.key], pct) },
              h('th', { scope: 'row' }, n.label),
              h('td', {}, formatAmount(n.key, totals[n.key])),
              h('td', {}, kind[n.key] === 'max' ? `${formatAmount(n.key, targets[n.key])}未満` : formatAmount(n.key, targets[n.key])),
              h('td', {}, `${Math.round(pct)}%`),
            );
          }),
        ),
      ),
    ),
  );

  requestAnimationFrame(() => {
    if (!window.Chart) return;
    while (charts.length) charts.pop().destroy();
    const grid = cssVar('--line');
    const text = cssVar('--muted');
    const makeChart = (canvas, key, color, target, targetLabel) =>
      new window.Chart(canvas, {
        data: {
          labels,
          datasets: [
            { type: 'bar', label: '摂取量', data: daily.map((d) => Math.round(d.totals[key] * 10) / 10), backgroundColor: color, borderRadius: 6, maxBarThickness: 28 },
            { type: 'line', label: targetLabel, data: days.map(() => target), borderColor: cssVar('--ink'), borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0 },
          ],
        },
        options: {
          maintainAspectRatio: false,
          animation: { duration: 300 },
          scales: { x: { grid: { display: false }, ticks: { color: text } }, y: { beginAtZero: true, grid: { color: grid }, ticks: { color: text } } },
          plugins: { legend: { labels: { color: text, boxWidth: 12 } } },
        },
      });
    charts.push(makeChart(energyCanvas, 'energy', cssVar('--accent'), targets.energy, '目標'));
    charts.push(makeChart(saltCanvas, 'salt', cssVar('--c-salt'), targets.salt, '上限の目標'));
  });
}
