// 食事の時間: その日のタイムライン（ホーム）と、期間の傾向（分析）
import { addDays, entryVector, toRecord } from '../domain/calc.js';
import { PROTEIN_PER_MEAL_PER_KG, PROTEIN_SPACING, formatDuration, formatMinutes, mealEvents, minutesSinceLast } from '../domain/timing.js';
import { cssVar, h } from './dom.js';

let chart;

const nutrientsOf = (app) => (e) => toRecord(entryVector(e, app.foodsById, app.dishesById));

/** ホームに出す、その日の食事のタイムライン */
export function timelineSection(app, entries) {
  const events = mealEvents(entries, nutrientsOf(app));
  if (events.length === 0) return null;
  const isMuscle = app.profile.goal === 'muscle';
  const proteinGoal = Math.round(app.targetInfo.meta.weight * PROTEIN_PER_MEAL_PER_KG);
  const now = new Date();
  const since = app.date === app.todayKey ? minutesSinceLast(events, now.getHours() * 60 + now.getMinutes()) : null;
  const window_ = events.at(-1).end - events[0].start;

  const items = [];
  events.forEach((ev, i) => {
    if (ev.gap != null) {
      const ok = isMuscle ? ev.gap >= PROTEIN_SPACING[0] - 30 && ev.gap <= PROTEIN_SPACING[1] + 60 : null;
      items.push(h('li', { class: 'tl-gap' }, h('span', {}, `${formatDuration(ev.gap)}あけて`), isMuscle && h('span', { class: `badge ${ok ? 'good' : 'low'}` }, ok ? '間隔ちょうどよい' : ev.gap < PROTEIN_SPACING[0] ? '間隔が短め' : '間隔が長め')));
    }
    const enough = ev.protein >= proteinGoal;
    items.push(
      h(
        'li',
        { class: 'tl-event' },
        h('span', { class: 'tl-time' }, formatMinutes(ev.start)),
        h('span', { class: 'tl-dot-wrap' }, h('span', { class: 'tl-dot', style: { width: `${10 + Math.min(ev.energy / 40, 22)}px`, height: `${10 + Math.min(ev.energy / 40, 22)}px` } })),
        h(
          'div',
          { class: 'tl-body' },
          h('div', { class: 'tl-line' }, h('strong', {}, `${Math.round(ev.energy)}kcal`), h('span', { class: 'muted small' }, `たんぱく質 ${Math.round(ev.protein)}g`)),
          isMuscle && h('span', { class: `badge ${enough ? 'good' : 'low'}` }, enough ? `${proteinGoal}g以上` : `あと${Math.round(proteinGoal - ev.protein)}g`),
          h('p', { class: 'muted small tl-names' }, ev.entries.map((e) => app.entryName(e)).join('、')),
        ),
      ),
    );
  });

  return h(
    'section',
    { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, '食事の時間'), h('span', { class: 'muted small' }, events.length > 1 ? `${events.length}回・${formatDuration(window_)}の間に食べました` : `${events.length}回`)),
    since != null && h('p', { class: 'tl-since' }, `最後に食べてから ${formatDuration(since)}`),
    h('ul', { class: 'timeline' }, items),
    h(
      'p',
      { class: 'muted small' },
      isMuscle
        ? `筋トレ中は、1回の食事でたんぱく質を体重1kgあたり0.25g（あなたは約${proteinGoal}g）、3〜4時間おきにとるのがよいとされています（国際スポーツ栄養学会 2017）。`
        : '時間は記録画面で、食べたものの名前を押すと直せます。',
    ),
  );
}

/** 分析: 期間中の食事の時間の散らばりと、平均 */
export async function renderTiming(view, app, rangeDays) {
  const days = Array.from({ length: rangeDays }, (_, i) => addDays(app.date, i - rangeDays + 1));
  const daily = await Promise.all(days.map((d) => app.totalsFor(d)));
  const perDay = daily.map((d) => mealEvents(d.entries, nutrientsOf(app)));
  const withMeals = perDay.filter((ev) => ev.length > 0);
  const avg = (arr) => (arr.length ? Math.round(arr.reduce((s, v) => s + v, 0) / arr.length) : null);
  const firstAvg = avg(withMeals.map((ev) => ev[0].start));
  const lastAvg = avg(withMeals.map((ev) => ev.at(-1).end));
  const countAvg = withMeals.length ? (withMeals.reduce((s, ev) => s + ev.length, 0) / withMeals.length).toFixed(1) : '—';
  const gaps = withMeals.flatMap((ev) => ev.map((e) => e.gap).filter((g) => g != null));

  const canvas = h('canvas', { id: 'timing-chart', 'aria-label': '食事の時間の散らばり' });
  view.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, `${rangeDays}日間の食事の時間`),
      withMeals.length === 0
        ? h('p', { class: 'muted' }, '時間つきの記録がありません。記録するときに「食べた時間」が入ります。')
        : h(
            'div',
            { class: 'stat-row' },
            h('div', { class: 'stat' }, h('span', { class: 'muted small' }, '最初の食事'), h('strong', {}, formatMinutes(firstAvg)), h('span', { class: 'muted small' }, '平均')),
            h('div', { class: 'stat' }, h('span', { class: 'muted small' }, '最後の食事'), h('strong', {}, formatMinutes(lastAvg)), h('span', { class: 'muted small' }, '平均')),
            h('div', { class: 'stat' }, h('span', { class: 'muted small' }, '1日の回数'), h('strong', {}, `${countAvg}回`), h('span', { class: 'muted small' }, gaps.length ? `間隔 平均${formatDuration(avg(gaps))}` : '')),
          ),
      h('div', { class: 'chart-box tall' }, canvas),
      h('p', { class: 'muted small' }, '丸の大きさは、その食事のエネルギーの量です。毎日の時間がそろっているほど、生活のリズムが整っています。'),
    ),
  );
  chart?.destroy();
  if (!window.Chart) return;
  const points = perDay.flatMap((events, i) => events.map((ev) => ({ x: i, y: ev.start / 60, r: 4 + Math.min(ev.energy / 80, 12), kcal: Math.round(ev.energy) })));
  chart = new window.Chart(canvas, {
    type: 'bubble',
    data: { datasets: [{ data: points, backgroundColor: `${cssVar('--accent')}aa`, borderColor: cssVar('--accent') }] },
    options: {
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${formatMinutes(Math.round(c.raw.y * 60))}・${c.raw.kcal}kcal` } } },
      scales: {
        x: { min: -0.5, max: rangeDays - 0.5, afterBuildTicks: (axis) => { axis.ticks = days.map((_, i) => ({ value: i })); }, ticks: { autoSkip: true, maxRotation: 0, callback: (v) => (Number.isInteger(v) && days[v] ? `${Number(days[v].slice(5, 7))}/${Number(days[v].slice(8))}` : '') } },
        y: { min: 3, max: 27, reverse: true, ticks: { stepSize: 3, callback: (v) => `${v % 24}時` } },
      },
    },
  });
}
