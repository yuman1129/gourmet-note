// 複数の画面で使う部品
import { store } from '../db/store.js';
import { addDays } from '../domain/calc.js';
import { ADVICE, topSources } from '../domain/advice.js';
import { NUTRIENT_BY_KEY, formatAmount } from '../domain/nutrients.js';
import { formatDateLabel, h, openSheet } from './dom.js';
import { icon } from './icons.js';

// 食事ごとのふつうの時間（記録するときの初期値）
export const MEAL_TIMES = { breakfast: '07:30', lunch: '12:30', dinner: '19:00', snack: '15:00' };

/** 記録の初期の時間: 今日のいまの食事なら今の時刻、それ以外はふつうの時間 */
export function defaultTime(app, meal) {
  const now = new Date();
  if (app.date === app.todayKey && mealForHour(now.getHours()) === meal) {
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }
  return MEAL_TIMES[meal] ?? '12:00';
}

export const MEALS = [
  { key: 'breakfast', label: '朝食' },
  { key: 'lunch', label: '昼食' },
  { key: 'dinner', label: '夕食' },
  { key: 'snack', label: '間食' },
];

export function mealForHour(hour) {
  if (hour < 10) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour >= 17) return 'dinner';
  return 'snack';
}

/** 日付の切り替え（‹ 今日 12月22日（火） ›）。日付を押すとカレンダーが開く */
export function dateNav(app, onChange) {
  const isToday = app.date === app.todayKey;
  const move = (days) => {
    app.date = addDays(app.date, days);
    onChange();
  };
  return h(
    'div',
    { class: 'date-nav' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': '前の日', onclick: () => move(-1) }, icon('chevronLeft')),
    h(
      'button',
      { class: 'date-label', type: 'button', 'aria-label': 'カレンダーで日付を選ぶ', onclick: () => openCalendar(app, onChange) },
      formatDateLabel(app.date, app.todayKey),
      icon('calendar', 18),
    ),
    h('div', { class: 'date-nav-right' }, !isToday && h('button', { class: 'btn small ghost', type: 'button', onclick: () => ((app.date = app.todayKey), onChange()) }, '今日'), h('button', { class: 'icon-btn', type: 'button', 'aria-label': '次の日', disabled: isToday, onclick: () => move(1) }, icon('chevronRight'))),
  );
}

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

/** 月のカレンダー。記録がある日に印をつける */
async function openCalendar(app, onChange) {
  let [y, m] = app.date.split('-').map(Number);
  const body = h('div', { class: 'calendar' });

  const draw = async () => {
    const first = `${y}-${String(m).padStart(2, '0')}-01`;
    const days = new Date(y, m, 0).getDate();
    const last = `${y}-${String(m).padStart(2, '0')}-${String(days).padStart(2, '0')}`;
    const recorded = await store.logDates(first, last);
    const offset = new Date(y, m - 1, 1).getDay();
    const cells = [];
    for (let i = 0; i < offset; i++) cells.push(h('span', {}));
    for (let d = 1; d <= days; d++) {
      const key = addDays(first, d - 1);
      const future = key > app.todayKey;
      cells.push(
        h(
          'button',
          {
            type: 'button',
            class: ['cal-day', key === app.date && 'selected', key === app.todayKey && 'today', recorded.has(key) && 'has-log'].filter(Boolean).join(' '),
            disabled: future,
            'aria-label': `${m}月${d}日${recorded.has(key) ? '（記録あり）' : ''}`,
            onclick: () => {
              app.date = key;
              dialog.close();
              onChange();
            },
          },
          String(d),
        ),
      );
    }
    body.replaceChildren(
      h(
        'div',
        { class: 'cal-head' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': '前の月', onclick: () => (m === 1 ? ((y -= 1), (m = 12)) : (m -= 1), draw()) }, icon('chevronLeft')),
        h('strong', {}, `${y}年${m}月`),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': '次の月', disabled: first >= app.todayKey.slice(0, 8) + '01', onclick: () => (m === 12 ? ((y += 1), (m = 1)) : (m += 1), draw()) }, icon('chevronRight')),
      ),
      h('div', { class: 'cal-grid' }, WEEK.map((w) => h('span', { class: 'cal-week' }, w)), cells),
      h('p', { class: 'muted small' }, h('span', { class: 'cal-dot' }), ' 記録がある日'),
    );
  };
  const dialog = openSheet({ title: '日付を選ぶ', body, actions: [{ label: '閉じる' }] });
  await draw();
}

/**
 * 栄養素の状態を判定する
 * @returns {'good'|'low'|'over'|'neutral'}
 */
export function statusOf(kind, percent) {
  if (kind === 'max') return percent > 100 ? 'over' : 'good';
  if (kind === 'min') return percent >= 100 ? 'good' : percent >= 80 ? 'neutral' : 'low';
  return percent > 120 ? 'over' : percent >= 80 ? 'good' : 'neutral';
}

export const STATUS_TEXT = { good: '達成', low: '不足', over: 'とりすぎ', neutral: 'もう少し' };

/** 達成率のバー1行。押すとアドバイスが開く */
export function nutrientBar(key, value, target, kind, onClick) {
  const meta = NUTRIENT_BY_KEY[key];
  const percent = target ? (value / target) * 100 : 0;
  const status = statusOf(kind, percent);
  const width = Math.min(percent, 150) / 1.5; // 150% までを横幅いっぱいとする
  const targetText = kind === 'max' ? `${formatAmount(key, target)}未満` : formatAmount(key, target);
  return h(
    'li',
    { class: `nbar ${status}` },
    h(
      'button',
      { type: 'button', class: 'nbar-btn', onclick: onClick, 'aria-label': `${meta.label} ${Math.round(percent)}% ${STATUS_TEXT[status]}。押すとアドバイス` },
      h('div', { class: 'nbar-head' }, h('span', { class: 'nbar-label' }, meta.label), h('span', { class: `badge ${status}` }, STATUS_TEXT[status]), h('span', { class: 'nbar-value' }, `${formatAmount(key, value)} / ${targetText}`)),
      h('div', { class: 'nbar-track', 'aria-hidden': 'true' }, h('div', { class: 'nbar-fill', style: { width: `${width}%` } }), h('div', { class: 'nbar-target', style: { left: `${100 / 1.5}%` } })),
      h('span', { class: 'nbar-status' }, `${Math.round(percent)}%`),
    ),
  );
}

/** 栄養素のアドバイスを開く */
export function openAdvice(app, key, { value, target, kind } = {}) {
  const meta = NUTRIENT_BY_KEY[key];
  const advice = ADVICE[key];
  const sources = key === 'salt' || key === 'energy' || key === 'fat' ? [] : topSources(key, app.candidates({ includeMenu: false }), 5);
  const status = value !== undefined ? statusOf(kind, (value / target) * 100) : null;
  let summary = null;
  if (status && kind === 'min' && value < target) summary = `今日はあと ${formatAmount(key, target - value)} とりたいところです。`;
  else if (status === 'over' && kind === 'max') summary = `今日は目標より ${formatAmount(key, value - target)} 多くなっています。`;
  openSheet({
    title: meta.label,
    subtitle: value !== undefined ? `${formatAmount(key, value)} / 目標 ${formatAmount(key, target)}${kind === 'max' ? '未満' : ''}` : undefined,
    body: [
      summary && h('p', { class: `advice-summary ${status}` }, summary),
      h('h3', {}, 'はたらき'),
      h('p', {}, advice.role),
      h('h3', {}, 'とり方のコツ'),
      h('p', {}, advice.tip),
      sources.length > 0 && h('h3', {}, '1人前で多くとれるもの'),
      sources.length > 0 && h('ol', { class: 'source-list' }, sources.map((s) => h('li', {}, h('span', {}, s.name, h('small', { class: 'muted' }, ` ${s.portion}`)), h('strong', {}, formatAmount(key, s.amount))))),
    ],
  });
}

export function emptyState(text, action) {
  return h('div', { class: 'empty' }, h('p', {}, text), action);
}
