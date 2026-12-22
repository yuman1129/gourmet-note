// 写真から文字を読み取る（Tesseract.js）。すべてスマホの中で処理し、写真はどこにも送らない。
// 読み取りの部品（約5MB）は、はじめて使うときだけ読み込む。

const BASE = new URL('../../vendor/tesseract/', import.meta.url).href;
let workerPromise = null;
let progressHandler = () => {};

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('読み取りの部品を読み込めませんでした。電波のよい場所でもう一度お試しください。'));
    document.head.append(s);
  });
}

async function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      if (!window.Tesseract) await loadScript(`${BASE}tesseract.min.js`);
      return window.Tesseract.createWorker('jpn', 1, {
        workerPath: `${BASE}worker.min.js`,
        corePath: `${BASE}core`,
        langPath: `${BASE}lang`,
        gzip: true,
        logger: (m) => progressHandler(m),
      });
    })().catch((e) => {
      workerPromise = null;
      throw e;
    });
  }
  return workerPromise;
}

// ---- 写真の下ごしらえ ----
// 読み取りがうまくいかないときは、やり方を変えて最大3回読む
// 1. 白黒＋コントラスト  2. 明るさのムラをならして2値化（影・反射に強い）  3. 円筒の曲がりを伸ばしてから2値化（ペットボトル・缶）

async function loadCanvas(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  // 小さすぎる写真は拡大し、大きすぎる写真は縮める（文字の高さが20px以上になるように）
  const long = Math.max(bitmap.width, bitmap.height);
  const scale = long < 1600 ? Math.min(2, 1600 / long) : Math.min(1, 2400 / long);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas;
}

/** 明るさ（0〜255）の配列にする */
export function toGray(rgba, n) {
  const g = new Uint8ClampedArray(n);
  for (let i = 0, j = 0; j < n; i += 4, j += 1) g[j] = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
  return g;
}

/** コントラストを強める */
export function stretchContrast(gray) {
  // 明るさの下位2%・上位2%を黒・白にする
  const hist = new Uint32Array(256);
  for (const v of gray) hist[v] += 1;
  const cut = gray.length * 0.02;
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < cut; ) lo += 1;
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < cut; ) hi -= 1;
  const range = Math.max(1, hi - lo);
  return gray.map((v) => ((v - lo) * 255) / range);
}

/**
 * まわりの明るさと比べて白黒にする（影や光の反射があっても文字が残る）
 * 積分画像で、周囲 win×win の平均より少し暗い点を黒にする
 */
export function adaptiveThreshold(gray, w, hgt, win = Math.max(15, Math.round(Math.min(w, hgt) / 24) | 1), offset = 12) {
  const integral = new Float64Array((w + 1) * (hgt + 1));
  for (let y = 0; y < hgt; y += 1) {
    let row = 0;
    for (let x = 0; x < w; x += 1) {
      row += gray[y * w + x];
      integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row;
    }
  }
  const r = win >> 1;
  const out = new Uint8ClampedArray(w * hgt);
  for (let y = 0; y < hgt; y += 1) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(hgt, y + r + 1);
    for (let x = 0; x < w; x += 1) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const sum = integral[y1 * (w + 1) + x1] - integral[y0 * (w + 1) + x1] - integral[y1 * (w + 1) + x0] + integral[y0 * (w + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      out[y * w + x] = gray[y * w + x] < mean - offset ? 0 : 255;
    }
  }
  return out;
}

/**
 * 円筒（ペットボトル・缶）の曲がりを伸ばす。写真の横幅いっぱいが円筒の見えている面だと考え、
 * 端に行くほど縮んで見える文字を、もとの幅に戻す
 * @param {number} maxAngle 写真の端が円筒の中心から何ラジアンの位置か（約57°）
 */
export function unwrapCylinder(gray, w, hgt, maxAngle = 1.0) {
  const outW = Math.round((w * maxAngle) / Math.sin(maxAngle));
  const out = new Uint8ClampedArray(outW * hgt);
  const half = w / 2;
  for (let x = 0; x < outW; x += 1) {
    const theta = ((x + 0.5) / outW - 0.5) * 2 * maxAngle;
    const sx = half + (half * Math.sin(theta)) / Math.sin(maxAngle) - 0.5;
    const x0 = Math.max(0, Math.min(w - 1, Math.floor(sx)));
    const x1 = Math.min(w - 1, x0 + 1);
    const t = sx - x0;
    for (let y = 0; y < hgt; y += 1) out[y * outW + x] = gray[y * w + x0] * (1 - t) + gray[y * w + x1] * t;
  }
  return { gray: out, width: outW };
}

function grayToCanvas(gray, w, hgt) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = hgt;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, hgt);
  for (let i = 0, j = 0; j < gray.length; i += 4, j += 1) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = gray[j];
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

const VARIANTS = [
  { label: '白黒にして読み取り', psm: '3', make: (g) => g },
  { label: '影や反射をならして読み取り', psm: '6', make: (g, w, hgt) => ({ gray: adaptiveThreshold(g.gray, w, hgt), width: w }) },
  { label: 'ボトルの曲がりを伸ばして読み取り', psm: '6', make: (g, w, hgt) => { const u = unwrapCylinder(g.gray, w, hgt); return { gray: adaptiveThreshold(u.gray, u.width, hgt), width: u.width }; } },
];

/**
 * 写真の文字を読み取る
 * score を渡すと、読み取った文章の点数（例: 読めた栄養素の数）が maxScore に届くまで、やり方を変えて読み直す
 * @param {File} file
 * @param {(status: string, ratio: number) => void} onProgress
 * @param {{score?: (text:string)=>number, maxScore?: number}} options
 */
export async function recognizeImage(file, onProgress = () => {}, { score, maxScore = 5 } = {}) {
  let step = 0;
  const tries = score ? VARIANTS.length : 1;
  progressHandler = (m) => {
    if (m.status === 'recognizing text') onProgress(`${VARIANTS[step].label}${tries > 1 ? `（${step + 1}/${tries}）` : ''}`, (step + m.progress) / tries);
    else if (/load|initializ/.test(m.status)) onProgress('読み取りの準備をしています（はじめてのときは少し時間がかかります）', m.progress ?? 0);
  };
  onProgress('写真を準備しています', 0);
  const [worker, canvas] = await Promise.all([getWorker(), loadCanvas(file)]);
  const w = canvas.width;
  const hgt = canvas.height;
  const base = { gray: stretchContrast(toGray(canvas.getContext('2d').getImageData(0, 0, w, hgt).data, w * hgt)), width: w };

  let best = { text: '', score: -1 };
  for (step = 0; step < tries; step += 1) {
    const v = VARIANTS[step].make(base, w, hgt);
    await worker.setParameters({ tessedit_pageseg_mode: VARIANTS[step].psm });
    const { data } = await worker.recognize(grayToCanvas(v.gray, v.width, hgt));
    const s = score ? score(data.text) : 0;
    if (s > best.score) best = { text: data.text, score: s };
    if (!score || s >= maxScore) break;
  }
  return best.text;
}
