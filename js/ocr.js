// Texterkennung für Screenshots, direkt im Browser (Tesseract.js). Bilder verlassen das Gerät nicht.
// Beim ersten Gebrauch lädt der Browser Erkennungs-Software und deutsche Sprachdaten (einige MB)
// vom CDN; danach liegen sie im Browser-Speicher.

const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.esm.min.js';
const MAX_SIDE = 2600; // grössere Bilder verkleinern (schneller, kaum schlechter)
const MIN_WIDTH = 1000; // kleine Bilder vergrössern (Tesseract liest kleine Schrift schlecht)

let workerPromise = null;
let progressHandler = () => {};

async function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const mod = await import(TESSERACT);
      const createWorker = mod.createWorker || mod.default?.createWorker;
      return createWorker('deu', 1, {
        logger: (m) => {
          if (m.status === 'recognizing text') progressHandler('Lese Text', m.progress);
          else if (/loading|initializ/i.test(m.status)) progressHandler('Lade Texterkennung', m.progress);
        },
      });
    })().catch(() => {
      workerPromise = null;
      throw new Error(navigator.onLine
        ? 'Die Texterkennung konnte nicht geladen werden. Bitte später nochmals versuchen.'
        : 'Für den ersten Gebrauch der Texterkennung braucht es eine Internetverbindung.');
    });
  }
  return workerPromise;
}

/** Bereitet ein Bild vor: Grösse anpassen, Graustufen, dunkle Screenshots (Dark Mode) invertieren. */
async function prepare(file) {
  const bmp = await createImageBitmap(file);
  let scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  if (bmp.width * scale < MIN_WIDTH) scale = Math.min(MIN_WIDTH / bmp.width, 3);
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();

  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    d[i] = d[i + 1] = d[i + 2] = y;
    sum += y;
  }
  // Heller Text auf dunklem Grund liest Tesseract schlechter, also umkehren
  if (sum / (d.length / 4) < 110) {
    for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255 - d[i];
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Liest Text aus einem oder mehreren Bildern (z. B. ein Rezept über zwei Screenshots).
 * onProgress(text, anteil) meldet den Fortschritt (anteil von 0 bis 1).
 */
export async function recognizeImages(files, onProgress = () => {}) {
  progressHandler = onProgress;
  const worker = await getWorker();
  const texts = [];
  for (let i = 0; i < files.length; i++) {
    const prefix = files.length > 1 ? `Bild ${i + 1} von ${files.length}: ` : '';
    progressHandler = (label, p) => onProgress(prefix + label, p);
    onProgress(prefix + 'Bereite Bild vor', 0);
    const canvas = await prepare(files[i]);
    const { data } = await worker.recognize(canvas);
    texts.push(data.text);
  }
  return texts.join('\n');
}
