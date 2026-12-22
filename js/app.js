// アプリの入口。データの読み込み、画面の切り替え（ハッシュルーティング）、共通の状態を持つ。
import { store } from './db/store.js';
import { dailyTotals, dishPerServing, scale, toDateKey } from './domain/calc.js';
import { computeTargets } from './domain/dri.js';
import { applyGoal } from './domain/goals.js';
import { buildIndex, displayName } from './domain/search.js';
import { clear, h } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { renderHome } from './ui/home.js';
import { renderLog } from './ui/log.js';
import { renderAnalysis } from './ui/analysis.js';
import { renderSettings } from './ui/settings.js';
import { renderOnboarding } from './ui/onboarding.js';
import { renderDishes } from './ui/dishes.js';
import { renderInstall } from './ui/install.js';
import { renderShopping } from './ui/shopping.js';
import { renderRecipes } from './ui/recipes.js';
import { renderLink } from './ui/sync.js';
import { initSync } from './sync/sync.js';
import { pageHint } from './ui/guide.js';
import { unitPrices } from './domain/shopping.js';
import { initUpdate } from './ui/update.js';

const ROUTES = {
  home: { label: 'ホーム', render: renderHome },
  log: { label: '記録', render: renderLog },
  analysis: { label: '分析', render: renderAnalysis },
  settings: { label: 'マイページ', icon: 'user', render: renderSettings },
};

// タブバーに出さない画面
const SUB_ROUTES = {
  dishes: { tab: 'log', render: renderDishes },
  install: { tab: 'home', render: renderInstall },
  shopping: { tab: 'log', render: renderShopping },
  recipes: { tab: 'home', render: renderRecipes },
};

const GROUP_NAMES = {
  1: '穀類', 2: 'いも', 3: '砂糖', 4: '豆類', 5: '種実', 6: '野菜', 7: '果物', 8: 'きのこ', 9: '海藻',
  10: '魚介', 11: '肉', 12: '卵', 13: '乳', 14: '油脂', 15: '菓子', 16: '飲料', 17: '調味料', 18: '料理',
};

export const app = {
  foods: [],
  foodsById: new Map(),
  common: [],
  menu: [],
  genreDishes: [],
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
    this.targetInfo = profile ? applyGoal(computeTargets(profile), profile.goal) : null;
  },

  /** 記録（食品）に対応する「よく食べる食品」の項目（名前が一致するものを優先） */
  commonFor(entry) {
    return this.common.find((c) => c.id === entry.ref.id && c.name === entry.label) ?? this.common.find((c) => c.id === entry.ref.id);
  },

  /** 水分として数える食品か（飲み物・牛乳・豆乳・成分表の「し好飲料類」） */
  isDrink(foodId) {
    if (!this.drinkIds) this.drinkIds = new Set(this.common.filter((c) => c.role === 'drink' || ['13003', '04052', '04053'].includes(c.id)).map((c) => c.id));
    return this.drinkIds.has(foodId) || foodId.startsWith('16');
  },

  /** 買い物の記録から食材の単価を読み込み直す */
  async loadPrices() {
    this.prices = unitPrices(await store.allPurchases());
  },

  /** マイ料理を読み込み直し、外食メニューと合わせて検索できるようにする */
  async loadDishes() {
    this.dishes = (await store.allDishes()).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    this.dishesById = new Map([...this.menu, ...this.genreDishes, ...this.dishes].map((d) => [d.id, d]));
    // お店の名前でも探せるように、お店を別名に加える
    const searchable = this.dishes.map((d) => (d.shop ? { ...d, aliases: [...(d.aliases ?? []), d.shop] } : d));
    this.index = buildIndex(this.foods, this.common, [...searchable, ...this.menu, ...this.genreDishes]);
  },

  /** 食品・料理の表示名 */
  foodName(foodId) {
    return displayName(this.foodsById.get(foodId)?.n ?? '（不明な食品）');
  },

  async totalsFor(date) {
    const entries = await store.logsByDate(date);
    return { entries, totals: dailyTotals(entries, this.foodsById, this.dishesById) };
  },

  /** 記録1件の表示名 */
  entryName(entry) {
    if (entry.ref.type === 'water') return '水';
    if (entry.ref.type === 'dish') return this.dishesById.get(entry.ref.id)?.name ?? '（削除された料理）';
    return entry.label ?? this.foodName(entry.ref.id);
  },

  /**
   * 提案の候補（よく食べる食品＋マイ料理＋外食メニュー）を、1人前あたりの栄養つきで返す
   * @param {{includeMenu?: boolean}} options 外食メニューを含めるか（献立では含めない）
   */
  candidates({ includeMenu = true } = {}) {
    const foods = this.common
      // 調味料と飲み物（お茶・お酒など）は、おすすめの候補にしない
      .filter((c) => c.role !== 'seasoning' && c.role !== 'drink' && !c.sweet)
      .map((c) => ({
        id: c.id,
        name: c.name,
        portion: `${c.portion}（${c.grams}g）`,
        group: this.groupName(c.id),
        role: c.role,
        source: 'common',
        grams: c.grams,
        vector: scale(this.foodsById.get(c.id).v, c.grams),
      }));
    // 飲み物・甘いもの・お酒（AIで調べた商品など）はおすすめに出さない
    const dishes = [...this.dishes, ...(includeMenu ? this.menu : [])].filter((d) => d.role !== 'drink' && !d.volumeMl && !d.sweet && !d.extras?.alcohol).map((d) => ({
      id: d.id,
      name: d.source === 'mom' ? `母の${d.name}` : d.name,
      portion: '1人前',
      group: d.category ? `menu:${d.category}` : `dish:${d.id}`,
      role: d.role ?? 'set',
      source: d.category ? 'menu' : d.source === 'mom' ? 'mom' : 'dish',
      vector: dishPerServing(d, this.foodsById),
    }));
    return [...foods, ...dishes];
  },

  /** 献立づくりに使う、ジャンル別の料理（1人前の栄養つき） */
  planDishes() {
    this.planDishCache ??= this.genreDishes.map((d) => ({ ...d, vector: dishPerServing(d, this.foodsById) }));
    return this.planDishCache;
  },

  /** ほかの端末の変更を受け取ったあとに、データを読み直す。入力の途中なら画面はそのままにする */
  async refresh() {
    const hadProfile = !!this.profile;
    this.setProfile((await store.getProfile()) ?? null);
    await this.loadDishes();
    await this.loadPrices();
    const route = location.hash.replace('#/', '').split('?')[0] || 'home';
    const typing = document.activeElement?.matches('input, select, textarea') || document.querySelector('dialog[open]');
    if (!hadProfile || !['home', 'analysis'].includes(route) || typing) return;
    const y = window.scrollY;
    this.render();
    // 中身は少し遅れて描かれるので、描かれてから元の位置に戻す
    setTimeout(() => window.scrollTo(0, y), 100);
  },

  /** 画面を移動する（同じ画面なら描き直す） */
  go(route) {
    const target = `#/${route}`;
    if (location.hash === target) this.render();
    else location.hash = target;
  },

  render() {
    // 描画ごとに新しい入れ物を使う。前の描画の非同期処理が遅れて終わっても、画面に混ざらない
    const root = document.getElementById('view');
    const view = h('div', { class: 'page' });
    root.replaceChildren(view);
    const nav = document.getElementById('tabbar');
    // 専用リンクから開いたとき（はじめての端末では、初期設定より先に出す）
    if (location.hash.startsWith('#/link')) {
      nav.hidden = true;
      renderLink(view, this);
      return;
    }
    if (!this.profile) {
      nav.hidden = true;
      renderOnboarding(view, this);
      return;
    }
    nav.hidden = false;
    const route = location.hash.replace('#/', '').split('?')[0] || 'home';
    const current = ROUTES[route] ?? SUB_ROUTES[route] ?? ROUTES.home;
    const tab = ROUTES[route] ? route : SUB_ROUTES[route]?.tab ?? 'home';
    for (const a of nav.querySelectorAll('a')) {
      a.setAttribute('aria-current', a.dataset.route === tab ? 'page' : 'false');
    }
    // はじめて開いた画面では、マスコットの案内を上に出す（登録・編集中と、初回の「ようこそ」では出さない）
    const busy = /[?&](new|edit)=/.test(location.hash) || sessionStorage.getItem('welcome');
    const hint = busy ? null : pageHint(ROUTES[route] || SUB_ROUTES[route] ? route : 'home');
    if (hint) root.prepend(hint);
    current.render(view, this);
    root.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  },
};

function buildTabbar() {
  const nav = document.getElementById('tabbar');
  for (const [key, r] of Object.entries(ROUTES)) {
    nav.append(
      h('a', { href: `#/${key}`, dataset: { route: key } }, icon(r.icon ?? key), h('span', {}, r.label)),
    );
  }
}

async function loadJson(path) {
  // 更新直後に古いデータを使わないよう、毎回サーバーに確認する（オフラインなら Service Worker が返す）
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path} の読み込みに失敗しました`);
  return res.json();
}

// 文字の大きさ（マイページで「大きめ」にした人）
document.documentElement.classList.toggle('large-text', localStorage.getItem('largeText') === '1');

async function main() {
  buildTabbar();
  const [foodData, commonData, menuData, genreData, profile] = await Promise.all([
    loadJson('data/foods.json'),
    loadJson('data/common-foods.json'),
    loadJson('data/menu-items.json'),
    loadJson('data/genre-dishes.json'),
    store.getProfile(),
  ]);
  app.foods = foodData.foods;
  app.foodsById = new Map(app.foods.map((f) => [f.id, f]));
  app.common = commonData.items;
  app.menu = menuData.items;
  app.genreDishes = genreData.items;
  await app.loadDishes();
  await app.loadPrices();
  app.setProfile(profile ?? null);

  await initSync(app);

  window.addEventListener('hashchange', () => app.render());
  app.render();

  // 読み込み直しのページから来たときは、まずホーム画面への追加をすすめる
  const params = new URLSearchParams(location.search);
  if (params.has('install') || params.has('openExternalBrowser') || params.has('t')) history.replaceState(null, '', location.pathname + location.hash);
  if (params.has('install') && app.profile) import('./ui/install.js').then((m) => m.offerInstall());

  // 記録をブラウザが勝手に消さないようにお願いする（対応ブラウザのみ）
  navigator.storage?.persist?.().catch(() => {});

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service Worker の登録に失敗', e));
  }
  // アプリを消さずに最新版にできるように（新しい版のお知らせ・下に引っぱって更新）
  initUpdate();
}

main().catch((e) => {
  console.error(e);
  const view = document.getElementById('view');
  clear(view).append(h('div', { class: 'card error' }, h('h2', {}, '読み込みに失敗しました'), h('p', {}, e.message)));
});
