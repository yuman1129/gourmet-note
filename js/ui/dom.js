// 画面づくりの小さな道具。フレームワークを使わずに DOM を組み立てる。

/**
 * 要素を作る。h('button', { class: 'btn', onclick }, '押す')
 * 文字列の子要素は textContent として入るので、HTML として解釈されない（XSS対策）。
 */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.firstChild.remove();
  return el;
}

/** 画面下に短いお知らせを出す */
export function toast(message) {
  const el = h('div', { class: 'toast', role: 'status' }, message);
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 300);
  }, 2200);
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

export function formatDateLabel(dateKey, todayKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const w = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  const label = `${m}月${d}日（${w}）`;
  return dateKey === todayKey ? `今日 ${label}` : label;
}

/** CSS 変数の値を読む（グラフの色をテーマに合わせるため） */
export function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/**
 * 画面下から出るシート（ダイアログ）を開く。背景を押すか「閉じる」で閉じる。
 * @param {{title:string, subtitle?:string, body?:Node|Node[], actions?:{label:string, primary?:boolean, onClick?:() => (void|boolean|Promise<void|boolean>)}[]}} options
 *   onClick が false を返したときは閉じない
 */
export function openSheet({ title, subtitle, body, actions = [{ label: '閉じる' }] }) {
  const titleId = `sheet-${Math.random().toString(36).slice(2)}`;
  const dialog = h(
    'dialog',
    { class: 'sheet', 'aria-labelledby': titleId },
    h('div', { class: 'sheet-handle', 'aria-hidden': 'true' }),
    h('header', { class: 'sheet-header' }, h('h2', { id: titleId }, title), subtitle && h('p', { class: 'muted small' }, subtitle)),
    h('div', { class: 'sheet-body' }, body),
    h(
      'div',
      { class: `sheet-actions n${actions.length}` },
      actions.map((a) =>
        h(
          'button',
          {
            type: 'button',
            class: `btn ${a.primary ? 'primary' : ''}`,
            onclick: async () => {
              const keepOpen = (await a.onClick?.()) === false;
              if (!keepOpen) dialog.close();
            },
          },
          a.label,
        ),
      ),
    ),
  );
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close(); // 背景を押したら閉じる
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
