// Scan moves: upload an image of a move list. OCR (Tesseract.js, vendored and
// running in the browser; the image never goes to the server) reads the text
// into the review box, then Stockfish checks every move on the shared review
// stage.

import { h, icon, toast } from '../ui.js';
import reviewView from './review.js';
import { tidyOcrText } from '../chess/pgn.js';

const TESS = '/vendor/tesseract/';
const MAX_BYTES = 20 * 1024 * 1024;

let tesseractLoad = null;
function loadTesseract() {
  if (!tesseractLoad) {
    tesseractLoad = import(TESS + 'tesseract.esm.min.js')
      .then((m) => m.default || m)
      .catch((err) => {
        tesseractLoad = null;
        throw err;
      });
  }
  return tesseractLoad;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not open that image.'));
    img.src = url;
  });
}

// Greyscale, stretch the contrast and turn light text on a dark background
// dark on light: Tesseract reads black text on white best. Small screenshots
// are upscaled so the letter shapes are bigger.
export function preprocessImage(img) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) throw new Error('The image is empty.');
  let scale = iw < 800 ? 3 : iw < 1500 ? 2 : 1;
  if (iw * scale > 2400) scale = 2400 / iw;
  if (scale < 1) scale = 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(iw * scale));
  canvas.height = Math.max(1, Math.round(ih * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = image.data;
  const n = canvas.width * canvas.height;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) {
    const g = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    d[i] = d[i + 1] = d[i + 2] = g;
    sum += g;
  }
  const invert = sum / n < 118;
  let lo = 255;
  let hi = 0;
  const step = Math.max(1, Math.floor(n / 60000));
  for (let p = 0; p < n; p += step) {
    const g = d[p * 4];
    if (g < lo) lo = g;
    if (g > hi) hi = g;
  }
  const span = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    let g = ((d[i] - lo) * 255) / span;
    if (invert) g = 255 - g;
    g = g < 0 ? 0 : g > 255 ? 255 : g;
    d[i] = d[i + 1] = d[i + 2] = g;
    d[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function ocrStatus(m) {
  if (!m) return 'Starting OCR...';
  const st = String(m.status || '');
  const p = typeof m.progress === 'number' ? Math.round(m.progress * 100) : null;
  if (st.includes('recognizing')) return p === null ? 'Reading the text...' : `Reading the text... ${p}%`;
  if (st.includes('language') || st.includes('core') || st.includes('initializ')) {
    return p === null ? 'Loading the OCR engine...' : `Loading the OCR engine... ${p}%`;
  }
  return 'Starting OCR...';
}

export default async function scanView(ctx) {
  let ocrWorker = null;
  let ocrWorkerPromise = null;
  let busy = false;
  let destroyed = false;
  let generation = 0;
  let previewUrl = null;
  let setText = null;

  const chooseLabel = h('span', {}, 'Choose image');
  const fileInput = h('input', {
    type: 'file', accept: 'image/*', hidden: true,
    onchange: () => {
      const f = fileInput.files && fileInput.files[0];
      if (f) readFile(f);
    }
  });
  const chooseBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => fileInput.click() },
    h('span', { html: icon('scan', 15) }), chooseLabel);
  const againBtn = h('button', { class: 'btn small ghost', type: 'button', hidden: true, onclick: () => fileInput.click() }, 'Choose another image');
  const preview = h('img', { class: 'scan-preview', alt: 'Selected image of moves', hidden: true });
  const statusEl = h('p', { class: 'tiny muted scan-status' }, 'A screenshot or a clean photo of typed moves works best.');
  const progressBar = h('span');
  const progressEl = h('div', { class: 'scan-progress', hidden: true }, progressBar);

  function setStatus(text) {
    statusEl.textContent = text;
  }
  function setProgress(show, pct) {
    progressEl.hidden = !show;
    progressBar.style.width = `${show ? Math.max(0, Math.min(100, pct || 0)) : 0}%`;
  }

  function getWorker() {
    if (ocrWorker) return Promise.resolve(ocrWorker);
    if (!ocrWorkerPromise) {
      ocrWorkerPromise = (async () => {
        const Tesseract = await loadTesseract();
        const worker = await Tesseract.createWorker('eng', 1, {
          workerPath: TESS + 'worker.min.js',
          corePath: TESS,
          langPath: TESS,
          workerBlobURL: false,
          logger: (m) => {
            if (destroyed || !busy) return;
            setStatus(ocrStatus(m));
            if (m && typeof m.progress === 'number' && String(m.status || '').includes('recognizing')) {
              setProgress(true, m.progress * 100);
            }
          }
        });
        await worker.setParameters({
          tessedit_pageseg_mode: '6',
          preserve_interword_spaces: '1',
          user_defined_dpi: '300'
        });
        if (destroyed) {
          worker.terminate().catch(() => {});
          return null;
        }
        ocrWorker = worker;
        return worker;
      })().catch((err) => {
        ocrWorkerPromise = null;
        throw err;
      });
    }
    return ocrWorkerPromise;
  }

  async function readFile(file) {
    if (destroyed) return;
    if (!file || !/^image\//.test(file.type || '')) {
      toast('Pick an image file (PNG or JPG).');
      return;
    }
    if (file.size > MAX_BYTES) {
      toast('That image is too large. Use one under 20 MB.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    preview.src = previewUrl;
    preview.hidden = false;
    againBtn.hidden = false;
    const gen = ++generation;
    busy = true;
    chooseBtn.disabled = true;
    chooseLabel.textContent = 'Reading image...';
    setStatus('Starting OCR...');
    setProgress(true, 0);
    try {
      const img = await loadImage(previewUrl);
      const canvas = preprocessImage(img);
      const worker = await getWorker();
      if (destroyed || gen !== generation) return;
      if (!worker) throw new Error('OCR is not available.');
      setStatus('Reading the text...');
      const { data } = await worker.recognize(canvas);
      if (destroyed || gen !== generation) return;
      const text = tidyOcrText(data && data.text ? data.text : '');
      if (!text) {
        setStatus('No text was found in that image. Try a clearer image of the moves.');
        return;
      }
      if (setText) setText(text);
      setStatus('Text ready in the Moves box below. Fix anything OCR got wrong, pick the side you played, then press Review with Stockfish.');
    } catch (err) {
      if (destroyed || gen !== generation) return;
      setStatus(`OCR could not read it: ${err && err.message ? err.message : 'unknown error'}`);
    } finally {
      if (gen === generation) {
        busy = false;
        chooseBtn.disabled = false;
        chooseLabel.textContent = 'Choose image';
        setProgress(false, 0);
      }
    }
  }

  function onDragOver(e) {
    e.preventDefault();
    dropEl.classList.add('over');
  }
  function onDragLeave() {
    dropEl.classList.remove('over');
  }
  function onDrop(e) {
    e.preventDefault();
    dropEl.classList.remove('over');
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) readFile(file);
  }
  function onPaste(e) {
    const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
    for (const it of items) {
      if (it.type && it.type.startsWith('image/')) {
        const file = it.getAsFile();
        if (file) {
          e.preventDefault();
          readFile(file);
          return;
        }
      }
    }
  }
  window.addEventListener('paste', onPaste);

  const dropEl = h('div', {
    class: 'scan-drop',
    ondragover: onDragOver,
    ondragleave: onDragLeave,
    ondrop: onDrop
  },
    h('p', { class: 'tiny muted', style: { marginBottom: '10px' } }, 'Drop an image here, paste a screenshot (Ctrl/Cmd+V), or choose one.'),
    h('div', { class: 'row', style: { justifyContent: 'center' } }, chooseBtn, againBtn),
    preview
  );

  const lead = h('div', { class: 'card stack-s' },
    h('div', { class: 'kicker' }, 'SCAN MOVES FROM AN IMAGE'),
    h('p', { class: 'tiny muted' }, 'Choose a screenshot or photo of a move list (for example "1. e4 e5 2. Nf3 Nc6"). OCR reads the text in your browser, so the image never goes to the server. Check the text, then review it with Stockfish.'),
    fileInput,
    dropEl,
    statusEl,
    progressEl,
    h('p', { class: 'tiny muted' }, 'OCR works best on typed moves: a screenshot from chess.com, lichess or a PGN viewer. Handwriting is not read reliably.')
  );

  const res = await reviewView(ctx, {
    stockfish: true,
    lead,
    onReady(api) {
      setText = api.setText;
    }
  });

  const baseCleanup = res && res.cleanup;
  return {
    el: res.el,
    cleanup() {
      destroyed = true;
      generation++;
      window.removeEventListener('paste', onPaste);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = null;
      }
      const w = ocrWorker;
      ocrWorker = null;
      ocrWorkerPromise = null;
      if (w) w.terminate().catch(() => {});
      if (typeof baseCleanup === 'function') baseCleanup();
    }
  };
}
