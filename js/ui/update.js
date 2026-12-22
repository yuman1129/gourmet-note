// アプリを消さずに最新版にする仕組み。
// - 起動したときと、アプリに戻ってきたときに、公開中の版番号（sw.js の CACHE_VERSION）を確かめる
// - 新しい版があれば画面の上にお知らせを出す
// - 画面のいちばん上で下に引っぱるか、「最新版にする」ボタンで読み込み直す
// 記録は端末の IndexedDB にあるので、読み込み直しても消えない。
import { h } from './dom.js';

/** いま動いている版の番号（index.html の import map が ?v=番号 を付けている） */
export const CURRENT_VERSION = Number(new URL(import.meta.url).searchParams.get('v')) || 0;

/** sw.js の中身から版番号を取り出す */
export function parseVersion(swText) {
  const m = /CACHE_VERSION = 'gourmet-note-v(\d+)'/.exec(swText ?? '');
  return m ? Number(m[1]) : 0;
}

/** 公開中の版番号を調べる。調べられないとき（電波なしなど）は 0 */
export async function latestVersion() {
  try {
    const res = await fetch(`sw.js?check=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return 0;
    return parseVersion(await res.text());
  } catch {
    return 0;
  }
}

/** 最新版を読み込み直す。記録は消えない */
export async function applyUpdate() {
  showToast('最新版を読み込んでいます…');
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.update();
      // 新しい Service Worker が入りきるのを少しだけ待つ
      const next = reg.installing ?? reg.waiting;
      if (next) {
        await new Promise((resolve) => {
          const t = setTimeout(resolve, 4000);
          next.addEventListener('statechange', () => {
            if (next.state === 'activated' || next.state === 'redundant') {
              clearTimeout(t);
              resolve();
            }
          });
        });
      }
    }
  } catch (e) {
    console.warn('更新の確認に失敗', e);
  }
  // ?t= を付けて、どこにも古い画面が残らないように開き直す（app.js が t を消す）
  const url = new URL(location.href);
  url.searchParams.set('t', String(Date.now()));
  location.replace(url.toString());
}

let lastCheck = 0;
let banner = null;

async function check() {
  if (Date.now() - lastCheck < 60_000) return;
  lastCheck = Date.now();
  const latest = await latestVersion();
  if (latest > CURRENT_VERSION && CURRENT_VERSION > 0) showBanner(latest);
}

function showBanner() {
  if (banner?.isConnected) return;
  banner = h(
    'div',
    { class: 'update-banner', role: 'status' },
    h('span', {}, '新しい版があります'),
    h('button', { type: 'button', class: 'btn small primary', onclick: () => applyUpdate() }, '更新する'),
  );
  document.body.append(banner);
}

function showToast(text) {
  document.querySelector('.update-toast')?.remove();
  document.body.append(h('div', { class: 'update-toast', role: 'status' }, text));
}

/** 下に引っぱって更新（画面のいちばん上にいるときだけ） */
function setupPullToRefresh() {
  const THRESHOLD = 80;
  const indicator = h('div', { class: 'pull-indicator', 'aria-hidden': 'true' }, h('span', { class: 'pull-arrow' }), h('span', { class: 'pull-text' }, '引っぱって最新にする'));
  document.body.append(indicator);
  let startY = null;
  let dy = 0;
  const blocked = () => document.querySelector('dialog[open]') || document.activeElement?.matches?.('input, textarea, select');
  window.addEventListener(
    'touchstart',
    (e) => {
      startY = window.scrollY <= 0 && e.touches.length === 1 && !blocked() ? e.touches[0].clientY : null;
      dy = 0;
    },
    { passive: true },
  );
  window.addEventListener(
    'touchmove',
    (e) => {
      if (startY == null) return;
      dy = e.touches[0].clientY - startY;
      if (dy <= 0 || window.scrollY > 0) {
        indicator.style.transform = '';
        indicator.classList.remove('show', 'ready');
        return;
      }
      const pull = Math.min(dy * 0.5, THRESHOLD);
      indicator.classList.add('show');
      indicator.classList.toggle('ready', dy * 0.5 >= THRESHOLD);
      indicator.querySelector('.pull-text').textContent = dy * 0.5 >= THRESHOLD ? '指をはなすと最新にします' : '引っぱって最新にする';
      indicator.style.transform = `translate(-50%, ${pull}px)`;
    },
    { passive: true },
  );
  window.addEventListener('touchend', () => {
    if (startY == null) return;
    const ready = dy * 0.5 >= THRESHOLD;
    startY = null;
    indicator.style.transform = '';
    indicator.classList.remove('show', 'ready');
    if (ready) applyUpdate();
  });
}

/** 起動時に1回だけ呼ぶ */
export function initUpdate() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  check();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  if ('ontouchstart' in window) setupPullToRefresh();
}

/** マイページ用: 版番号と「最新版にする」ボタン */
export function updateCard() {
  const status = h('p', { class: 'muted small' }, `いまの版：v${CURRENT_VERSION}`);
  const btn = h(
    'button',
    {
      type: 'button',
      class: 'btn block primary',
      onclick: async () => {
        btn.disabled = true;
        status.textContent = '確認しています…';
        const latest = await latestVersion();
        if (latest && latest <= CURRENT_VERSION) {
          status.textContent = `いまの版：v${CURRENT_VERSION}（最新です）`;
          btn.disabled = false;
          return;
        }
        applyUpdate();
      },
    },
    '最新版にする',
  );
  return h(
    'section',
    { class: 'card' },
    h('h2', {}, 'アプリの更新'),
    h('p', { class: 'muted small' }, 'アプリを消さなくても最新版にできます。ホームなどで画面のいちばん上から下に引っぱっても更新できます。記録は消えません。'),
    status,
    btn,
  );
}
