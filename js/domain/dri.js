// 日本人の食事摂取基準（2025年版）（厚生労働省）から、18歳以上の値を抜き出したもの。
// 出典: https://www.mhlw.go.jp/stf/newpage_44138.html （各章の「食事摂取基準」の表）
// 年齢区分: 18〜29, 30〜49, 50〜64, 65〜74, 75以上 の5区分。配列はこの順に並ぶ。

export const AGE_GROUPS = [
  { min: 18, max: 29, label: '18〜29歳' },
  { min: 30, max: 49, label: '30〜49歳' },
  { min: 50, max: 64, label: '50〜64歳' },
  { min: 65, max: 74, label: '65〜74歳' },
  { min: 75, max: Infinity, label: '75歳以上' },
];

export const DRI_TABLE = {
  // 参照体重（kg）。体重が未入力のときに使う
  refWeight: { male: [63.0, 70.0, 69.1, 64.4, 61.0], female: [51.0, 53.3, 54.0, 52.6, 49.3] },
  // 参照体重における基礎代謝基準値（kcal/kg体重/日）
  bmrPerKg: { male: [23.7, 22.5, 21.8, 21.6, 21.5], female: [22.1, 21.9, 20.7, 20.7, 20.7] },
  // 身体活動レベル（低い・ふつう・高い）。75歳以上の「高い」は基準に値がないため null
  pal: [
    [1.5, 1.75, 2.0],
    [1.5, 1.75, 2.0],
    [1.5, 1.75, 2.0],
    [1.5, 1.7, 1.9],
    [1.4, 1.7, null],
  ],
  // たんぱく質 推奨量（g/日）と目標量（%エネルギー）
  protein: { male: [65, 65, 65, 60, 60], female: [50, 50, 50, 50, 50] },
  proteinEnergyRatio: [
    [13, 20],
    [13, 20],
    [14, 20],
    [15, 20],
    [15, 20],
  ],
  fatEnergyRatio: [20, 30], // 脂質 目標量（%エネルギー）全年齢共通
  carbsEnergyRatio: [50, 65], // 炭水化物 目標量（%エネルギー）全年齢共通
  fiber: { male: [20, 22, 22, 21, 20], female: [18, 18, 18, 18, 17] }, // 目標量（g/日以上）
  salt: { male: [7.5, 7.5, 7.5, 7.5, 7.5], female: [6.5, 6.5, 6.5, 6.5, 6.5] }, // 目標量（g/日未満）
  calcium: { male: [800, 750, 750, 750, 750], female: [650, 650, 650, 650, 600] }, // 推奨量（mg）
  iron: {
    male: [7.0, 7.5, 7.0, 7.0, 6.5],
    female: [6.0, 6.0, 6.0, 6.0, 5.5], // 月経なし
    femaleMenstruating: [10.0, 10.5, 10.5, null, null], // 月経あり（65歳以上は設定なし）
  },
  vitA: { male: [850, 900, 900, 850, 800], female: [650, 700, 700, 700, 650] }, // 推奨量（µgRAE）
  vitD: { male: [9.0, 9.0, 9.0, 9.0, 9.0], female: [9.0, 9.0, 9.0, 9.0, 9.0] }, // 目安量（µg）
  vitB1: { male: [1.1, 1.2, 1.1, 1.0, 1.0], female: [0.8, 0.9, 0.8, 0.8, 0.7] }, // 推奨量（mg）
  vitB2: { male: [1.6, 1.7, 1.6, 1.4, 1.4], female: [1.2, 1.2, 1.2, 1.1, 1.1] }, // 推奨量（mg）
  vitC: { male: [100, 100, 100, 100, 100], female: [100, 100, 100, 100, 100] }, // 推奨量（mg）
};

export const ACTIVITY_LEVELS = [
  { value: 0, label: '低い', hint: '座っていることが多い' },
  { value: 1, label: 'ふつう', hint: '通勤・家事・軽い運動をする' },
  { value: 2, label: '高い', hint: '立ち仕事や運動習慣がある' },
];

export function ageGroupIndex(age) {
  if (!Number.isFinite(age) || age < 18) throw new RangeError('18歳以上を対象としています');
  return AGE_GROUPS.findIndex((g) => age >= g.min && age <= g.max);
}

const round = (value, step) => Math.round(value / step) * step;

/** プロフィール未設定のときに使う仮の値（25歳・ふつうの活動量・性別は男女の平均） */
export const DEFAULT_PROFILE = { age: 25, sex: 'unspecified', weightKg: null, heightCm: null, activity: 1, menstruating: false, isDefault: true };

/**
 * プロフィールから1日の目標値を計算する。
 * 性別が 'unspecified' のときは男女の値の平均、体重が未入力のときは参照体重を使う。
 * @param {{age:number, sex:'male'|'female'|'unspecified', weightKg?:number|null, activity:0|1|2, menstruating?:boolean}} profile
 * @returns {{targets: Record<string, number>, kind: Record<string, 'min'|'max'|'range'>, ranges: Record<string,[number,number]>, meta: object}}
 */
export function computeTargets(profile) {
  if (profile.sex === 'unspecified') {
    const m = computeTargets({ ...profile, sex: 'male', menstruating: false });
    const f = computeTargets({ ...profile, sex: 'female', menstruating: false });
    const avg = (a, b, step) => round((a + b) / 2, step);
    const targets = Object.fromEntries(Object.keys(m.targets).map((k) => [k, avg(m.targets[k], f.targets[k], k === 'energy' ? 10 : 0.01)]));
    const ranges = Object.fromEntries(Object.keys(m.ranges).map((k) => [k, [0, 1].map((i) => avg(m.ranges[k][i], f.ranges[k][i], 1))]));
    return { targets, kind: m.kind, ranges, meta: { ...m.meta, bmr: Math.round((m.meta.bmr + f.meta.bmr) / 2), estimated: true } };
  }
  const { age, sex, weightKg, activity = 1, menstruating = false } = profile;
  if (sex !== 'male' && sex !== 'female') throw new TypeError('sex は male・female・unspecified のいずれか');
  const i = ageGroupIndex(age);
  const t = DRI_TABLE;
  const weight = weightKg > 0 ? weightKg : t.refWeight[sex][i];
  if (weightKg !== null && weightKg !== undefined && !(weightKg > 0)) throw new RangeError('体重は正の数で入力してください');

  // 推定エネルギー必要量 = 基礎代謝基準値 × 体重 × 身体活動レベル
  const palRow = t.pal[i];
  const pal = palRow[activity] ?? palRow[1];
  const bmr = t.bmrPerKg[sex][i] * weight;
  const energy = round(bmr * pal, 10);

  const [fatLo, fatHi] = t.fatEnergyRatio;
  const [carbLo, carbHi] = t.carbsEnergyRatio;
  const ironTable = sex === 'female' && menstruating && t.iron.femaleMenstruating[i] ? 'femaleMenstruating' : sex;

  const ranges = {
    protein: t.proteinEnergyRatio[i].map((p) => round((energy * p) / 100 / 4, 1)),
    fat: [round((energy * fatLo) / 100 / 9, 1), round((energy * fatHi) / 100 / 9, 1)],
    carbs: [round((energy * carbLo) / 100 / 4, 1), round((energy * carbHi) / 100 / 4, 1)],
  };

  const targets = {
    energy,
    protein: t.protein[sex][i],
    fat: round((ranges.fat[0] + ranges.fat[1]) / 2, 1),
    carbs: round((ranges.carbs[0] + ranges.carbs[1]) / 2, 1),
    fiber: t.fiber[sex][i],
    salt: t.salt[sex][i],
    calcium: t.calcium[sex][i],
    iron: t.iron[ironTable][i],
    vitA: t.vitA[sex][i],
    vitD: t.vitD[sex][i],
    vitB1: t.vitB1[sex][i],
    vitB2: t.vitB2[sex][i],
    vitC: t.vitC[sex][i],
  };

  // min: これ以上とりたい / max: これ未満に抑えたい / range: 範囲内が目安
  const kind = {
    energy: 'range',
    protein: 'min',
    fat: 'range',
    carbs: 'range',
    fiber: 'min',
    salt: 'max',
    calcium: 'min',
    iron: 'min',
    vitA: 'min',
    vitD: 'min',
    vitB1: 'min',
    vitB2: 'min',
    vitC: 'min',
  };

  return { targets, kind, ranges, meta: { ageGroup: AGE_GROUPS[i].label, pal, bmr: Math.round(bmr), weight, estimated: !(weightKg > 0) } };
}

/**
 * 年代ごとの1日の目標をくらべる（同じ性別・活動量で、体重は各年代の標準体重）
 * @returns {{label:string, current:boolean, targets:object}[]}
 */
export function targetsByAgeGroup(profile) {
  const mine = ageGroupIndex(profile.age);
  return AGE_GROUPS.map((g, i) => ({
    label: g.label,
    current: i === mine,
    targets: computeTargets({ ...profile, age: g.min, weightKg: null, menstruating: g.min >= 50 ? false : profile.menstruating }).targets,
  }));
}
