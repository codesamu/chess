// Ask the bot for a move in a Web Worker so the page never freezes.
// Falls back to a synchronous call on the main thread if workers fail.

let worker = null;
let seq = 0;
const waiting = new Map();

function failAll() {
  for (const [, resolve] of waiting) resolve(null);
  waiting.clear();
}

function getWorker() {
  if (worker) return worker;
  try {
    worker = new Worker('/js/chess/bot-worker.js', { type: 'module' });
    worker.onmessage = (e) => {
      const { id, move } = e.data || {};
      const resolve = waiting.get(id);
      if (resolve) {
        waiting.delete(id);
        resolve(move || null);
      }
    };
    worker.onerror = () => {
      worker = null;
      failAll();
    };
    return worker;
  } catch {
    return null;
  }
}

function askWorker(fen, level) {
  return new Promise((resolve) => {
    const w = getWorker();
    if (!w) return resolve(null);
    const id = ++seq;
    waiting.set(id, resolve);
    try {
      w.postMessage({ id, fen, level });
    } catch {
      waiting.delete(id);
      resolve(null);
    }
  });
}

export async function getBotMove(fen, level) {
  const fromWorker = await askWorker(fen, level);
  if (fromWorker) return fromWorker;
  const [{ chooseMove }, { parseFen }] = await Promise.all([
    import('./bot.js'),
    import('./engine.js')
  ]);
  return chooseMove(parseFen(fen), { level });
}
