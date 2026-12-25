import { parseFen, toFen } from './engine.js';
import { chooseMove } from './bot.js';

self.onmessage = (e) => {
  const { id, fen, level } = e.data || {};
  try {
    const state = parseFen(fen);
    const move = chooseMove(state, { level });
    self.postMessage({ id, move, fen: move ? toFen(state) : fen });
  } catch (err) {
    self.postMessage({ id, move: null, error: String(err && err.message ? err.message : err) });
  }
};
