// 目的（筋トレ・ダイエットなど）と家族構成・年収に合わせて、目標と献立の条件を決める
const round = (x, step) => Math.round(x / step) * step;

export const GOALS = [
  { value: 'health', label: '健康を保ちたい', hint: '食事摂取基準どおりの目標です' },
  { value: 'muscle', label: '筋トレ・体づくり', hint: 'たんぱく質を体重1kgあたり1.6g、エネルギーを1割多めにします' },
  { value: 'diet', label: 'やせたい', hint: 'エネルギーを15%控えめにし、たんぱく質は体重1kgあたり1.6gを確保します' },
  { value: 'women', label: '女性の体調を整えたい', hint: '鉄・カルシウム・ビタミンDを多めにとれる献立にします' },
];

export const HOUSEHOLDS = [
  { value: 'single', label: '一人暮らし' },
  { value: 'couple', label: '二人暮らし' },
  { value: 'family', label: '家族（子どもあり）' },
  { value: 'elderly', label: '高齢の家族と同居' },
];

/**
 * 目的に合わせて目標を調整する
 * @param {{targets, kind, ranges, meta}} info computeTargets の結果
 * @param {string} goal GOALS の value
 */
export function applyGoal(info, goal = 'health') {
  const { targets, ranges, meta } = info;
  const t = { ...targets };
  const r = { ...ranges };
  let emphasis = [];
  let note = '';
  const scaleEnergy = (factor) => {
    const before = t.energy;
    t.energy = round(before * factor, 10);
    const f = t.energy / before;
    t.fat = round(t.fat * f, 0.1);
    t.carbs = round(t.carbs * f, 0.1);
    r.fat = r.fat.map((v) => round(v * f, 0.1));
    r.carbs = r.carbs.map((v) => round(v * f, 0.1));
  };

  if (goal === 'muscle') {
    scaleEnergy(1.1);
    // 筋肉を増やすのに役立つたんぱく質量の目安（体重1kgあたり約1.6g）
    t.protein = Math.max(t.protein, Math.ceil(meta.weight * 1.6 * 2) / 2);
    emphasis = ['protein'];
    note = 'たんぱく質を体重1kgあたり1.6g、エネルギーを1割多めにしています。';
  } else if (goal === 'diet') {
    // 1日あたりの減らしすぎを防ぐため、基礎代謝の1.2倍は下回らないようにする
    const factor = Math.max(0.85, (meta.bmr * 1.2) / t.energy);
    scaleEnergy(Math.min(factor, 1));
    // 減量中は筋肉を落とさないよう、たんぱく質を多めに（ISSN 2017: 運動する人は1.4〜2.0g/kg、減量中はさらに多め）
    t.protein = Math.max(t.protein, Math.ceil(meta.weight * 1.6 * 2) / 2);
    emphasis = ['protein', 'fiber'];
    note = 'エネルギーを15%控えめにし、たんぱく質と食物繊維をしっかりとれるようにしています。';
  } else if (goal === 'women') {
    emphasis = ['iron', 'calcium', 'vitD'];
    note = '鉄・カルシウム・ビタミンDを多めにとれる献立を提案します。';
  }
  return { ...info, targets: t, ranges: r, meta: { ...meta, goal, goalNote: note, goalEmphasis: emphasis } };
}

/** 家族の人数（子どもは大人の0.7人分として数える） */
export function householdSize({ household = 'single', adults, children = 0 } = {}) {
  const a = adults ?? (household === 'single' ? 1 : 2);
  return a + children * 0.7;
}

/**
 * 年収（万円）から、1人1食あたりの食費の目安（円）を出す。
 * 手取りを年収の約78%、食費を手取りの約15%（よく使われる家計の目安）として、1か月90食で割る。
 */
export function mealBudget(profile) {
  const income = Number(profile?.incomeMan);
  if (!(income > 0)) return null;
  const monthlyFood = (income * 10000 * 0.78 * 0.15) / 12;
  return round(monthlyFood / householdSize(profile) / 90, 10);
}
