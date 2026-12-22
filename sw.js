// Service Worker: アプリ本体とデータをキャッシュして、オフラインでも動くようにする。
// ファイルを更新したら node scripts/bump-version.mjs で CACHE_VERSION と index.html の版番号をそろえて上げる。
const CACHE_VERSION = 'gourmet-note-v36';

const APP_SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'vendor/chart.umd.min.js',
  'js/app.js',
  'js/ai/config.js',
  'js/ai/features.js',
  'js/ai/gemini.js',
  'js/db/store.js',
  'js/domain/advice.js',
  'js/domain/age-plan.js',
  'js/domain/burden.js',
  'js/domain/calc.js',
  'js/domain/dri.js',
  'js/domain/goals.js',
  'js/domain/guide.js',
  'js/domain/label.js',
  'js/domain/money.js',
  'js/domain/nutrients.js',
  'js/domain/occupations.js',
  'js/domain/parse.js',
  'js/domain/planner.js',
  'js/domain/recipes.js',
  'js/domain/recommend.js',
  'js/domain/search.js',
  'js/domain/shopping.js',
  'js/domain/timing.js',
  'js/sync/code.js',
  'js/sync/sync.js',
  'js/ui/ai-chain.js',
  'js/ui/ai-product.js',
  'js/ui/analysis.js',
  'js/ui/components.js',
  'js/ui/crop.js',
  'js/ui/dishes.js',
  'js/ui/dom.js',
  'js/ui/guide.js',
  'js/ui/home.js',
  'js/ui/install.js',
  'js/ui/icons.js',
  'js/ui/log.js',
  'js/ui/mascot.js',
  'js/ui/money.js',
  'js/ui/ocr.js',
  'js/ui/onboarding.js',
  'js/ui/profile-form.js',
  'js/ui/recipes.js',
  'js/ui/settings.js',
  'js/ui/shopping.js',
  'js/ui/sync.js',
  'js/ui/timing.js',
  'js/ui/update.js',
  'data/foods.json',
  'data/common-foods.json',
  'data/menu-items.json',
  'data/genre-dishes.json',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// ネットワークを優先し、つながらないときだけキャッシュを返す（network-first）。
// キャッシュを先に返すと、更新直後に古いファイルと新しいファイルが混ざって動かなくなることがあるため。
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      try {
        // ブラウザの HTTP キャッシュも使わず、毎回サーバーに更新を確認する
        const res = request.mode === 'navigate' ? await fetch(request) : await fetch(request, { cache: 'no-cache' });
        if (res.ok) cache.put(request, res.clone());
        return res;
      } catch (e) {
        const cached = await cache.match(request, { ignoreSearch: true });
        if (cached) return cached;
        throw e;
      }
    }),
  );
});
