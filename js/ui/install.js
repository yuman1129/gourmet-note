// ホーム画面に追加する方法の案内。スマホの画面を簡単な図で見せる。
import { h, openSheet } from './dom.js';
import { icon } from './icons.js';

const DISMISS_KEY = 'install-banner-dismissed';
let deferredPrompt = null;

// Android の Chrome や、パソコンの Chrome・Edge では、ボタン1つでインストールできる
// （iPhone の Safari にはこの仕組みがないので、共有メニューからの手順を案内する）
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  window.dispatchEvent(new Event('gn-install-ready'));
});
window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  window.dispatchEvent(new Event('gn-install-ready'));
});

/** ボタン1つで追加できるか */
export const canPromptInstall = () => !!deferredPrompt;

/** 追加の確認を出す。追加したら true */
export async function promptInstall() {
  if (!deferredPrompt) return false;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;
  return outcome === 'accepted';
}

/** LINE・Discord・Instagram などのアプリの中のブラウザか（ここからは追加できない） */
export function isInAppBrowser() {
  return /Line\/|Discord|Instagram|FBAN|FBAV|Twitter|MicroMessenger/i.test(navigator.userAgent);
}

/** パソコンか */
export const isDesktop = () => detectPlatform() === 'other' && !/Mobile/.test(navigator.userAgent);

/**
 * 「ホーム画面に追加」のカード。いちばん簡単なやり方を1つだけ見せる
 * - ボタン1つで追加できるとき（Android・パソコンの Chrome/Edge）: 大きなボタン
 * - iPhone: 3つの手順を図で
 * @param {{title?:string, onDone?:()=>void}} options
 */
export function installCard({ title, onDone } = {}) {
  if (isStandalone()) return null;
  const card = h('section', { class: 'card install-card' });
  const draw = () => {
    const platform = detectPlatform();
    const desktop = isDesktop();
    const where = desktop ? 'パソコン' : 'ホーム画面';
    card.replaceChildren(title === '' ? '' : h('h2', {}, title ?? `${where}に追加しましょう`));
    if (isInAppBrowser()) {
      card.append(
        h('p', {}, 'いま開いているのは LINE などのアプリの中の画面です。ここからは追加できないので、先に Safari（Android は Chrome）で開き直してください。'),
        h('ol', { class: 'guide' }, step(1, 'inApp', '右下のコンパスのボタン（LINE は右上の「…」→「ブラウザで開く」）を押す')),
      );
      return;
    }
    if (canPromptInstall()) {
      card.append(
        h('p', {}, desktop ? 'ボタンを押すと、デスクトップやスタートメニューからアプリのように開けるようになります。' : 'ボタンを押して「インストール」（または「追加」）を選ぶだけです。'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn primary block big-btn',
            onclick: async () => {
              const ok = await promptInstall();
              if (ok) {
                card.replaceChildren(h('h2', {}, '追加しました'), h('p', {}, `${where}の「グルメノート」のアイコンから開いてください。`));
                onDone?.();
              } else draw();
            },
          },
          desktop ? 'パソコンにアプリとして追加する' : 'ホーム画面に追加する',
        ),
      );
      return;
    }
    if (platform === 'ios') {
      card.append(
        h('p', {}, 'Safari の下にあるボタンから、3つの手順で追加できます。'),
        h(
          'ol',
          { class: 'guide' },
          step(1, 'iosMenu', '右下の「…」を押して「共有」を押す', '下に四角から矢印が出たマーク（共有）があるときは、それを押します。'),
          step(2, 'iosShare', '「ホーム画面に追加」を押して、右上の「追加」を押す', '見つからないときは、メニューを上に動かしてください。'),
          step(3, 'homeIcon', 'これからはホーム画面のアイコンから開く'),
        ),
      );
      return;
    }
    if (desktop) {
      card.append(
        h('p', {}, /Edg\//.test(navigator.userAgent) ? 'Edge の右上の「…」→「アプリ」→「このサイトをアプリとしてインストール」で追加できます。' : /Chrome\//.test(navigator.userAgent) ? 'Chrome のアドレス欄の右にあるパソコンのマーク（またはメニューの「キャスト、保存、共有」→「インストール」）で追加できます。' : 'Mac の Safari は「ファイル」→「Dockに追加」で追加できます。Chrome や Edge でも追加できます。'),
      );
      return;
    }
    card.append(h('ol', { class: 'guide' }, step(1, 'androidMenu', '右上の「︙」を押す'), step(2, 'androidAdd', '「ホーム画面に追加」または「アプリをインストール」を押す'), step(3, 'homeIcon', 'ホーム画面のアイコンから開く')));
  };
  window.addEventListener('gn-install-ready', () => card.isConnected && draw());
  draw();
  return card;
}

/** ホーム画面から開いているか */
export function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
}

export function detectPlatform() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}

/** ホームに出す「ホーム画面に追加しよう」の案内（追加済み・閉じた場合は出さない） */
export function installBanner() {
  if (isStandalone() || localStorage.getItem(DISMISS_KEY)) return null;
  const banner = h(
    'div',
    { class: 'banner install-banner' },
    h(
      'a',
      {
        href: '#/install',
        onclick: async (e) => {
          // ボタン1つで追加できるときは、その場で追加の確認を出す
          if (!canPromptInstall()) return;
          e.preventDefault();
          if (await promptInstall()) banner.remove();
        },
      },
      h('strong', {}, isDesktop() ? 'パソコンにアプリとして追加しよう' : 'ホーム画面に追加しよう'),
      h('span', {}, canPromptInstall() ? 'アプリのように開けて、記録も消えにくくなります。押すと追加できます →' : 'アプリのように開けて、記録も消えにくくなります。やり方を見る →'),
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'banner-close',
        'aria-label': '案内を閉じる',
        onclick: () => {
          localStorage.setItem(DISMISS_KEY, '1');
          banner.remove();
        },
      },
      '×',
    ),
  );
  return banner;
}

// ---- 図（SVG）。自分で書いた固定の図なので、文字列から組み立てる ----
const PHONE = (inner) =>
  `<svg viewBox="0 0 160 260" xmlns="http://www.w3.org/2000/svg" role="img">
    <rect x="6" y="4" width="148" height="252" rx="24" fill="var(--card)" stroke="var(--muted)" stroke-width="3"/>
    <rect x="60" y="12" width="40" height="8" rx="4" fill="var(--muted)" opacity=".5"/>
    ${inner}
  </svg>`;

const HIGHLIGHT = (x, y, r = 16) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="var(--accent)" stroke-width="4"/>
   <circle cx="${x}" cy="${y}" r="${r + 7}" fill="none" stroke="var(--accent)" stroke-width="2" opacity=".4"/>`;

const PAGE_LINES = `
  <rect x="22" y="40" width="116" height="34" rx="8" fill="var(--accent-soft)"/>
  <rect x="22" y="84" width="116" height="10" rx="5" fill="var(--line)"/>
  <rect x="22" y="102" width="90" height="10" rx="5" fill="var(--line)"/>
  <rect x="22" y="120" width="116" height="40" rx="8" fill="var(--line)"/>`;

const FIGURES = {
  // iPhone: 右下の「…」を押す
  iosMenu: PHONE(`${PAGE_LINES}
    <rect x="16" y="214" width="128" height="30" rx="15" fill="var(--line)"/>
    <text x="64" y="234" font-size="11" text-anchor="middle" fill="var(--muted)">github.io</text>
    <circle cx="128" cy="229" r="11" fill="var(--card)"/>
    <text x="128" y="233" font-size="14" text-anchor="middle" fill="var(--ink)" font-weight="700">…</text>
    ${HIGHLIGHT(128, 229)}`),
  // iPhone: 共有 → ホーム画面に追加
  iosShare: PHONE(`
    <rect x="14" y="90" width="132" height="150" rx="14" fill="var(--bg)" stroke="var(--line)" stroke-width="2"/>
    <text x="28" y="116" font-size="11" fill="var(--muted)">共有</text>
    <rect x="22" y="126" width="116" height="1" fill="var(--line)"/>
    <text x="28" y="148" font-size="11" fill="var(--muted)">コピー</text>
    <rect x="18" y="160" width="124" height="30" rx="8" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="3"/>
    <rect x="28" y="167" width="16" height="16" rx="4" fill="none" stroke="var(--ink)" stroke-width="2"/>
    <path d="M36 171v8M32 175h8" stroke="var(--ink)" stroke-width="2"/>
    <text x="52" y="180" font-size="11" font-weight="700" fill="var(--ink)">ホーム画面に追加</text>
    <text x="28" y="214" font-size="11" fill="var(--muted)">ブックマークを追加</text>`),
  // 追加後: ホーム画面のアイコン
  homeIcon: PHONE(`
    ${[0, 1, 2, 3]
      .map((i) => `<rect x="${22 + i * 31}" y="44" width="23" height="23" rx="6" fill="var(--line)"/>`)
      .join('')}
    ${[0, 1, 2]
      .map((i) => `<rect x="${22 + i * 31}" y="86" width="23" height="23" rx="6" fill="var(--line)"/>`)
      .join('')}
    <rect x="115" y="86" width="23" height="23" rx="6" fill="var(--accent)"/>
    <text x="126.5" y="102" font-size="11" text-anchor="middle" fill="#fff" font-weight="700">G</text>
    ${HIGHLIGHT(126.5, 97.5, 18)}
    <text x="126.5" y="128" font-size="8" text-anchor="middle" fill="var(--ink)">グルメノート</text>`),
  // Android: 右上の「︙」
  androidMenu: PHONE(`
    <rect x="16" y="26" width="128" height="26" rx="13" fill="var(--line)"/>
    <text x="64" y="43" font-size="11" text-anchor="middle" fill="var(--muted)">github.io</text>
    <circle cx="136" cy="39" r="2.2" fill="var(--ink)"/><circle cx="136" cy="45" r="2.2" fill="var(--ink)"/><circle cx="136" cy="33" r="2.2" fill="var(--ink)"/>
    ${HIGHLIGHT(136, 39, 13)}
    <g transform="translate(0,26)">${PAGE_LINES}</g>`),
  androidAdd: PHONE(`
    <rect x="50" y="30" width="98" height="140" rx="10" fill="var(--bg)" stroke="var(--line)" stroke-width="2"/>
    <text x="60" y="54" font-size="10" fill="var(--muted)">新しいタブ</text>
    <text x="60" y="78" font-size="10" fill="var(--muted)">履歴</text>
    <rect x="54" y="90" width="90" height="28" rx="6" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="3"/>
    <text x="60" y="108" font-size="9.5" font-weight="700" fill="var(--ink)">ホーム画面に追加</text>
    <text x="60" y="140" font-size="10" fill="var(--muted)">設定</text>`),
  // Discord・LINE などのアプリ内ブラウザ: コンパスで Safari を開く
  inApp: PHONE(`
    <circle cx="28" cy="40" r="11" fill="var(--line)"/>
    <text x="28" y="44" font-size="12" text-anchor="middle" fill="var(--ink)">×</text>
    <text x="84" y="44" font-size="11" text-anchor="middle" fill="var(--ink)">github.io</text>
    <g transform="translate(0,16)">${PAGE_LINES}</g>
    <rect x="70" y="214" width="76" height="30" rx="15" fill="var(--line)"/>
    <circle cx="128" cy="229" r="9" fill="none" stroke="var(--ink)" stroke-width="2"/>
    <path d="M131 226l-2 5-5 2 2-5z" fill="var(--ink)"/>
    ${HIGHLIGHT(128, 229)}`),
};

function figure(name) {
  const doc = new DOMParser().parseFromString(FIGURES[name], 'image/svg+xml');
  const svg = document.importNode(doc.documentElement, true);
  svg.setAttribute('aria-hidden', 'true');
  return h('div', { class: 'guide-fig' }, svg);
}

function step(n, fig, title, text) {
  return h('li', { class: 'guide-step' }, figure(fig), h('div', {}, h('p', { class: 'guide-title' }, h('span', { class: 'guide-num' }, n), title), text && h('p', { class: 'muted small' }, text)));
}

export function renderInstall(view) {
  const platform = detectPlatform();
  view.append(
    h('div', { class: 'page-head' }, h('a', { class: 'icon-btn', href: '#/home', 'aria-label': 'ホームに戻る' }, icon('chevronLeft')), h('h1', { class: 'page-title' }, 'ホーム画面に追加する')),
  );

  if (isStandalone()) {
    view.append(h('section', { class: 'card' }, h('p', {}, 'ホーム画面から開いています。準備はばっちりです！')));
  } else {
    view.append(installCard({ title: 'いちばん簡単なやり方' }));
  }

  view.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, 'なぜ追加するの？'),
      h(
        'ul',
        { class: 'guide-points' },
        h('li', {}, 'アプリのように1タップで開けます。'),
        h('li', {}, 'ホーム画面のアイコンから開けば、いつも同じ記録が使えます。'),
        h('li', {}, 'Safari だけで使っていると、しばらく開かない日が続いたときに記録が消えることがあります。ホーム画面に追加しておくと消えにくくなります。'),
      ),
    ),
  );

  view.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, 'Discord や LINE から開いたとき'),
      h('p', { class: 'muted small' }, 'アプリの中のブラウザでは、記録が別に保存されたり、うまく読み込めないことがあります。まず Safari（Android は Chrome）で開き直してください。'),
      h('ol', { class: 'guide' }, step(1, 'inApp', '右下のコンパスのボタンを押す', 'Safari で同じページが開きます。LINE は右上の「…」→「ブラウザで開く」。')),
    ),
  );

  const iosCard = h(
    'section',
    { class: 'card' },
    h('h2', {}, 'iPhone（Safari）'),
    h(
      'ol',
      { class: 'guide' },
      step(1, 'iosMenu', '右下の「…」を押して「共有」を選ぶ', '下に共有ボタン（四角から矢印が出たマーク）があるときは、それを押します。'),
      step(2, 'iosShare', '「ホーム画面に追加」を押す', '見つからないときは、メニューを下にスクロールしてください。最後に右上の「追加」を押します。'),
      step(3, 'homeIcon', 'ホーム画面のアイコンから開く', 'これからはこのアイコンから開いてください。'),
    ),
  );

  const installBtn =
    deferredPrompt &&
    h(
      'button',
      {
        type: 'button',
        class: 'btn primary block',
        onclick: () => promptInstall(),
      },
      'ボタン1つでインストールする',
    );
  const androidCard = h(
    'section',
    { class: 'card' },
    h('h2', {}, 'Android（Chrome）'),
    installBtn,
    h(
      'ol',
      { class: 'guide' },
      step(1, 'androidMenu', '右上の「︙」を押す'),
      step(2, 'androidAdd', '「ホーム画面に追加」または「アプリをインストール」を押す'),
      step(3, 'homeIcon', 'ホーム画面のアイコンから開く'),
    ),
  );

  view.append(...(platform === 'android' ? [androidCard, iosCard] : [iosCard, androidCard]));

  view.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, '機種変更や念のための保存'),
      h('p', { class: 'muted small' }, 'マイページの「スマホとパソコンで同じ記録を使う」で同期をはじめておくと、別のスマホやブラウザでも同じ記録を開けます。ファイルに書き出して残すこともできます。'),
      h('a', { class: 'btn ghost block', href: '#/settings' }, 'マイページを開く'),
    ),
  );
}

/** ホーム画面に追加していなければ、追加の案内をシートで出す */
export function offerInstall() {
  if (isStandalone()) return;
  const sheet = openSheet({ title: 'ホーム画面に追加しましょう', body: installCard({ title: '', onDone: () => setTimeout(() => sheet.close(), 1500) }), actions: [{ label: 'あとで' }] });
}
