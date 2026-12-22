// 同期の画面: マイページのカード、コードを入れるシート、リンクから開いたときの確認
import { formatCode } from '../sync/code.js';
import { deleteRemote, join, peek, shareUrl, startSync, stopSync, syncNow, syncState } from '../sync/sync.js';
import { h, openSheet, toast } from './dom.js';
import { detectPlatform, installCard, isStandalone } from './install.js';

const time = (ms) => new Date(ms).toLocaleTimeString('ja-JP', { hour: 'numeric', minute: '2-digit' });

/** 押している間は二度押しできないようにして、失敗したらお知らせを出す */
function actionButton(label, busyLabel, cls, fn) {
  const btn = h('button', { type: 'button', class: cls }, label);
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = busyLabel;
    try {
      await fn();
    } catch (e) {
      toast(e.message);
    }
    btn.disabled = false;
    btn.textContent = label;
  });
  return btn;
}

async function copy(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    toast(message);
  } catch {
    toast('コピーできませんでした。文字を長押ししてコピーしてください');
  }
}

/** マイページのカード */
export function syncCard(app) {
  const card = h('section', { class: 'card sync-card' });
  const draw = () => {
    card.replaceChildren(h('h2', {}, 'スマホとパソコンで同じ記録を使う'), ...(syncState.on ? onView() : offView(app)));
  };
  const onChange = () => (card.isConnected ? draw() : window.removeEventListener('gn-sync', onChange));
  window.addEventListener('gn-sync', onChange);
  draw();
  return card;
}

function offView(app) {
  return [
    syncState.error && h('p', { class: 'sync-error' }, syncState.error),
    h('p', {}, 'はじめると、あなた専用のリンクができます。ほかのスマホやパソコンでそのリンクを開くと、同じ記録が出ます。登録やパスワードはいりません。'),
    h('p', { class: 'muted small' }, '記録とプロフィールは暗号化してサーバーに預けます。リンクを知っている人だけが見られます。'),
    actionButton('同期をはじめる', '準備しています…', 'btn primary block big-btn', async () => {
      await startSync();
      if (!syncState.error) openShareSheet();
    }),
    h('button', { type: 'button', class: 'btn block', onclick: () => openCodeSheet(app) }, 'ほかの端末のコードを入れる'),
  ].filter(Boolean);
}

function onView() {
  return [
    h('p', { class: 'sync-status' }, syncState.lastAt ? `同期しています（最後に確認：${time(syncState.lastAt)}）` : '同期の準備をしています'),
    syncState.error && h('p', { class: 'sync-error' }, syncState.error),
    h('button', { type: 'button', class: 'btn primary block big-btn', onclick: openShareSheet }, 'ほかの端末をつなぐ'),
    actionButton('今すぐ同期', '同期しています…', 'btn block', async () => {
      await syncNow();
      toast(syncState.error ? '同期できませんでした' : '同期しました');
    }),
    h(
      'details',
      { class: 'sync-more' },
      h('summary', {}, '同期をやめる'),
      h('p', { class: 'muted small' }, 'どちらを選んでも、この端末の記録は残ります。'),
      actionButton('この端末だけやめる', '止めています…', 'btn block', async () => {
        await stopSync();
        toast('この端末の同期を止めました');
      }),
      actionButton('サーバーの記録も消して、全部の端末でやめる', '消しています…', 'btn block danger-text', async () => {
        if (!window.confirm('サーバーに預けた記録を消して、すべての端末の同期を止めます。それぞれの端末の中の記録は残ります。よろしいですか？')) return;
        await deleteRemote();
        toast('サーバーの記録を消しました');
      }),
    ),
  ].filter(Boolean);
}

/** つなぎ方（リンクとコード）を見せるシート */
export function openShareSheet() {
  const { code } = syncState;
  if (!code) return;
  const url = shareUrl(code);
  openSheet({
    title: 'ほかの端末をつなぐ',
    body: [
      h('h3', {}, 'リンクで（パソコンや、ほかのスマホ）'),
      h('p', { class: 'small' }, '自分あてに送って、つなぎたい端末で開きます。'),
      navigator.share && h('button', { type: 'button', class: 'btn primary block', onclick: () => navigator.share({ title: 'グルメノート', text: '自分用のグルメノートのリンク', url }).catch(() => {}) }, 'リンクを送る'),
      h('button', { type: 'button', class: `btn block ${navigator.share ? '' : 'primary'}`, onclick: () => copy(url, 'リンクをコピーしました') }, 'リンクをコピー'),
      h('h3', {}, 'コードで（iPhoneのホーム画面のアプリ）'),
      h('p', { class: 'small' }, 'つなぎたい端末でグルメノートを開き、最初の画面かマイページの「ほかの端末のコードを入れる」に入れます。'),
      h('p', { class: 'sync-code' }, formatCode(code)),
      h('button', { type: 'button', class: 'btn block', onclick: () => copy(formatCode(code), 'コードをコピーしました') }, 'コードをコピー'),
      h('p', { class: 'sync-warning small' }, 'このリンクとコードは自分専用です。知っている人は、記録を見たり変えたりできます。アプリを人に紹介するときは、送らないでください。'),
      h('p', { class: 'muted small' }, 'メモなどに残しておくと、機種変更のときも記録を戻せます。なくしたコードを調べる方法はありません。'),
    ],
  });
}

/** コードを入れるシート */
export function openCodeSheet(app, initial = '') {
  const input = h('input', { type: 'text', class: 'code-input', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'XXXX-XXXX-XXXX-XXXX', 'aria-label': '16文字のコード', value: initial });
  const message = h('p', { class: 'form-error', role: 'alert' });
  let found = null;
  const body = h('div', {}, h('p', {}, 'もとの端末の、マイページ →「ほかの端末をつなぐ」に出る16文字を入れてください。リンクをそのまま貼り付けても使えます。'), input, message);
  const sheet = openSheet({
    title: 'ほかの端末のコードを入れる',
    body,
    actions: [
      { label: 'やめる' },
      {
        label: 'つなぐ',
        primary: true,
        onClick: async () => {
          const btn = sheet.querySelector('.sheet-actions .primary');
          if (btn.disabled) return false;
          btn.disabled = true;
          message.textContent = found ? '' : '確かめています…';
          try {
            if (!found) {
              found = await peek(input.value);
              body.replaceChildren(...confirmText(app, found));
              return false;
            }
            await finishJoin(found);
            app.render();
          } catch (e) {
            message.textContent = e.message;
            return false;
          } finally {
            btn.disabled = false;
          }
        },
      },
    ],
  });
}

function confirmText(app, found) {
  return [
    h('p', { class: 'sync-owner' }, found.name ? `「${found.name}」さんの記録（${found.days}日分）` : `記録（${found.days}日分）`),
    h('p', {}, 'この端末でも、この記録を使いますか？'),
    app.profile && h('p', { class: 'sync-warning small' }, 'この端末に今ある記録は消えずに、1つに合わさります。ほかの人の記録のときは、混ざってしまうので「やめる」を押してください。プロフィールは、つなぐ先のものになります。'),
  ].filter(Boolean);
}

async function finishJoin(found) {
  await join(found);
  toast(syncState.error ?? 'つながりました');
}

/** 専用リンク（#/link?k=…）から開いたときの画面 */
export function renderLink(view, app) {
  const code = location.hash;
  // コードがアドレス欄や履歴に残らないようにする
  history.replaceState(null, '', `${location.pathname}#/link`);
  const card = h('section', { class: 'card' }, h('h1', { class: 'page-title' }, '記録をつなぐ'), h('p', {}, '確かめています…'));
  const show = (...children) => card.replaceChildren(h('h1', { class: 'page-title' }, '記録をつなぐ'), ...children.filter(Boolean));
  const leave = () => app.go('home');
  if (!code.includes('k=')) {
    leave();
    return;
  }

  view.append(card);
  const load = async () => {
    try {
      const found = await peek(code);
      if (syncState.code === found.code) {
        toast('この端末は、もうつながっています');
        leave();
        return;
      }
      show(
        ...confirmText(app, found),
        actionButton('この記録を使う', 'つないでいます…', 'btn primary block big-btn', async () => {
          await finishJoin(found);
          if (detectPlatform() === 'ios' && !isStandalone()) {
            show(h('p', {}, 'つながりました。続けてホーム画面に追加すると、次からはアイコンを押すだけで同じ記録を開けます。'), h('button', { type: 'button', class: 'btn block', onclick: leave }, 'このまま使う'));
            card.after(installCard());
          } else leave();
        }),
        h('button', { type: 'button', class: 'btn block link-cancel', onclick: leave }, 'やめる'),
      );
    } catch (e) {
      show(h('p', { class: 'form-error' }, e.message), e.kind === 'offline' || e.kind === 'busy' ? h('button', { type: 'button', class: 'btn primary block', onclick: load }, 'もう一度ためす') : null, h('button', { type: 'button', class: 'btn block', onclick: leave }, 'アプリを開く'));
    }
  };
  load();
}
