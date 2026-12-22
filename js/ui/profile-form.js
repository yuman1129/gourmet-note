// プロフィール入力フォーム（初回設定と設定画面で共用）
import { ACTIVITY_LEVELS, computeTargets } from '../domain/dri.js';
import { OCCUPATIONS, suggestActivity } from '../domain/occupations.js';
import { GOALS, HOUSEHOLDS, applyGoal, mealBudget } from '../domain/goals.js';
import { h } from './dom.js';

function field(label, input, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input, hint && h('small', { class: 'hint' }, hint));
}

/**
 * @param {object|null} initial 既存のプロフィール
 * @param {(profile:object) => Promise<void>} onSubmit
 * @param {string} submitLabel
 */
export function profileForm(initial, onSubmit, submitLabel) {
  const p = { goal: 'health', household: 'single', adults: '', children: 0, incomeMan: '', name: '', occupation: '', age: '', sex: 'unspecified', heightCm: '', weightKg: '', activity: 1, menstruating: false, ...initial };
  if (p.isDefault) Object.assign(p, { age: '', weightKg: '' });

  const name = h('input', { type: 'text', name: 'name', maxlength: 20, placeholder: '例：たまご', autocomplete: 'nickname', value: p.name ?? '' });
  const occupation = h(
    'select',
    { name: 'occupation' },
    h('option', { value: '' }, '選んでください（任意）'),
    OCCUPATIONS.map((o) => h('option', { value: o.value, selected: p.occupation === o.value }, o.label)),
  );
  const occupationHint = h('small', { class: 'hint' });
  // 職業を選ぶと、活動量を自動で選ぶ（あとから変えてもよい）
  occupation.addEventListener('change', () => {
    const level = suggestActivity(occupation.value);
    if (level === null) return;
    const radio = form.querySelector(`input[name="activity"][value="${level}"]`);
    if (radio) radio.checked = true;
    occupationHint.textContent = `職業から、ふだんの活動量を「${ACTIVITY_LEVELS.find((a) => a.value === level).label}」にしました。違うときは下で変えてください。`;
    update();
  });

  const goalInputs = GOALS.map((g) =>
    h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'goal', value: g.value, checked: (p.goal ?? 'health') === g.value }), h('span', {}, h('strong', {}, g.label), h('small', {}, g.hint))),
  );
  const household = h('select', { name: 'household' }, HOUSEHOLDS.map((o) => h('option', { value: o.value, selected: (p.household ?? 'single') === o.value }, o.label)));
  const adults = h('input', { type: 'number', name: 'adults', inputmode: 'numeric', min: 1, max: 10, placeholder: '2', value: p.adults ?? '' });
  const children = h('input', { type: 'number', name: 'children', inputmode: 'numeric', min: 0, max: 10, value: p.children ?? 0 });
  const familyFields = h('div', { class: 'row-2' }, field('大人の人数', adults), field('子どもの人数', children));
  const income = h('input', { type: 'number', name: 'income', inputmode: 'numeric', min: 0, max: 100000, step: 10, placeholder: '任意（例：300）', value: p.incomeMan ?? '' });

  const age = h('input', { type: 'number', name: 'age', inputmode: 'numeric', min: 18, max: 120, required: true, value: p.age });
  const height = h('input', { type: 'number', name: 'height', inputmode: 'decimal', min: 100, max: 250, step: 0.1, placeholder: '任意', value: p.heightCm ?? '' });
  const weight = h('input', { type: 'number', name: 'weight', inputmode: 'decimal', min: 25, max: 250, step: 0.1, placeholder: '未入力なら標準体重', value: p.weightKg ?? '' });

  const sexInputs = [
    ['male', '男性'],
    ['female', '女性'],
    ['unspecified', '回答しない'],
  ].map(([value, label]) =>
    h('label', { class: 'chip' }, h('input', { type: 'radio', name: 'sex', value, checked: p.sex === value }), h('span', {}, label)),
  );

  const activityInputs = ACTIVITY_LEVELS.map((a) =>
    h(
      'label',
      { class: 'choice' },
      h('input', { type: 'radio', name: 'activity', value: a.value, checked: Number(p.activity) === a.value }),
      h('span', {}, h('strong', {}, a.label), h('small', {}, a.hint)),
    ),
  );

  const menstruating = h('input', { type: 'checkbox', name: 'menstruating', checked: p.menstruating });
  const menstruatingField = h('label', { class: 'check' }, menstruating, h('span', {}, '月経がある（鉄の目標値に反映します）'));

  const preview = h('p', { class: 'preview', 'aria-live': 'polite' });
  const error = h('p', { class: 'form-error', role: 'alert' });

  const form = h(
    'form',
    { class: 'profile-form', novalidate: true },
    field('ニックネーム', name, 'マイページやホームに表示します'),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, '職業'), occupation, occupationHint),
    field('年齢', age, '18歳以上が対象です'),
    h('fieldset', { class: 'field' }, h('legend', { class: 'field-label' }, '性別'), h('div', { class: 'chips' }, sexInputs)),
    h('div', { class: 'row-2' }, field('身長（cm）', height), field('体重（kg）', weight)),
    h('fieldset', { class: 'field' }, h('legend', { class: 'field-label' }, 'ふだんの活動量'), h('div', { class: 'choices' }, activityInputs)),
    h('fieldset', { class: 'field' }, h('legend', { class: 'field-label' }, '目的'), h('div', { class: 'choices' }, goalInputs)),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'くらし方'), household, h('small', { class: 'hint' }, '献立の量・値段・食べやすさに反映します')),
    familyFields,
    field('年収（万円）', income, '任意。1食あたりの食費の目安を出すのに使います。同期を使うときは暗号化して預けるので、ほかの人には見えません'),
    menstruatingField,
    preview,
    error,
    h('button', { class: 'btn primary block', type: 'submit' }, submitLabel),
  );

  const read = () => {
    const fd = new FormData(form);
    return {
      name: String(fd.get('name') ?? '').trim(),
      goal: fd.get('goal') || 'health',
      household: fd.get('household') || 'single',
      adults: fd.get('household') !== 'single' && fd.get('adults') ? Number(fd.get('adults')) : null,
      children: fd.get('household') !== 'single' ? Number(fd.get('children') || 0) : 0,
      incomeMan: fd.get('income') ? Number(fd.get('income')) : null,
      occupation: fd.get('occupation') || '',
      age: Number(fd.get('age')),
      sex: fd.get('sex'),
      heightCm: fd.get('height') ? Number(fd.get('height')) : null,
      weightKg: fd.get('weight') ? Number(fd.get('weight')) : null,
      activity: Number(fd.get('activity')),
      menstruating: fd.get('sex') === 'female' && fd.get('menstruating') === 'on',
    };
  };

  const update = () => {
    const profile = read();
    menstruatingField.hidden = profile.sex !== 'female';
    familyFields.hidden = profile.household === 'single';
    try {
      const { targets, meta } = applyGoal(computeTargets(profile), profile.goal);
      const budget = mealBudget(profile);
      preview.textContent = `目標エネルギー：${targets.energy.toLocaleString()} kcal／日・たんぱく質 ${targets.protein}g（${meta.ageGroup}・活動量係数 ${meta.pal}${meta.estimated ? '・標準体重で計算' : ''}）${budget ? `／1食の食費の目安 約${budget.toLocaleString()}円` : ''}`;
    } catch {
      preview.textContent = '';
    }
  };
  form.addEventListener('input', update);
  update();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const profile = read();
    try {
      computeTargets(profile);
    } catch (err) {
      error.textContent = err.message;
      return;
    }
    error.textContent = '';
    await onSubmit(profile);
  });

  return form;
}
