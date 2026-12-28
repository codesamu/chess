// Stockfish move review for the Scan moves view. Asks the vendored Stockfish 19
// worker for the best few moves in the position before each move, then gives
// the played move the same verdicts as coach.js (Best / Excellent / Good /
// Inaccuracy / Mistake / Blunder) and the move that was better.
// If Stockfish cannot load, the caller's normal JavaScript review runs instead.

import { parseFen, findMoveByUci, toSan, applyMove, cloneState, toFen } from './engine.js';
import { isSacrifice, verdictFor, mateIn } from './coach.js';
import { stockfishTopMoves } from './stockfish.js';

const MULTIPV = 4;
const MOVETIME = 300;

// fen: position BEFORE the move; uci: the move that was played.
// Resolves a review like reviewPosition(), or null when Stockfish gave no answer.
export async function stockfishReview(fen, uci, opts = {}) {
  const state = parseFen(fen);
  const move = findMoveByUci(state, uci);
  if (!move) return null;
  const limit = Math.max(2, Math.min(5, Number(opts.limit) || MULTIPV));
  const movetime = Math.max(50, Number(opts.movetime) || MOVETIME);
  const sf = await stockfishTopMoves(fen, { limit, movetime });
  if (!sf || !sf.length) return null;

  const best = sf[0];
  const played = sf.find((s) => s.uci === uci) || null;
  const worstTop = sf[sf.length - 1];
  const isBest = best.uci === uci;

  // When the played move is not in the top list, ask Stockfish for the
  // position after it: its score for the opponent, negated, is the mover's
  // score. A blunder then gets its real value instead of the gap to the
  // worst top move (which hid large losses).
  let playedScore = played ? played.score : null;
  if (playedScore == null) {
    const after = cloneState(state);
    applyMove(after, move);
    const reply = await stockfishTopMoves(toFen(after), { limit: 1, movetime });
    if (reply && reply.length) playedScore = -reply[0].score;
  }
  if (playedScore == null) {
    // Still no answer: fall back to the gap to the last move Stockfish showed.
    playedScore = Math.min(worstTop.score, best.score - 100);
  }
  const cpLoss = Math.max(0, best.score - playedScore);

  let verdict = verdictFor(isBest, cpLoss);
  if (verdict.id === 'best' && playedScore >= 150 && isSacrifice(state, move)) {
    verdict = { id: 'brilliant', label: 'Brilliant' };
  }

  const bestMove = findMoveByUci(state, best.uci);
  const bestSan = bestMove ? toSan(state, bestMove) : best.uci;
  const san = toSan(state, move);
  const bestMate = mateIn(best.score);

  let tip = null;
  if (bestMate > 0 && !isBest) tip = `You had mate in ${bestMate}: ${bestSan}.`;
  else if (!isBest && cpLoss >= 100) tip = `Better was ${bestSan}.`;

  return {
    uci,
    san,
    isBest,
    cpLoss,
    verdict,
    depth: 0,
    evalBefore: best.score,
    evalAfter: playedScore,
    best: { uci: best.uci, san: bestSan, score: best.score },
    tip,
    engine: 'stockfish'
  };
}

// Stockfish first; when it cannot load (no WASM, worker failed) use the
// app's own depth-3 coach so the review still works.
export async function getStockfishReview(fen, uci, opts = {}) {
  try {
    const rev = await stockfishReview(fen, uci, opts);
    if (rev) return rev;
  } catch {
    // fall through to the JavaScript engine
  }
  const { getReview } = await import('./bot-client.js');
  return getReview(fen, uci, 3);
}
