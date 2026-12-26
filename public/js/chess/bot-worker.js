import { parseFen, toFen, findMoveByUci, toSan, uciOf } from './engine.js';
import { chooseMove, analyseMoves } from './bot.js';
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
    if (task === 'sandbox') {
      const limit = Number(e.data.limit) || 3;
      const scored = analyseMoves(state, depth || 3);
      const top = scored.slice(0, limit).map((s) => ({
        uci: uciOf(s.move), san: toSan(state, s.move), score: s.score
      }));
      self.postMessage({ id, top });
      return;
    }
    const move = chooseMove(state, { level });
    self.postMessage({ id, move, fen: move ? toFen(state) : fen });
  } catch (err) {
    self.postMessage({ id, move: null, review: null, top: null, error: String(err && err.message ? err.message : err) });
  }
};
