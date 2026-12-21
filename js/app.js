// アプリの入口。データの読み込み、画面の切り替え（ハッシュルーティング）、共通の状態を持つ。
import { store } from './db/store.js';
import { dailyTotals, dishPerServing, scale, toDateKey } from './domain/calc.js';
import { computeTargets } from './domain/dri.js';
import { buildIndex } from './domain/search.js';
import { clear, h } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { renderHome } from './ui/home.js';
import { renderLog } from './ui/log.js';
import { renderAnalysis } from './ui/analysis.js';
import { renderSettings } from './ui/settings.js';
import { renderOnboarding } from './ui/onboarding.js';

const ROUTES = {
  home: { label: 'ホーム', render: renderHome },
  log: { label: '記録', render: renderLog },
  analysis: { label: '分析', render: renderAnalysis },
  settings: { label: '設定', render: renderSettings },
};

const GROUP_NAMES = {
  1: '穀類', 2: 'いも', 3: '砂糖', 4: '豆類', 5: '種実', 6: '野菜', 7: '果物', 8: 'きのこ', 9: '海藻',
  10: '魚介', 11: '肉', 12: '卵', 13: '乳', 14: '油脂', 15: '菓子', 16: '飲料', 17: '調味料', 18: '料理',
};

export const app = {
  foods: [],
  foodsById: new Map(),
  common: [],
  dishes: [],
  dishesById: new Map(),
  index: null,
  profile: null,
  targetInfo: null,
  date: toDateKey(),

  get todayKey() {
    return toDateKey();
  },

  groupName(foodId) {
    return GROUP_NAMES[Number(foodId.slice(0, 2))] ?? 'その他';
  },

  setProfile(profile) {
    this.profile = profile;
    this.targetInfo = profile ? computeTargets(profile) : null;
  },

  async loadDishes() {
    this.dishes = await store.allDishes();
    this.dishesById = new Map(this.dishes.map((d) => [d.id, d]));
  },

  async totalsFor(date) {
    const entries = await store.logsByDate(date);
    return { entries, totals: dailyTotals(entries, this.foodsById, this.dishesById) };
  },

  /** 記録1件の表示名 */
  entryName(entry) {
    if (entry.ref.type === 'dish') return this.dishesById.get(entry.ref.id)?.name ?? '（削除された料理）';
    return entry.label ?? this.foodsById.get(entry.ref.id)?.n ?? '（不明な食品）';
  },

  /** 提案の候補（よく食べる食品＋マイ料理）を、1人前あたりの栄養つきで返す */
  candidates() {
    const foods = this.common.map((c) => ({
      id: c.id,
      name: c.name,
      portion: `${c.portion}（${c.grams}g）`,
      group: this.groupName(c.id),
      source: 'common',
      grams: c.grams,
      vector: scale(this.foodsById.get(c.id).v, c.grams),
    }));
    const dishes = this.dishes.map((d) => ({
      id: d.id,
      name: d.source === 'mom' ? `母の${d.name}` : d.name,
      portion: '1人前',
      group: `dish:${d.id}`,
      source: d.source === 'mom' ? 'mom' : 'dish',
      vector: dishPerServing(d, this.foodsById),
    }));
    return [...foods, ...dishes];
  },

  go(route) {
    location.hash = `#/${route}`;
  },

  render() {
    const view = document.getElementById('view');
    const nav = document.getElementById('tabbar');
    clear(view);
    if (!this.profile) {
      nav.hidden = true;
      renderOnboarding(view, this);
      return;
    }
    nav.hidden = false;
    const route = location.hash.replace('#/', '') || 'home';
    const current = ROUTES[route] ? route : 'home';
    for (const a of nav.querySelectorAll('a')) {
      a.setAttribute('aria-current', a.dataset.route === current ? 'page' : 'false');
    }
    ROUTES[current].render(view, this);
    view.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  },
};

function buildTabbar() {
  const nav = document.getElementById('tabbar');
  for (const [key, r] of Object.entries(ROUTES)) {
    nav.append(
      h('a', { href: `#/${key}`, dataset: { route: key } }, icon(key), h('span', {}, r.label)),
    );
  }
}

async function loadJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path} の読み込みに失敗しました`);
  return res.json();
}

async function main() {
  buildTabbar();
  const [foodData, commonData, profile] = await Promise.all([
    loadJson('data/foods.json'),
    loadJson('data/common-foods.json'),
    store.getProfile(),
  ]);
  app.foods = foodData.foods;
  app.foodsById = new Map(app.foods.map((f) => [f.id, f]));
  app.common = commonData.items;
  app.index = buildIndex(app.foods, app.common);
  await app.loadDishes();
  app.setProfile(profile ?? null);

  window.addEventListener('hashchange', () => app.render());
  app.render();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service Worker の登録に失敗', e));
  }
}

main().catch((e) => {
  console.error(e);
  const view = document.getElementById('view');
  clear(view).append(h('div', { class: 'card error' }, h('h2', {}, '読み込みに失敗しました'), h('p', {}, e.message)));
});
