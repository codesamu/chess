// Stockfish 19 (lite build, single thread) in its own Web Worker, used for the
// Sandbox top moves. It reaches a much deeper search in a fraction of a second
// compared with the app's JavaScript engine. Every call resolves null when the
// engine cannot load, so the caller can fall back to the JS engine.
//
// Files: /vendor/stockfish/stockfish-19-lite-single.{js,wasm} (GPLv3, see
// /vendor/stockfish/COPYING.txt). The worker script finds the .wasm beside it.

const SF_URL = '/vendor/stockfish/stockfish-19-lite-single.js';
const MATE_BASE = 100000; // matches bot.js MATE
const LOAD_TIMEOUT_MS = 20000;

let worker = null;
let loading = null; // Promise while the worker starts
let active = null; // job being computed
let waiting = null; // newest job queued behind active
let disabled = false; // engine failed to load: stop trying for this page

function load() {
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    let w;
    try {
      w = new Worker(SF_URL);
    } catch (err) {
      reject(err);
      return;
    }
    let ready = false;
    const timer = setTimeout(() => {
      if (!ready) reject(new Error('Stockfish load timeout'));
    }, LOAD_TIMEOUT_MS);
    w.onmessage = (e) => {
      const line = typeof e.data === 'string' ? e.data : '';
      if (!line) return;
      if (!ready) {
        if (line === 'uciok') w.postMessage('isready');
        else if (line === 'readyok') {
          ready = true;
          clearTimeout(timer);
          worker = w;
          resolve();
        }
        return;
      }
      if (active && active.onLine) active.onLine(line);
    };
    w.onerror = () => {
      clearTimeout(timer);
      if (!ready) reject(new Error('Stockfish failed to load'));
      // A crash after load: drop the dead worker and fail what is running.
      worker = null;
      loading = null;
      const job = active;
      active = null;
      if (job) job.finish(null);
      next();
    };
    w.postMessage('uci');
  }).catch((err) => {
    loading = null;
    disabled = true;
    throw err;
  });
  return loading;
}

function next() {
  if (active || !waiting) return;
  const job = waiting;
  waiting = null;
  start(job);
}

async function start(job) {
  active = job;
  try {
    await load();
  } catch {
    if (active === job) active = null;
    job.finish(null);
    next();
    return;
  }
  if (active !== job) {
    next();
    return;
  }
  worker.postMessage(`setoption name MultiPV value ${job.limit}`);
  worker.postMessage(`position fen ${job.fen}`);
  worker.postMessage(job.depth
    ? `go depth ${job.depth} movetime ${job.movetime}`
    : `go movetime ${job.movetime}`);
}

// Stockfish counts moves to mate; bot.js uses MATE - plies (odd plies for a
// mate by the side to move), so a mate in 1 is 99999, mate in 2 is 99997 and
// mate in 3 is 99995. Keeping the distance lets the UI show "M1", "M2", "M3".
function scoreOf(kind, value) {
  if (kind !== 'mate') return value;
  const n = Math.max(1, Math.abs(value));
  const score = MATE_BASE - (2 * n - 1);
  return value > 0 ? score : -score;
}

// Top moves for the side to move in fen, best first: [{ uci, score }] with the
// score in centipawns from the side-to-move point of view (a forced mate is
// reported as about 100000, like bot.js). `[]` means no legal moves; null means
// Stockfish could not answer.
export function stockfishTopMoves(fen, opts = {}) {
  const limit = Math.max(1, Math.min(5, Number(opts.limit) || 3));
  const movetime = Math.max(50, Number(opts.movetime) || 350);
  const depth = Number(opts.depth) || 0;
  return new Promise((resolve) => {
    if (disabled || typeof Worker === 'undefined') {
      resolve(null);
      return;
    }
    const found = new Map(); // multipv index -> { uci, score }
    const job = {
      fen,
      limit,
      movetime,
      depth,
      finish: (res) => resolve(res),
      onLine(line) {
        if (line.startsWith('info ')) {
          if (!line.includes(' pv ')) return;
          const mp = / multipv (\d+)/.exec(line);
          const sc = / score (cp|mate) (-?\d+)/.exec(line);
          const pv = / pv (\S+)/.exec(line);
          if (!mp || !sc || !pv) return;
          const k = Number(mp[1]) - 1;
          if (k < 0 || k >= limit) return;
          found.set(k, { uci: pv[1], score: scoreOf(sc[1], Number(sc[2])) });
        } else if (line.startsWith('bestmove')) {
          const best = line.split(/\s+/)[1];
          const out = [];
          for (let k = 0; k < limit; k++) {
            const item = found.get(k);
            if (item) out.push(item);
          }
          if (!out.length && best && best !== '(none)' && best !== '0000') {
            out.push({ uci: best, score: 0 });
          }
          active = null;
          job.finish(out);
          next();
        }
      }
    };
    if (!active) {
      start(job);
    } else {
      if (waiting) waiting.finish(null); // a newer request replaces the queued one
      waiting = job;
      try {
        if (worker) worker.postMessage('stop');
      } catch {
        // The worker is not up yet; the queued job starts after the active one.
      }
    }
  });
}
