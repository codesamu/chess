// The coach: compare the move played with the best move in the same position
// (fixed-depth full-window search, no level weakening) and give it a verdict
// like chess.com: Best move / Excellent / Good / Inaccuracy / Mistake / Blunder,
// plus a tip ("Better was Nf3.") when a better move existed.
// Pure: runs in the bot Web Worker and under node:test.

import { toSan, uciOf } from './engine.js';
import { analyseMoves, MATE } from './bot.js';

const MATE_LINE = 1000; // scores within this of MATE are a forced mate

// cpLoss is centipawns lost against the best move in the position (>= 0).
export function verdictFor(isBest, cpLoss) {
  if (isBest) return { id: 'best', label: 'Best move' };
  if (cpLoss < 20) return { id: 'excellent', label: 'Excellent' };
  if (cpLoss < 50) return { id: 'good', label: 'Good' };
  if (cpLoss < 100) return { id: 'inaccuracy', label: 'Inaccuracy' };
  if (cpLoss < 250) return { id: 'mistake', label: 'Mistake' };
  return { id: 'blunder', label: 'Blunder' };
}

const sameMove = (a, b) => a.from === b.from && a.to === b.to && (a.promo || 0) === (b.promo || 0);

// state: position BEFORE the move, side to move = the player who moved.
// move: the move that was played (from legalMoves(state)).
export function reviewPosition(state, move, { depth = 3 } = {}) {
  const scored = analyseMoves(state, depth);
  if (!scored.length) return null;
  const best = scored[0];
  const played = scored.find((s) => sameMove(s.move, move));
  if (!played) return null;

  const isBest = sameMove(best.move, move);
  const cpLoss = Math.max(0, best.score - played.score);
  const verdict = verdictFor(isBest, cpLoss);
  const bestSan = toSan(state, best.move);
  const san = toSan(state, move);
  const bestIsMate = best.score >= MATE - MATE_LINE;

  let tip = null;
  if (bestIsMate && !isBest) tip = `You had a forced mate: ${bestSan}.`;
  else if (!isBest && cpLoss >= 100) tip = `Better was ${bestSan}.`;

  return {
    uci: uciOf(move),
    san,
    isBest,
    cpLoss,
    verdict,
    depth,
    evalBefore: best.score, // the player's best line, centipawns
    evalAfter: played.score, // the player's position after the move, centipawns
    best: { uci: uciOf(best.move), san: bestSan, score: best.score },
    tip
  };
}

// Centipawns -> short text from the player's point of view.
export function evalText(cp) {
  if (cp >= MATE - MATE_LINE) return 'forced mate';
  if (cp <= -(MATE - MATE_LINE)) return 'mate against you';
  const v = Math.round(cp / 10) / 10;
  return (v > 0 ? '+' : '') + v.toFixed(1);
}
