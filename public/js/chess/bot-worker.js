import { parseFen, toFen, findMoveByUci } from './engine.js';
import { chooseMove } from './bot.js';
import { reviewPosition } from './coach.js';

self.onmessage = (e) => {
  const { id, task, fen, level, uci, depth } = e.data || {};
  try {
    const state = parseFen(fen);
    if (task === 'review') {
      const move = uci ? findMoveByUci(state, uci) : null;
      const review = move ? reviewPosition(state, move, { depth: depth || 3 }) : null;
      self.postMessage({ id, review });
      return;
    }
    const move = chooseMove(state, { level });
    self.postMessage({ id, move, fen: move ? toFen(state) : fen });
  } catch (err) {
    self.postMessage({ id, move: null, review: null, error: String(err && err.message ? err.message : err) });
  }
};
