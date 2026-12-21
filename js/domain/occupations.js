// 職業の一覧と、職業から考えられるふだんの活動量（ACTIVITY_LEVELS の value）。
// 食事摂取基準の身体活動レベルの説明（座位中心／通勤・立ち仕事を含む／移動や立位の多い仕事）をもとに目安として対応づけた。
export const OCCUPATIONS = [
  { value: 'student', label: '学生', activity: 1 },
  { value: 'engineer', label: 'エンジニア・SE', activity: 1 },
  { value: 'office', label: '会社員（事務・企画）', activity: 1 },
  { value: 'sales', label: '営業', activity: 1 },
  { value: 'service', label: '販売・接客・飲食', activity: 2 },
  { value: 'medical', label: '医療・介護・保育', activity: 2 },
  { value: 'manual', label: '製造・建設・運送', activity: 2 },
  { value: 'public', label: '公務員', activity: 1 },
  { value: 'freelance', label: '自営業・フリーランス', activity: 0 },
  { value: 'parttime', label: 'アルバイト・パート', activity: 1 },
  { value: 'homemaker', label: '主婦・主夫', activity: 1 },
  { value: 'jobseeker', label: '就職活動中・休職中', activity: 0 },
  { value: 'other', label: 'その他', activity: null },
];

export const OCCUPATION_BY_VALUE = Object.fromEntries(OCCUPATIONS.map((o) => [o.value, o]));

/** 職業から活動量の目安を返す（わからなければ null） */
export function suggestActivity(occupation) {
  return OCCUPATION_BY_VALUE[occupation]?.activity ?? null;
}
