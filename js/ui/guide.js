// 案内役のマスコットが話す部品（ホームのひとこと・画面ごとの案内・使い方ツアー）
import { PAGE_HINTS, TOUR } from '../domain/guide.js';
import { h, openSheet } from './dom.js';
import { NAME, mascot } from './mascot.js';

const OFF_KEY = 'guideOff'; // '1' ならひとことを出さない
const SEEN_KEY = 'guideSeen'; // 「わかった」を押した画面の一覧

export const guideEnabled = () => localStorage.getItem(OFF_KEY) !== '1';

export function setGuideEnabled(on) {
  if (on) localStorage.removeItem(OFF_KEY);
  else localStorage.setItem(OFF_KEY, '1');
}

const seenPages = () => (localStorage.getItem(SEEN_KEY) ?? '').split(',').filter(Boolean);

/** 画面ごとの案内を、もう一度はじめから出す */
export const resetHints = () => localStorage.removeItem(SEEN_KEY);

/** ホームのひとこと。マスコットを押すと次のせりふに進む */
export function talk(lines) {
  if (!guideEnabled() || lines.length === 0) return null;
  let i = 0;
  const face = h('button', { type: 'button', class: 'talk-face', 'aria-label': `${NAME}の次のひとことを聞く`, onclick: () => ((i = (i + 1) % lines.length), draw(true)) });
  const bubble = h('div', { class: 'talk-bubble', 'aria-live': 'polite' });
  const draw = (hop) => {
    const { mood, text, link } = lines[i];
    const art = mascot(mood, 84);
    if (hop) art.classList.add('hop');
    face.replaceChildren(art);
    bubble.replaceChildren(
      h('span', { class: 'talk-name' }, NAME, lines.length > 1 && h('small', { class: 'muted' }, `　${NAME}を押すと次の話`)),
      h('p', {}, text),
      link ? h('a', { class: 'link small', href: link.href }, `${link.label} →`) : '',
    );
  };
  draw(false);
  return h('section', { class: 'talk', 'aria-label': `${NAME}のひとこと` }, face, bubble);
}

/** はじめて開いた画面で出す案内。「わかった」を押すと、その画面では出さない */
export function pageHint(route) {
  const hint = PAGE_HINTS[route];
  if (!hint || !guideEnabled() || seenPages().includes(route)) return null;
  const el = h(
    'section',
    { class: 'talk page-hint', 'aria-label': `${NAME}の案内` },
    h('div', { class: 'talk-face' }, mascot(hint.mood, 84)),
    h(
      'div',
      { class: 'talk-bubble' },
      h('span', { class: 'talk-name' }, NAME),
      h('p', {}, hint.text),
      h(
        'button',
        {
          type: 'button',
          class: 'btn small ghost',
          onclick: () => {
            localStorage.setItem(SEEN_KEY, [...seenPages(), route].join(','));
            el.remove();
          },
        },
        'わかった',
      ),
    ),
  );
  return el;
}

/** 使い方ツアーを開く */
export function openTour() {
  let i = 0;
  const body = h('div', { class: 'tour', 'aria-live': 'polite' });
  const move = (n) => ((i += n), draw());
  const draw = () => {
    const step = TOUR[i];
    const last = i === TOUR.length - 1;
    body.replaceChildren(
      mascot(step.mood, 150),
      h('h3', {}, step.title),
      h('p', {}, step.text(NAME)),
      h('p', { class: 'tour-dots', 'aria-label': `${TOUR.length}枚中${i + 1}枚目` }, TOUR.map((_, n) => h('span', { class: n === i ? 'on' : '' }))),
      h(
        'div',
        { class: 'tour-nav' },
        h('button', { type: 'button', class: 'btn', disabled: i === 0, onclick: () => move(-1) }, 'もどる'),
        last
          ? h('a', { class: 'btn primary', href: '#/log', onclick: () => dialog.close() }, '記録してみる')
          : h('button', { type: 'button', class: 'btn primary', onclick: () => move(1) }, 'つぎへ'),
      ),
    );
  };
  draw();
  const dialog = openSheet({ title: 'グルメノートの使い方', body });
  return dialog;
}
