// 案内役のマスコット「ノトまる」の絵。アプリのアイコン（湯気の立つノート）がもとになったオリジナルのキャラクター。
// 画像ファイルを使わず SVG を組み立てるので、軽く、オフラインでも表示でき、表情だけを差し替えられる。
// 別のキャラクターに替えるときは、このファイルの NAME と drawBody を書き換えればよい。
export const NAME = 'ノトまる';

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
  return `<path d="M80 168v15M118 168v15" ${line('#c2470a', 13)}/><path d="M74 185h12M118 185h12" ${line('#c2470a', 9)}/>
 <path d="M50 116${up ? 'Q28 104 24 84' : 'Q30 122 27 140'}" ${line('#e8590c', 12)}/>
 <path d="M150 116${m === 'think' ? 'Q168 122 164 104' : 'Q170 114 172 98'}" ${line('#e8590c', 12)}/>
 ${m === 'think' ? '' : spoon(172, 100, 14)}
 <g transform="rotate(-3 100 108)">
 <rect x="42" y="50" width="118" height="124" rx="17" fill="#c2470a"/>
 <rect x="52" y="55" width="104" height="113" rx="9" fill="#ead9c4"/>
 <rect x="50" y="52" width="102" height="113" rx="10" fill="#fff8ec"/>
 <path d="M76 142h66M76 154h66" stroke="#f3dcc0" stroke-width="3"/>
 <path d="M42 67a17 17 0 0 1 17-17h9v124h-9a17 17 0 0 1-17-17z" fill="#e8590c"/>
 <path d="M50 74h10M50 98h10M50 122h10M50 146h10" ${line('#ffd8a8', 5)}/>
 <path d="M126 50h17v36l-8.500-8-8.500 8z" fill="#2f9e44"/>
 ${face(m, 108, 106, 21)}</g>
 <path d="M84 40c-9-11 9-17 0-30M104 38c-9-11 9-17 0-30" ${line('#2f9e44', 6.5)}/>`;
};

/** マスコットの絵（SVG 要素）を作る。隣にせりふの文字があるので、読み上げでは飛ばす */
export function mascot(mood = 'normal', size = 72) {
  const t = document.createElement('template');
  // 中身はこのファイルに書いた決まった図形だけ（利用者の入力は入らない）
  t.innerHTML = `<svg class="mascot" viewBox="0 0 200 200" width="${size}" height="${size}" aria-hidden="true">${drawBody(MOODS.includes(mood) ? mood : 'normal')}</svg>`;
  return t.content.firstElementChild;
}
