// Ask the bot (and the coach) in a Web Worker so the page never freezes.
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
      const { id } = e.data || {};
      const resolve = waiting.get(id);
      if (resolve) {
        waiting.delete(id);
        resolve(e.data || null);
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

function askWorker(payload) {
  return new Promise((resolve) => {
    const w = getWorker();
    if (!w) return resolve(null);
    const id = ++seq;
    waiting.set(id, resolve);
    try {
      w.postMessage({ ...payload, id });
    } catch {
      waiting.delete(id);
      resolve(null);
    }
  });
}

export async function getBotMove(fen, level) {
  const data = await askWorker({ fen, level });
  if (data && data.move) return data.move;
  const [{ chooseMove }, { parseFen }] = await Promise.all([
    import('./bot.js'),
    import('./engine.js')
  ]);
  return chooseMove(parseFen(fen), { level });
}

// Top moves for the side to move in fen, best first (sandbox). `engine: 'old'`
// runs the frozen original engine at depth 3; `engine: 'new'` the improved
// iterative-deepening JS search (up to maxDepth under timeMs); the default
// 'sf' asks Stockfish 19 in its own worker, which answers much faster. If
// Stockfish cannot load, the improved JS search runs instead.
export async function getTopMoves(fen, opts = {}) {
  const legacy = opts.engine === 'old';
  const improved = opts.engine === 'new';
  const limit = Number(opts.limit) || 3;
  const maxDepth = Number(opts.maxDepth) || 5;
  const depth = Number(opts.depth) || (legacy ? 3 : maxDepth);
  const timeMs = Number(opts.timeMs) || 1500;
  if (!legacy && !improved) {
    const [{ stockfishTopMoves }, { parseFen, findMoveByUci, toSan }] = await Promise.all([
      import('./stockfish.js'),
      import('./engine.js')
    ]);
    const sf = await stockfishTopMoves(fen, { limit, movetime: Number(opts.movetime) || 350 });
    if (sf) {
      const state = parseFen(fen);
      const top = [];
      for (const m of sf) {
        const mv = findMoveByUci(state, m.uci);
        if (mv) top.push({ uci: m.uci, san: toSan(state, mv), score: m.score });
      }
      return top.slice(0, limit);
    }
  }
  const data = legacy ? await askWorker({ task: 'sandbox', fen, engine: 'old', depth: 3, maxDepth: 3, timeMs, limit }) : await askWorker({ task: 'sandbox', fen, engine: 'new', depth: maxDepth, maxDepth, timeMs, limit });
  if (data && Array.isArray(data.top)) return data.top;
  const [{ parseFen, toSan, uciOf }] = await Promise.all([import('./engine.js')]);
  const state = parseFen(fen);
  let scored;
  if (legacy) {
    const { analyseMoves } = await import('./bot-legacy.js');
    scored = analyseMoves(state, depth);
  } else {
    const { analyseTopMoves } = await import('./bot.js');
    scored = analyseTopMoves(state, { maxDepth, timeMs, limit });
  }
  return scored.slice(0, limit).map((s) => ({
    uci: uciOf(s.move), san: toSan(state, s.move), score: s.score
  }));
}

// fen: position BEFORE the move; uci: the move that was played.
export async function getReview(fen, uci, depth = 3) {
  const data = await askWorker({ task: 'review', fen, uci, depth });
  if (data && 'review' in data) return data.review || null;
  const [{ reviewPosition }, { parseFen, findMoveByUci }] = await Promise.all([
    import('./coach.js'),
    import('./engine.js')
  ]);
  const state = parseFen(fen);
  const move = findMoveByUci(state, uci);
  return move ? reviewPosition(state, move, { depth }) : null;
}
