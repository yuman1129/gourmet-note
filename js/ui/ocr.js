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

/** 写真を読み取りやすい大きさ・白黒にする */
async function prepareImage(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  // 白黒にして、コントラストを少し強める
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = Math.max(0, Math.min(255, (y - 128) * 1.4 + 128));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * 写真の文字を読み取る
 * @param {File} file
 * @param {(status: string, ratio: number) => void} onProgress
 */
export async function recognizeImage(file, onProgress = () => {}) {
  progressHandler = (m) => {
    if (m.status === 'recognizing text') onProgress('文字を読み取っています', m.progress);
    else if (/load|initializ/.test(m.status)) onProgress('読み取りの準備をしています（はじめてのときは少し時間がかかります）', m.progress ?? 0);
  };
  onProgress('写真を準備しています', 0);
  const [worker, canvas] = await Promise.all([getWorker(), prepareImage(file)]);
  const { data } = await worker.recognize(canvas);
  return data.text;
}
