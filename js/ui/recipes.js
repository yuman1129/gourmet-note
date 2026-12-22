// レシピの提案画面
// ① 買った食材で作れる料理（買い物欄の最近7日分から）
// ② 献立に必要な材料の買い物リスト（ホームの「明日の献立案」から）
import { store } from '../db/store.js';
import { addDays, dishPerServing } from '../domain/calc.js';
import { householdSize, mealBudget } from '../domain/goals.js';
import { planDay } from '../domain/planner.js';
import { cookableDishes, ingredientLabel, pantryKeys, shoppingList } from '../domain/recipes.js';
import { ingredientPrice } from '../domain/shopping.js';
import { h, toast } from './dom.js';
import { icon } from './icons.js';
import { aiAvailable } from '../ai/gemini.js';

const ROLE_LABEL = { staple: '主食', main: '主菜', side: '副菜', soup: '汁物', onedish: '一品' };
const PANTRY_DAYS = 7;

export async function renderRecipes(view, app) {
  const params = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const tab = params.get('tab') === 'list' ? 'list' : 'cook';
  const go = (t) => (location.hash = `#/recipes?tab=${t}`);

  view.append(
    h('div', { class: 'page-head' }, h('button', { type: 'button', class: 'icon-btn', 'aria-label': '戻る', onclick: () => (history.length > 1 ? history.back() : (location.hash = '#/home')) }, icon('chevronLeft')), h('h1', { class: 'page-title' }, 'レシピの提案')),
    h(
      'div',
      { class: 'segmented two', role: 'tablist', 'aria-label': '提案のしかた' },
      [
        ['cook', '買った食材で作る'],
        ['list', '献立の材料を買う'],
      ].map(([value, label]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === value), onclick: () => go(value) }, label)),
    ),
  );

  const recent = await store.purchasesBetween(addDays(app.todayKey, -PANTRY_DAYS), app.todayKey);
  const pantry = pantryKeys(recent, app.foodsById);
  if (tab === 'cook') renderCook(view, app, recent, pantry);
  else renderList(view, app, pantry);
}



function renderCook(view, app, recent, pantry) {
  const foodNames = [...new Set(recent.map((p) => p.name))];
  if (recent.length === 0) {
    view.append(
      h(
        'section',
        { class: 'card' },
        h('h2', {}, '買った食材で作れる料理'),
        h('p', { class: 'muted' }, `最近${PANTRY_DAYS}日の買い物がまだありません。買い物を記録すると、その食材で作れる料理を提案します。`),
        h('a', { class: 'btn primary block', href: '#/shopping' }, '買い物を記録する（レシートからも入れられます）'),
      ),
    );
    return;
  }
  const list = cookableDishes(app.planDishes(), pantry, app.foodsById);
  view.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, '買った食材で作れる料理'),
      h('p', { class: 'muted small' }, `最近${PANTRY_DAYS}日に買ったもの：${foodNames.slice(0, 12).join('、')}${foodNames.length > 12 ? ' ほか' : ''}`),
      list.length === 0
        ? h('p', { class: 'muted' }, '定番料理の中には、今ある食材でほぼ作れるものが見つかりませんでした。下の「AIに聞く」も試してみてください。')
        : h(
            'ul',
            { class: 'recipe-list' },
            list.map(({ dish, coverage, have, missing }) =>
              h(
                'li',
                {},
                h('div', { class: 'recipe-head' }, h('strong', {}, dish.name), h('span', { class: 'tag menu' }, dish.category), h('span', { class: 'muted small' }, `${ROLE_LABEL[dish.role] ?? ''}・${Math.round(dishPerServing(dish, app.foodsById)[0])}kcal・${dish.minutes ? `${dish.minutes}分` : 'すぐ'}`)),
                h('div', { class: 'coverage' }, h('span', { style: { width: `${Math.round(coverage * 100)}%` } })),
                h('p', { class: 'small' }, h('span', { class: 'have' }, `使える：${have.map((i) => ingredientLabel(i.food, app.common)).join('、')}`)),
                missing.length > 0 && h('p', { class: 'small' }, h('span', { class: 'missing' }, `足りない：${missing.map((i) => ingredientLabel(i.food, app.common)).join('、')}`)),
              ),
            ),
          ),
      h('p', { class: 'muted small' }, '主な材料のうち、買ったものでまかなえる重さの割合が多い順です。調味料と油は家にあるものとしています。'),
    ),
    aiRecipeCard(app, foodNames),
  );
}

/** AI（Gemini）に、買った食材でできる料理を聞く */
function aiRecipeCard(app, foodNames) {
  const box = h('div', { class: 'ai-recipes' });
  const ask = async () => {
    if (!aiAvailable()) {
      toast('マイページでGeminiのAPIキーを登録すると使えます');
      location.hash = '#/settings';
      return;
    }
    box.replaceChildren(h('div', { class: 'ai-busy' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('span', {}, 'AIが料理を考えています…')));
    try {
      const { suggestRecipes } = await import('../ai/features.js');
      const r = await suggestRecipes(foodNames, { goal: app.profile?.goal, household: app.profile?.household, budget: mealBudget(app.profile) });
      box.replaceChildren(
        ...r.recipes.map((x) =>
          h(
            'details',
            { class: 'ai-recipe' },
            h('summary', {}, h('strong', {}, x.name), h('span', { class: 'muted small' }, ` ${x.minutes ? `${x.minutes}分・` : ''}約${Math.round(x.kcal ?? 0)}kcal`)),
            h('p', { class: 'small' }, `材料（1人分）：${(x.ingredients ?? []).map((i) => `${i.name} ${i.amount}`).join('、')}`),
            h('ol', { class: 'small' }, (x.steps ?? []).map((s) => h('li', {}, s))),
            x.point && h('p', { class: 'muted small' }, x.point),
          ),
        ),
        h('p', { class: 'muted small' }, 'AIの提案です。栄養は記録するときに成分表から計算されます。'),
      );
    } catch (err) {
      console.error(err);
      box.replaceChildren(h('p', { class: 'scan-error small' }, err.message || 'AIに聞けませんでした'));
    }
  };
  return h(
    'section',
    { class: 'card' },
    h('h2', {}, 'AIに聞く'),
    h('p', { class: 'muted small' }, '買った食材を使った料理を、AI（Gemini）が3つ考えます。定番料理にないアイデアがほしいときに。'),
    h('button', { type: 'button', class: 'btn ghost block', onclick: ask }, '買った食材でできる料理をAIに聞く'),
    box,
  );
}

function renderList(view, app, pantry) {
  let plan = app.lastPlan;
  if (!plan && app.targetInfo) {
    const profile = app.profile ?? {};
    plan = planDay(app.targetInfo.targets, app.planDishes(), {
      genre: localStorage.getItem('planGenre') ?? 'おまかせ',
      emphasis: app.targetInfo.meta.goalEmphasis ?? [],
      life: { budget: mealBudget(profile), household: profile.household ?? 'single', children: profile.children ?? 0, largeMain: profile.goal === 'muscle', goal: profile.goal ?? 'health' },
    });
  }
  const items = plan?.meals.flatMap((m) => m.items) ?? [];
  if (items.length === 0) {
    view.append(h('section', { class: 'card' }, h('p', { class: 'muted' }, 'ホームで「明日の献立案」を作ると、その材料の買い物リストを出せます。'), h('a', { class: 'btn block', href: '#/home' }, 'ホームへ')));
    return;
  }
  const people = Math.max(1, Math.round(householdSize(app.profile ?? {}) * 10) / 10);
  const list = shoppingList(items, app.foodsById, pantry, people);
  const yen = list.buy.reduce((s, r) => s + (ingredientPrice(r.foodId, r.grams, app.prices ?? new Map()) ?? 0), 0);
  const fmt = (g) => (g >= 1000 ? `${(g / 1000).toFixed(1)}kg` : `${Math.round(g / 5) * 5 || g}g`);
  const checked = new Set(JSON.parse(localStorage.getItem('shoppingChecks') ?? '[]'));
  const toggle = (key, on) => {
    on ? checked.add(key) : checked.delete(key);
    localStorage.setItem('shoppingChecks', JSON.stringify([...checked]));
  };
  const row = (r) =>
    h(
      'li',
      {},
      h(
        'label',
        { class: 'check-row' },
        h('input', { type: 'checkbox', checked: checked.has(r.key), onchange: (e) => toggle(r.key, e.target.checked) }),
        h('span', { class: 'check-name' }, ingredientLabel(r.food, app.common), h('small', { class: 'muted' }, ` ${r.dishes.join('・')}`)),
        h('span', { class: 'check-amount' }, fmt(r.grams)),
      ),
    );
  const copyText = () => {
    const lines = [`【買い物リスト（${people}人分）】`, ...list.buy.map((r) => `・${ingredientLabel(r.food, app.common)} ${fmt(r.grams)}`)];
    navigator.clipboard?.writeText(lines.join('\n')).then(() => toast('コピーしました'), () => toast('コピーできませんでした'));
  };

  view.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, '献立'),
      h(
        'ul',
        { class: 'plan-summary small' },
        plan.meals.map((m) => h('li', {}, h('strong', {}, `${m.label}：`), m.items.map((i) => i.name).join('、'))),
      ),
      h('p', { class: 'muted small' }, 'ホームの「明日の献立案」の材料です。献立を変えたいときは、ホームで「別の案を見る」を押してから開き直してください。'),
    ),
    h(
      'section',
      { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, `買うもの（${list.buy.length}品）`), h('button', { type: 'button', class: 'btn small ghost', onclick: copyText }, 'コピー')),
      list.buy.length ? h('ul', { class: 'check-list' }, list.buy.map(row)) : h('p', { class: 'muted' }, '最近買ったもので、すべてそろっています。'),
      h('p', { class: 'muted small' }, `${people}人分の量です。${yen > 0 ? `買い物の記録から計算した値段の目安：約${Math.round(yen).toLocaleString()}円（値段がわかる食材のみ）。` : ''}量は料理に使う分なので、パックの大きさに合わせて買ってください。`),
    ),
    list.have.length > 0 && h('section', { class: 'card' }, h('h2', {}, `最近買ったもの（${list.have.length}品）`), h('ul', { class: 'check-list' }, list.have.map(row))),
    list.seasonings.length > 0 &&
      h('section', { class: 'card' }, h('h2', {}, '調味料・油'), h('p', { class: 'muted small' }, '家になければ買ってください。'), h('p', { class: 'small' }, list.seasonings.map((r) => `${ingredientLabel(r.food, app.common)} ${r.grams < 1 ? '少々' : fmt(r.grams)}`).join('、'))),
  );
}
