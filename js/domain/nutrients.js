// アプリで扱う栄養素の一覧。並び順は foods.json の値の並びと同じ。
export const NUTRIENTS = [
  { key: 'energy', label: 'エネルギー', unit: 'kcal', digits: 0 },
  { key: 'protein', label: 'たんぱく質', unit: 'g', digits: 1 },
  { key: 'fat', label: '脂質', unit: 'g', digits: 1 },
  { key: 'carbs', label: '炭水化物', unit: 'g', digits: 1 },
  { key: 'fiber', label: '食物繊維', unit: 'g', digits: 1 },
  { key: 'salt', label: '食塩相当量', unit: 'g', digits: 1 },
  { key: 'calcium', label: 'カルシウム', unit: 'mg', digits: 0 },
  { key: 'iron', label: '鉄', unit: 'mg', digits: 1 },
  { key: 'vitA', label: 'ビタミンA', unit: 'µg', digits: 0 },
  { key: 'vitD', label: 'ビタミンD', unit: 'µg', digits: 1 },
  { key: 'vitB1', label: 'ビタミンB1', unit: 'mg', digits: 2 },
  { key: 'vitB2', label: 'ビタミンB2', unit: 'mg', digits: 2 },
  { key: 'vitC', label: 'ビタミンC', unit: 'mg', digits: 0 },
];

export const NUTRIENT_KEYS = NUTRIENTS.map((n) => n.key);

export const NUTRIENT_BY_KEY = Object.fromEntries(NUTRIENTS.map((n) => [n.key, n]));

/** 不足を補う提案の対象にする栄養素（エネルギーと「取りすぎ注意」のものは除く） */
export const BOOST_KEYS = ['protein', 'fiber', 'calcium', 'iron', 'vitA', 'vitD', 'vitB1', 'vitB2', 'vitC'];

export function formatAmount(key, value) {
  const meta = NUTRIENT_BY_KEY[key];
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(meta.digits)}${meta.unit}`;
}
