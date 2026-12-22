// 分析画面: 期間の推移（エネルギー・食塩・体重）と、その日の栄養素の一覧
import { store } from '../db/store.js';
import { addDays } from '../domain/calc.js';
import { aiAvailable } from '../ai/gemini.js';
import { NUTRIENTS, formatAmount } from '../domain/nutrients.js';
import { clear, cssVar, h, toast } from './dom.js';
import { STATUS_TEXT, dateNav, openAdvice, statusOf } from './components.js';
import { renderMoney } from './money.js';
import { renderTiming } from './timing.js';
import { fold } from './home.js';

const charts = [];
let rangeDays = 7;
let analysisMode = 'nutrition';

export async function renderAnalysis(view, app) {
  const rerender = () => renderAnalysis(clear(view), app);
  const { targets, kind } = app.targetInfo;
  const requested = sessionStorage.getItem('analysisMode');
  if (requested) {
    analysisMode = requested;
    sessionStorage.removeItem('analysisMode');
  }
  view.append(dateNav(app, rerender));

  // 栄養・食費・食事の時間の切り替え
  view.append(
    h(
      'div',
      { class: 'segmented three mode-tabs', role: 'tablist', 'aria-label': '見るもの' },
      [
        ['nutrition', '栄養'],
        ['money', '食費'],
        ['time', '食事の時間'],
      ].map(([value, label]) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': String(analysisMode === value),
            onclick: () => {
              analysisMode = value;
              rerender();
            },
          },
          label,
        ),
      ),
    ),
  );
  if (analysisMode === 'money') return renderMoney(view, app, rerender);

  // 期間の切り替え
  view.append(
    h(
      'div',
      { class: 'segmented two', role: 'tablist', 'aria-label': '期間' },
      [7, 30].map((d) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': String(rangeDays === d),
            onclick: () => {
              rangeDays = d;
              rerender();
            },
          },
          `${d}日間`,
        ),
      ),
    ),
  );

  if (analysisMode === 'time') return renderTiming(view, app, rangeDays);

  const days = Array.from({ length: rangeDays }, (_, i) => addDays(app.date, i - rangeDays + 1));
  const [daily, weights] = await Promise.all([Promise.all(days.map((d) => app.totalsFor(d))), store.weightsBetween(days[0], days.at(-1))]);
  const labels = days.map((d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`);
  const recorded = daily.filter((d) => d.entries.length > 0);
  const avg = (key) => (recorded.length ? recorded.reduce((s, d) => s + d.totals[key], 0) / recorded.length : 0);

  // まとめの数字
  const avgEnergy = Math.round(avg('energy'));
  const avgSalt = avg('salt');
  view.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, `${rangeDays}日間のまとめ`),
      recorded.length === 0
        ? h('p', { class: 'muted' }, 'この期間の記録がありません。')
        : h(
            'div',
            { class: 'stat-row' },
            stat('記録した日', `${recorded.length}日`, `${rangeDays}日中`),
            stat('平均エネルギー', `${avgEnergy.toLocaleString()}`, `kcal（目標 ${targets.energy.toLocaleString()}）`, avgEnergy > targets.energy * 1.1 ? 'over' : avgEnergy < targets.energy * 0.8 ? 'low' : 'good'),
            stat('平均食塩', avgSalt.toFixed(1), `g（${targets.salt}g未満）`, avgSalt > targets.salt ? 'over' : 'good'),
          ),
    ),
  );

  const energyCanvas = h('canvas', { role: 'img', 'aria-label': `${rangeDays}日間のエネルギー摂取量` });
  const saltCanvas = h('canvas', { role: 'img', 'aria-label': `${rangeDays}日間の食塩相当量` });
  // カードはたためる（開いているかどうかは覚えておく）。たたんでいても見出しの下に一言出す
  const fa = (section, key, opts) => fold(section, key, { prefix: 'anaOpen', ...opts });
  const overSaltDays = recorded.filter((d) => d.totals.salt > targets.salt).length;
  view.append(
    fa(
      h(
        'section',
        { class: 'card' },
        h('h2', {}, 'エネルギー（kcal）'),
        legend([
          ['--good', '目標の範囲'],
          ['--warn', '少なめ'],
          ['--bad', '多め'],
          [null, '点線＝目標'],
        ]),
        h('div', { class: 'chart-box' }, energyCanvas),
      ),
      'energy',
      { open: true, hint: recorded.length ? `平均 ${avgEnergy.toLocaleString()} kcal／目標 ${targets.energy.toLocaleString()} kcal` : '' },
    ),
    fa(
      h(
        'section',
        { class: 'card' },
        h('h2', {}, '食塩相当量（g）'),
        legend([
          ['--c-salt', '目標未満'],
          ['--bad', '目標を超えた日'],
          [null, '点線＝上限の目標'],
        ]),
        h('div', { class: 'chart-box' }, saltCanvas),
      ),
      'salt',
      { hint: recorded.length ? `平均 ${avgSalt.toFixed(1)} g・目標を超えた日 ${overSaltDays}日` : '' },
    ),
  );

  // AIのアドバイス（集計を1回だけ送る。同じ期間・同じ記録なら前の答えを使う）
  if (recorded.length > 0 && aiAvailable()) view.append(fa(adviceCard(app, days, daily, targets), 'advice', { hint: '記録をもとにAIが食生活の一言アドバイス' }));

  // 体重
  const lastW = [...weights].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  view.append(fa(weightSection(app, days, labels, weights, rerender), 'weight', { hint: lastW ? `最近 ${lastW.kg} kg` : 'この期間の記録はまだありません' }));

  // その日の一覧表
  const { totals } = daily.at(-1);
  const lowCount = NUTRIENTS.filter((n) => statusOf(kind[n.key], (totals[n.key] / targets[n.key]) * 100) === 'low').length;
  view.append(
    fa(
      h(
      'section',
      { class: 'card' },
      h('h2', {}, 'この日の栄養素'),
      h('p', { class: 'muted small' }, '行を押すと、はたらきと多く含む食品がわかります。'),
      h(
        'table',
        { class: 'ntable' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '栄養素'), h('th', { scope: 'col' }, '摂取量'), h('th', { scope: 'col' }, '目標'), h('th', { scope: 'col' }, '達成率'))),
        h(
          'tbody',
          {},
          NUTRIENTS.map((n) => {
            const pct = (totals[n.key] / targets[n.key]) * 100;
            const status = statusOf(kind[n.key], pct);
            return h(
              'tr',
              { class: `${status} clickable`, tabindex: 0, onclick: () => openAdvice(app, n.key, { value: totals[n.key], target: targets[n.key], kind: kind[n.key] }), onkeydown: (e) => e.key === 'Enter' && e.currentTarget.click() },
              h('th', { scope: 'row' }, n.label),
              h('td', {}, formatAmount(n.key, totals[n.key])),
              h('td', {}, kind[n.key] === 'max' ? `${formatAmount(n.key, targets[n.key])}未満` : formatAmount(n.key, targets[n.key])),
              h('td', {}, `${Math.round(pct)}%`, h('small', {}, ` ${STATUS_TEXT[status]}`)),
            );
          }),
        ),
      ),
    ),
    'nutrients',
      { hint: daily.at(-1).entries.length ? `足りない栄養素 ${lowCount}つ` : 'この日の記録はありません' },
    ),
  );

  // グラフを描く
  requestAnimationFrame(() => {
    if (!window.Chart) return;
    while (charts.length) charts.pop().destroy();
    const Chart = window.Chart;
    Chart.defaults.font.size = 12;
    Chart.defaults.color = cssVar('--muted');
    const grid = cssVar('--line');
    const ink = cssVar('--ink');

    const energyColor = (v) => (v === 0 ? 'transparent' : v > targets.energy * 1.1 ? cssVar('--bad') : v < targets.energy * 0.8 ? cssVar('--warn') : cssVar('--good'));
    const saltColor = (v) => (v > targets.salt ? cssVar('--bad') : cssVar('--c-salt'));
    const baseOptions = (unit) => ({
      maintainAspectRatio: false,
      animation: { duration: 300 },
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: rangeDays > 7 ? 8 : 7 } },
        y: { beginAtZero: true, grid: { color: grid }, ticks: { maxTicksLimit: 5 } },
      },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${c.raw === null ? '記録なし' : `${c.raw.toLocaleString()} ${unit}`}` } },
      },
    });
    const bars = (canvas, key, colorOf, target, unit, digits) => {
      const data = daily.map((d) => (d.entries.length ? Math.round(d.totals[key] * 10 ** digits) / 10 ** digits : null));
      return new Chart(canvas, {
        data: {
          labels,
          datasets: [
            { type: 'bar', label: '摂取量', data, backgroundColor: data.map((v) => colorOf(v ?? 0)), borderRadius: 6, maxBarThickness: 26 },
            { type: 'line', label: '目標', data: days.map(() => target), borderColor: ink, borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0 },
          ],
        },
        options: baseOptions(unit),
      });
    };
    charts.push(bars(energyCanvas, 'energy', energyColor, targets.energy, 'kcal', 0));
    charts.push(bars(saltCanvas, 'salt', saltColor, targets.salt, 'g', 1));

    const weightCanvas = view.querySelector('#weight-chart');
    if (weightCanvas) {
      const byDate = new Map(weights.map((w) => [w.date, w.kg]));
      charts.push(
        new Chart(weightCanvas, {
          type: 'line',
          data: {
            labels,
            datasets: [{ label: '体重', data: days.map((d) => byDate.get(d) ?? null), borderColor: cssVar('--accent'), backgroundColor: cssVar('--accent'), spanGaps: true, tension: 0.25, pointRadius: 4, pointHoverRadius: 6 }],
          },
          options: { ...baseOptions('kg'), scales: { x: baseOptions().scales.x, y: { grid: { color: grid }, ticks: { maxTicksLimit: 5 }, grace: 1 } } },
        }),
      );
    }
  });
}

function stat(label, value, unit, status) {
  return h('div', { class: `stat ${status ?? ''}` }, h('span', { class: 'muted small' }, label), h('strong', {}, value), h('span', { class: 'muted small' }, unit));
}

function legend(items) {
  return h(
    'ul',
    { class: 'legend' },
    items.map(([color, label]) => h('li', {}, color ? h('span', { class: 'dot', style: { background: `var(${color})` } }) : h('span', { class: 'dash' }), label)),
  );
}

function weightSection(app, days, labels, weights, rerender) {
  const today = weights.find((w) => w.date === app.date);
  const input = h('input', { type: 'number', inputmode: 'decimal', min: 20, max: 300, step: 0.1, value: today?.kg ?? app.profile.weightKg ?? '', 'aria-label': '体重（kg）', placeholder: '例：62.5' });
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  const change = sorted.length >= 2 ? sorted.at(-1).kg - sorted[0].kg : null;

  return h(
    'section',
    { class: 'card' },
    h('h2', {}, '体重'),
    h(
      'form',
      {
        class: 'weight-form',
        onsubmit: async (e) => {
          e.preventDefault();
          const kg = Number(input.value);
          if (!(kg > 20 && kg < 300)) return toast('体重を正しく入力してください');
          await store.saveWeight(app.date, kg);
          // 今日の体重は、目標エネルギーの計算にも使う
          if (app.date === app.todayKey) {
            const profile = { ...app.profile, weightKg: kg };
            await store.saveProfile(profile);
            app.setProfile(profile);
          }
          toast('体重を記録しました');
          rerender();
        },
      },
      h('label', { class: 'field inline' }, h('span', { class: 'field-label' }, labels.at(-1)), input, h('span', {}, 'kg')),
      h('button', { class: 'btn primary small', type: 'submit' }, today ? '更新' : '記録'),
    ),
    sorted.length === 0
      ? h('p', { class: 'muted small' }, 'この期間の記録はまだありません。毎朝同じタイミングで量ると、変化がわかりやすくなります。')
      : h('div', {}, change !== null && h('p', { class: 'small' }, `この期間で ${change > 0 ? '+' : ''}${change.toFixed(1)} kg`), h('div', { class: 'chart-box' }, h('canvas', { id: 'weight-chart', role: 'img', 'aria-label': '体重の推移' }))),
  );
}

/** 期間の記録を集計して、AIに食生活のアドバイスをもらう */
export function adviceSummary(app, days, daily, targets) {
  const recorded = daily.filter((d) => d.entries.length > 0);
  const avg = (key) => recorded.reduce((s, d) => s + (d.totals[key] ?? 0), 0) / recorded.length;
  const nutrients = NUTRIENTS.filter((n) => targets[n.key] != null).map((n) => ({
    name: n.label,
    unit: n.unit,
    average: Math.round(avg(n.key) * 10 ** n.digits) / 10 ** n.digits,
    target: targets[n.key],
    kind: n.key === 'salt' ? '上限（これ未満が目標）' : '目標',
  }));
  const counts = new Map();
  for (const d of recorded) for (const e of d.entries) if (e.ref.type !== 'water') counts.set(app.entryName(e), (counts.get(app.entryName(e)) ?? 0) + 1);
  const frequent = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([name, n]) => `${name}×${n}`);
  return { period: `${days[0]}〜${days.at(-1)}`, days: days.length, recorded_days: recorded.length, goal: app.profile?.goal ?? 'health', nutrients_per_day: nutrients, frequent_foods: frequent };
}

function adviceCard(app, days, daily, targets) {
  const summary = adviceSummary(app, days, daily, targets);
  const cacheKey = `aiAdvice:${summary.period}:${daily.reduce((s, d) => s + d.entries.length, 0)}`;
  const box = h('div', { class: 'ai-advice' });
  const show = (r) =>
    box.replaceChildren(
      h('p', {}, h('strong', {}, r.headline)),
      r.good?.length > 0 && h('p', { class: 'small' }, h('span', { class: 'have' }, 'よかった点')),
      r.good?.length > 0 && h('ul', { class: 'small' }, r.good.map((g) => h('li', {}, g))),
      r.improve?.length > 0 && h('p', { class: 'small' }, h('span', { class: 'missing' }, 'こうするともっとよくなる')),
      r.improve?.length > 0 && h('ul', { class: 'small' }, r.improve.map((x) => h('li', {}, h('strong', {}, x.point), '：', x.how))),
      h('p', { class: 'muted small' }, 'AI（Gemini）のアドバイスです。病気の治療中の方は医師や管理栄養士に相談してください。'),
    );
  const ask = async () => {
    box.replaceChildren(h('div', { class: 'ai-busy' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('span', {}, 'AIが記録を見ています…')));
    try {
      const { weeklyAdvice } = await import('../ai/features.js');
      const r = await weeklyAdvice(summary);
      localStorage.setItem(cacheKey, JSON.stringify(r));
      show(r);
    } catch (err) {
      console.error(err);
      box.replaceChildren(h('p', { class: 'scan-error small' }, err.message || 'AIに聞けませんでした'), button);
    }
  };
  const button = h('button', { type: 'button', class: 'btn ghost block', onclick: ask }, `${days.length}日間の記録からAIにアドバイスをもらう`);
  const cached = JSON.parse(localStorage.getItem(cacheKey) ?? 'null');
  if (cached) show(cached);
  else box.append(button);
  return h('section', { class: 'card' }, h('h2', {}, 'AIのアドバイス'), box);
}
