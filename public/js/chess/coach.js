// The coach: compare the move played with the best move in the same position
// (fixed-depth full-window search, no level weakening) and give it a verdict
// like chess.com: Best move / Excellent / Good / Inaccuracy / Mistake / Blunder,
// plus a tip ("Better was Nf3.") when a better move existed.
// Pure: runs in the bot Web Worker and under node:test.

import { toSan, uciOf, applyMove, legalMoves, cloneState, pieceType, pieceColor } from './engine.js';
import { analyseMoves, MATE } from './bot.js';

const MATE_LINE = 1000; // scores within this of MATE are a forced mate
const PIECE_VALUE = [0, 1, 3, 3, 5, 9, 0];

function materialBalance(state, color) {
  let mine = 0;
  let theirs = 0;
  for (let i = 0; i < 64; i++) {
    const p = state.board[i];
    if (!p) continue;
    const t = pieceType(p);
    if (t === 6) continue;
    if (pieceColor(p) === color) mine += PIECE_VALUE[t];
    else theirs += PIECE_VALUE[t];
  }
  return mine - theirs;
}

// True when the move gives up material at once: after the move the opponent can
// capture on the destination square (or en passant), and the mover ends up at
// least two pawns down on the spot. Used to mark a winning sacrifice as Brilliant.
export function isSacrifice(state, move) {
  const me = pieceColor(move.piece);
  const after = cloneState(state);
  applyMove(after, move);
  const before = materialBalance(state, me);
  const afterMove = materialBalance(after, me);
  let maxGain = 0;
  for (const reply of legalMoves(after)) {
    const victim = after.board[reply.to];
    let gain = 0;
    if (victim && pieceColor(victim) === me) gain = PIECE_VALUE[pieceType(victim)];
    else if (reply.ep) gain = 1;
    if (gain > maxGain) maxGain = gain;
  }
  return afterMove - maxGain <= before - 2;
}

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
  const sacrifice = isSacrifice(state, move);
  let searchDepth = depth;
  let scored = analyseMoves(state, searchDepth);
  if (!scored.length) return null;
  let best = scored[0];
  let played = scored.find((s) => sameMove(s.move, move));
  if (!played) return null;

  // A real sacrifice can look bad at shallow depth because the mate or win comes
  // later (16.Qb8+!! in the Opera Game). Look one ply deeper before judging it.
  if (sacrifice && played.score < 150) {
    const deeper = analyseMoves(state, depth + 1);
    const p2 = deeper.find((s) => sameMove(s.move, move));
    if (p2 && p2.score >= 150) {
      searchDepth = depth + 1;
      scored = deeper;
      best = deeper[0];
      played = p2;
    }
  }

  const isBest = sameMove(best.move, move);
  const cpLoss = Math.max(0, best.score - played.score);
  let verdict = verdictFor(isBest, cpLoss);
  // Chess.com-style Brilliant: the best move, a real sacrifice, and still winning.
  if (verdict.id === 'best' && played.score >= 150 && sacrifice) {
    verdict = { id: 'brilliant', label: 'Brilliant' };
  }
  const bestSan = toSan(state, best.move);
  const san = toSan(state, move);
  const bestMate = mateIn(best.score);

  let tip = null;
  if (bestMate > 0 && !isBest) tip = `You had mate in ${bestMate}: ${bestSan}.`;
  else if (!isBest && cpLoss >= 100) tip = `Better was ${bestSan}.`;

  return {
    uci: uciOf(move),
    san,
    isBest,
    cpLoss,
    verdict,
    depth: searchDepth,
    evalBefore: best.score, // the player's best line, centipawns
    evalAfter: played.score, // the player's position after the move, centipawns
    best: { uci: uciOf(best.move), san: bestSan, score: best.score },
    tip
  };
}

// Forced-mate distance in a score (bot.js and stockfish.js both encode a mate
// as MATE - plies): positive = the side to move mates in that many moves,
// negative = the side to move is mated. 0 means no forced mate.
export function mateIn(cp) {
  if (cp >= MATE - MATE_LINE) return Math.max(1, Math.ceil((MATE - cp) / 2));
  if (cp <= -(MATE - MATE_LINE)) return -Math.max(1, Math.ceil((MATE + cp) / 2));
  return 0;
}

// Centipawns -> short text from the side to move's point of view, chess.com
// style: "M1", "M2", "-M2" for a forced mate, otherwise a pawn value.
export function evalText(cp) {
  const m = mateIn(cp);
  if (m > 0) return `M${m}`;
  if (m < 0) return `-M${-m}`;
  const v = Math.round(cp / 10) / 10;
  return (v > 0 ? '+' : '') + v.toFixed(1);
}
