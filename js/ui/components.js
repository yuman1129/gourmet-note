// 複数の画面で使う部品
import { addDays } from '../domain/calc.js';
import { NUTRIENT_BY_KEY, formatAmount } from '../domain/nutrients.js';
import { formatDateLabel, h } from './dom.js';
import { icon } from './icons.js';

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

/** 日付の切り替え（‹ 今日 12月22日（火） ›） */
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
    h('h1', { class: 'date-label' }, formatDateLabel(app.date, app.todayKey)),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': '次の日', disabled: isToday, onclick: () => move(1) }, icon('chevronRight')),
  );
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

const STATUS_TEXT = { good: '達成', low: '不足', over: 'とりすぎ', neutral: 'もう少し' };

/** 達成率のバー1行 */
export function nutrientBar(key, value, target, kind) {
  const meta = NUTRIENT_BY_KEY[key];
  const percent = target ? (value / target) * 100 : 0;
  const status = statusOf(kind, percent);
  const width = Math.min(percent, 150) / 1.5; // 150% までを横幅いっぱいとする
  const targetText = kind === 'max' ? `${formatAmount(key, target)}未満` : formatAmount(key, target);
  return h(
    'li',
    { class: `nbar ${status}` },
    h('div', { class: 'nbar-head' }, h('span', { class: 'nbar-label' }, meta.label), h('span', { class: 'nbar-value' }, `${formatAmount(key, value)} / ${targetText}`)),
    h(
      'div',
      { class: 'nbar-track', role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': 150, 'aria-valuenow': Math.round(Math.min(percent, 150)), 'aria-label': `${meta.label} ${Math.round(percent)}%` },
      h('div', { class: 'nbar-fill', style: { width: `${width}%` } }),
      h('div', { class: 'nbar-target', style: { left: `${100 / 1.5}%` } }),
    ),
    h('span', { class: 'nbar-status' }, `${Math.round(percent)}% ${STATUS_TEXT[status]}`),
  );
}

export function emptyState(text, action) {
  return h('div', { class: 'empty' }, h('p', {}, text), action);
}
