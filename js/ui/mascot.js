// 案内役のマスコット「めだまる」の絵。目玉焼きの帽子をかぶった、世話好きなたまご（オリジナルのキャラクター）。
// 画像ファイルを使わず SVG を組み立てるので、軽く、オフラインでも表示でき、表情だけを差し替えられる。
// 別のキャラクターに替えるときは、このファイルの NAME と drawBody を書き換えればよい。
export const NAME = 'めだまる';

/** 表情: normal=ふつう / happy=うれしい / worry=しんぱい / think=かんがえ中 */
export const MOODS = ['normal', 'happy', 'worry', 'think'];

const INK = '#4a2c1a';
const line = (c, w) => `fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

// 目・口・ほお。cx: 顔の中心、y: 目の高さ、d: 目の間隔の半分、r: 目の大きさ
function face(mood, cx, y, d, r = 7) {
  const L = cx - d,
    R = cx + d,
    s = `stroke="${INK}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"`;
  const eye = (x, dx = 0, dy = 0) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.25}" fill="${INK}"/><circle cx="${x + r * 0.3 + dx}" cy="${y - r * 0.45 + dy}" r="${r * 0.36}" fill="#fff"/>`;
  const cheeks = `<ellipse cx="${L - r * 1.7}" cy="${y + r * 2}" rx="${r * 1.15}" ry="${r * 0.75}" fill="#ff8f6b" opacity=".6"/><ellipse cx="${R + r * 1.7}" cy="${y + r * 2}" rx="${r * 1.15}" ry="${r * 0.75}" fill="#ff8f6b" opacity=".6"/>`;
  const m = y + r * 1.7;
  if (mood === 'happy')
    return (
      cheeks +
      `<path d="M${L - r} ${y + 3}q${r} ${-r * 1.7} ${r * 2} 0M${R - r} ${y + 3}q${r} ${-r * 1.7} ${r * 2} 0" fill="none" ${s}/><path d="M${cx - r * 1.7} ${m - 3}h${r * 3.4}a${r * 1.7} ${r * 2.1} 0 0 1 ${-r * 3.4} 0z" fill="#8c2f1b" ${s}/><path d="M${cx - r * 0.95} ${m + r * 1.05}q${r * 0.95} ${-r} ${r * 1.9} 0q${-r * 0.95} ${r * 1.1} ${-r * 1.9} 0z" fill="#ff8f7a"/>`
    );
  if (mood === 'worry')
    return (
      cheeks +
      eye(L) +
      eye(R) +
      `<path d="M${L - r} ${y - r * 1.7}l${r * 1.7} ${-r * 0.8}M${R + r} ${y - r * 1.7}l${-r * 1.7} ${-r * 0.8}" fill="none" ${s}/><path d="M${cx - r} ${m + r * 0.6}q${r} ${-r * 1.1} ${r * 2} 0" fill="none" ${s}/><path d="M${R + r * 3} ${y - r * 2.6}q${r * 1.1} ${r * 1.6} 0 ${r * 2}q${-r * 1.1} ${-r * 0.4} 0 ${-r * 2}z" fill="#74c0fc"/>`
    );
  if (mood === 'think')
    return (
      cheeks +
      eye(L, 1, -1) +
      eye(R, 1, -1) +
      `<path d="M${R - r} ${y - r * 2.2}q${r} ${-r * 0.8} ${r * 2} 0" fill="none" ${s}/><ellipse cx="${cx + 2}" cy="${m + 2}" rx="${r * 0.55}" ry="${r * 0.65}" fill="#8c2f1b"/>`
    );
  return cheeks + eye(L) + eye(R) + `<path d="M${cx - r * 1.3} ${m - 2}q${r * 0.65} ${r} ${r * 1.3} 0q${r * 0.65} ${r} ${r * 1.3} 0" fill="none" ${s}/>`;
}

const spoon = (x, y, rot) =>
  `<g transform="translate(${x} ${y}) rotate(${rot})"><path d="M0 2V-34" stroke="#b98a5a" stroke-width="7" stroke-linecap="round"/><ellipse cx="0" cy="-46" rx="12" ry="15" fill="#d9a873"/><ellipse cx="0" cy="-45" rx="7.5" ry="10" fill="#b98a5a"/></g>`;

const drawBody = (m) => {
  const up = m === 'happy';
  return `<path d="M82 172v12M118 172v12" ${line('#e0a030', 9)}/><path d="M74 186h14M112 186h14" ${line('#e0a030', 9)}/>
 <path d="M48 124${up ? 'Q28 110 28 92' : 'Q32 132 32 148'}" ${line('#f1dfc8', 13)}/><path d="M152 124${m === 'think' ? 'Q166 132 154 116' : 'Q172 122 172 104'}" ${line('#f1dfc8', 13)}/>
 ${m === 'think' ? '' : spoon(172, 106, 12)}
 <path d="M100 30C136 30 158 80 158 116C158 152 134 176 100 176S42 152 42 116C42 80 64 30 100 30z" fill="#fff6e6" stroke="#ecd6b8" stroke-width="4"/>
 <path d="M146 78C156 104 158 140 124 166C146 158 156 140 156 116C156 102 152 90 146 78z" fill="#f3dfc3"/>
 <path d="M48 56C40 38 62 34 72 26C86 12 104 14 116 22C134 20 156 32 150 48C160 62 142 72 128 64C114 74 98 62 84 68C68 76 50 70 48 56z" fill="#fff" stroke="#e8d5bb" stroke-width="4" stroke-linejoin="round"/>
 <ellipse cx="102" cy="40" rx="24" ry="17" fill="#ffb224"/><path d="M88 36q5-8 14-8" ${line('#ffe3a0', 5)}/>
 <path d="M50 142Q100 164 150 142L145 155Q100 174 55 155z" fill="#e8590c"/><path d="M66 154l-10 20 14-3 9 9 5-22z" fill="#c2470a"/>
 ${face(m, 100, 104, 23)}`;
};

/** マスコットの絵（SVG 要素）を作る。隣にせりふの文字があるので、読み上げでは飛ばす */
export function mascot(mood = 'normal', size = 72) {
  const t = document.createElement('template');
  // 中身はこのファイルに書いた決まった図形だけ（利用者の入力は入らない）
  t.innerHTML = `<svg class="mascot" viewBox="0 0 200 200" width="${size}" height="${size}" aria-hidden="true">${drawBody(MOODS.includes(mood) ? mood : 'normal')}</svg>`;
  return t.content.firstElementChild;
}
