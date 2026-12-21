// Service Worker: アプリ本体とデータをキャッシュして、オフラインでも動くようにする。
// ファイルを更新したら CACHE_VERSION を上げると、利用者の端末のキャッシュも入れ替わる。
const CACHE_VERSION = 'gourmet-note-v2';

const APP_SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'vendor/chart.umd.min.js',
  'js/app.js',
  'js/db/store.js',
  'js/domain/advice.js',
  'js/domain/calc.js',
  'js/domain/dri.js',
  'js/domain/nutrients.js',
  'js/domain/parse.js',
  'js/domain/planner.js',
  'js/domain/recommend.js',
  'js/domain/search.js',
  'js/ui/analysis.js',
  'js/ui/components.js',
  'js/ui/dishes.js',
  'js/ui/dom.js',
  'js/ui/home.js',
  'js/ui/icons.js',
  'js/ui/log.js',
  'js/ui/onboarding.js',
  'js/ui/profile-form.js',
  'js/ui/settings.js',
  'data/foods.json',
  'data/common-foods.json',
  'data/menu-items.json',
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

// キャッシュを先に返し、裏でネットワークから最新を取ってキャッシュを更新する（stale-while-revalidate）
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const network = fetch(request)
        .then((res) => {
          if (res.ok) cache.put(request, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached ?? network;
    }),
  );
});
