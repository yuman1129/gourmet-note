// 撮った写真から、読みたい部分（栄養成分表示・レシート）だけを指でなぞって切り取る
// 切り取ると文字が大きく写るので、AIでも端末内の読み取りでも読みやすくなる
import { h, openSheet } from './dom.js';

const MAX_SIDE = 3200; // 元の写真が大きすぎるときは、この長さまで縮めてから扱う（メモリの節約）

/** 写真を読み込み、回転を反映したキャンバスにする */
async function toCanvas(file, quarter) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const hgt = Math.round(bitmap.height * scale);
  const swap = quarter % 2 === 1;
  const canvas = document.createElement('canvas');
  canvas.width = swap ? hgt : w;
  canvas.height = swap ? w : hgt;
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((quarter * Math.PI) / 2);
  ctx.drawImage(bitmap, -w / 2, -hgt / 2, w, hgt);
  bitmap.close?.();
  return canvas;
}

/**
 * 指でなぞった四角（表示上の座標）を、元の写真の座標に直す。小さすぎる四角は「全体」とみなす
 * @returns {{x:number, y:number, w:number, h:number}|null}
 */
export function toSourceRect(rect, viewW, viewH, srcW, srcH, minSide = 24) {
  if (!rect) return null;
  const x0 = Math.max(0, Math.min(rect.x0, rect.x1));
  const y0 = Math.max(0, Math.min(rect.y0, rect.y1));
  const x1 = Math.min(viewW, Math.max(rect.x0, rect.x1));
  const y1 = Math.min(viewH, Math.max(rect.y0, rect.y1));
  if (x1 - x0 < minSide || y1 - y0 < minSide) return null;
  const sx = srcW / viewW;
  const sy = srcH / viewH;
  return { x: Math.round(x0 * sx), y: Math.round(y0 * sy), w: Math.round((x1 - x0) * sx), h: Math.round((y1 - y0) * sy) };
}

function canvasToBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92));
}

/**
 * 切り取りの画面を開く
 * @returns {Promise<Blob|null>} 切り取った写真（全体のときはそのまま）。やめたときは null
 */
export function cropPhoto(file, { title = '読みたい部分を囲んでください', hint = '指でなぞって四角で囲むと、その部分だけを大きくして読みます。' } = {}) {
  return new Promise((resolve) => {
    let quarter = 0;
    let source = null;
    let rect = null;
    let dragging = false;
    let done = false;
    const view = h('canvas', { class: 'crop-canvas', 'aria-label': '写真。指でなぞって読みたい部分を囲みます' });
    const info = h('p', { class: 'muted small crop-info' }, hint);

    const draw = () => {
      if (!source) return;
      const ctx = view.getContext('2d');
      ctx.clearRect(0, 0, view.width, view.height);
      ctx.drawImage(source, 0, 0, view.width, view.height);
      const r = toSourceRect(rect, view.width, view.height, view.width, view.height, 4);
      if (!r) return;
      // 囲んだ外側を暗くする
      ctx.fillStyle = 'rgb(0 0 0 / 50%)';
      ctx.beginPath();
      ctx.rect(0, 0, view.width, view.height);
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.fill('evenodd');
      ctx.strokeStyle = '#ff8a3d';
      ctx.lineWidth = Math.max(2, view.width / 160);
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    };

    const layout = async () => {
      source = await toCanvas(file, quarter);
      // 表示の大きさ: 画面の幅とシートの高さに収める（実際の画素は端末の解像度に合わせる）
      const maxW = Math.min(520, window.innerWidth - 40);
      const maxH = Math.round(window.innerHeight * 0.5);
      const fit = Math.min(maxW / source.width, maxH / source.height);
      const cssW = Math.round(source.width * fit);
      const cssH = Math.round(source.height * fit);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      view.style.width = `${cssW}px`;
      view.style.height = `${cssH}px`;
      view.width = Math.round(cssW * dpr);
      view.height = Math.round(cssH * dpr);
      rect = null;
      draw();
    };

    const point = (e) => {
      const b = view.getBoundingClientRect();
      return { x: ((e.clientX - b.left) / b.width) * view.width, y: ((e.clientY - b.top) / b.height) * view.height };
    };
    view.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const p = point(e);
      rect = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
      dragging = true;
      view.setPointerCapture?.(e.pointerId);
      draw();
    });
    view.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const p = point(e);
      rect.x1 = p.x;
      rect.y1 = p.y;
      draw();
    });
    const end = () => {
      dragging = false;
      info.textContent = toSourceRect(rect, view.width, view.height, view.width, view.height) ? '囲んだ部分を読みます。やり直すときは、もう一度なぞってください。' : hint;
    };
    view.addEventListener('pointerup', end);
    view.addEventListener('pointercancel', end);

    const finish = async (useRect) => {
      done = true;
      const r = useRect ? toSourceRect(rect, view.width, view.height, source.width, source.height) : null;
      if (!r && quarter === 0) return resolve(file);
      const out = document.createElement('canvas');
      const area = r ?? { x: 0, y: 0, w: source.width, h: source.height };
      out.width = area.w;
      out.height = area.h;
      out.getContext('2d').drawImage(source, area.x, area.y, area.w, area.h, 0, 0, area.w, area.h);
      resolve(await canvasToBlob(out));
    };

    const dialog = openSheet({
      title,
      body: [
        info,
        h('div', { class: 'crop-stage' }, view),
        h(
          'button',
          {
            type: 'button',
            class: 'btn small ghost crop-rotate',
            onclick: () => {
              quarter = (quarter + 1) % 4;
              layout();
            },
          },
          '↻ 写真を回す',
        ),
      ],
      actions: [
        { label: '写真全体で読む', onClick: () => finish(false) },
        { label: '囲んだ部分を読む', primary: true, onClick: () => finish(true) },
      ],
    });
    dialog.classList.add('crop-sheet');
    dialog.addEventListener('close', () => {
      if (!done) resolve(null);
    });
    layout().catch((err) => {
      console.error(err);
      // 読み込めない形式のときは、切り取らずにそのまま使う
      done = true;
      dialog.close();
      resolve(file);
    });
  });
}
