// The free trainer bot: negamax alpha-beta with quiescence, a material +
// piece-square evaluation, and six levels from 600 to 1600. Weaker levels are
// not a different ruleset — they add score noise and a blunder chance, and
// every level still takes a mate in 1.

import {
  PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, BLACK_BIT,
  legalMoves, applyMove, undoMove, inCheck
} from './engine.js';

const INF = 1e9;
export const MATE = 100000;
const VAL = [0, 100, 320, 330, 500, 900, 0];

// Piece-square tables, white's view, a8..h1 (Tomasz Michniewski's simplified
// evaluation). Black mirrors the rank: index ^ 56.
const PST = {
  [PAWN]: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0
  ],
  [KNIGHT]: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50
  ],
  [BISHOP]: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20
  ],
  [ROOK]: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0
  ],
  [QUEEN]: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20
  ],
  [KING]: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20
  ],
  // endgame king
  16: [
    -50, -40, -30, -20, -20, -30, -40, -50,
    -30, -20, -10, 0, 0, -10, -20, -30,
    -30, -10, 20, 30, 30, 20, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 20, 30, 30, 20, -10, -30,
    -30, -30, 0, 0, 0, 0, -30, -30,
    -50, -30, -30, -30, -30, -30, -30, -50
  ]
};
const KING_EG = 16;

export const LEVELS = [
  { id: 1, name: 'Rookie', elo: 600, depth: 1, noise: 130, blunder: 0.22, timeMs: 300, blurb: 'Hangs pieces and misses mates. A warm-up.' },
  { id: 2, name: 'Casual', elo: 800, depth: 2, noise: 75, blunder: 0.10, timeMs: 500, blurb: 'Sees one move ahead. Punish loose pieces.' },
  { id: 3, name: 'Club', elo: 1000, depth: 2, noise: 40, blunder: 0.04, timeMs: 800, blurb: 'Takes free material and looks for simple tactics.' },
  { id: 4, name: 'Sharp', elo: 1200, depth: 3, noise: 15, blunder: 0.01, timeMs: 1200, blurb: 'Your goal level. Solid tactics, few gifts.' },
  { id: 5, name: 'Solid', elo: 1400, depth: 4, noise: 0, blunder: 0, timeMs: 1500, blurb: 'Punishes every loose piece. Play the London carefully.' },
  { id: 6, name: 'Coach', elo: 1600, depth: 5, noise: 0, blunder: 0, timeMs: 2000, blurb: 'Strongest setting. Expect to lose, then review.' }
];

export function levelById(id) {
  return LEVELS.find((l) => l.id === Number(id)) || LEVELS[3];
}

// Score from white's point of view, in centipawns.
export function evaluate(state) {
  const { board } = state;
  let nonPawnMaterial = 0;
  let pawns = 0;
  let wB = 0;
  let bB = 0;
  const files = [new Array(8).fill(0), new Array(8).fill(0)];

  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p) continue;
    const t = p & 7;
    if (t === PAWN) pawns++;
    else if (t !== KING) nonPawnMaterial += VAL[t];
    if (t === BISHOP) {
      if (p & BLACK_BIT) bB++;
      else wB++;
    }
    if (t === PAWN) files[p & BLACK_BIT ? 1 : 0][i & 7]++;
  }
  const endgame = nonPawnMaterial < 2600;

  let score = 0;
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p) continue;
    const t = p & 7;
    const white = !(p & BLACK_BIT);
    let pst;
    if (t === KING) pst = (endgame ? PST[KING_EG] : PST[KING])[white ? i : i ^ 56];
    else pst = PST[t][white ? i : i ^ 56];
    const v = VAL[t] + pst;
    score += white ? v : -v;

    if (t === PAWN) {
      const f = i & 7;
      const own = white ? 0 : 1;
      if (files[own][f] > 1) score += white ? -12 : 12;
      const adj = (f > 0 ? files[own][f - 1] : 0) + (f < 7 ? files[own][f + 1] : 0);
      if (adj === 0) score += white ? -10 : 10;
    }
  }
  if (wB === 2) score += 30;
  if (bB === 2) score -= 30;
  if (pawns === 0) score += 0; // keep pawns used; no awkward unused-var
  return score;
}

const evalForSide = (state) => (state.turn === 'w' ? evaluate(state) : -evaluate(state));

function orderMoves(moves) {
  for (const m of moves) {
    let s = 0;
    if (m.captured) s += 10 * VAL[m.captured & 7] - VAL[m.piece & 7] + 10000;
    if (m.promo) s += 8000 + VAL[m.promo];
    m._o = s;
  }
  moves.sort((a, b) => b._o - a._o);
  return moves;
}

// Quiescence: search captures until the position is quiet. It must also see
// the end of the game at the horizon: with no legal moves it is mate or
// stalemate, and in check every legal evasion is searched (stand-pat does not
// exist in check). Without this a mate in 2 at depth 3 was invisible: the
// mating move landed on a depth-0 leaf that scored the static evaluation.
function quiesce(state, alpha, beta, ctx, ply) {
  if (ctx.nodes++ % 512 === 0 && Date.now() > ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }
  if (ply > 24) return evalForSide(state);
  const us = state.turn;
  const checked = inCheck(state, us);
  const moves = legalMoves(state);
  if (moves.length === 0) return checked ? -(MATE - ply) : 0;

  if (checked) {
    let best = -INF;
    for (const m of orderMoves(moves)) {
      const u = applyMove(state, m);
      const score = -quiesce(state, -beta, -alpha, ctx, ply + 1);
      undoMove(state, u);
      if (ctx.aborted) return 0;
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return best;
  }

  const stand = evalForSide(state);
  if (stand >= beta) return beta;
  if (stand > alpha) alpha = stand;

  const caps = orderMoves(moves.filter((m) => m.captured || m.promo));
  for (const m of caps) {
    const u = applyMove(state, m);
    const score = -quiesce(state, -beta, -alpha, ctx, ply + 1);
    undoMove(state, u);
    if (ctx.aborted) return 0;
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function negamax(state, depth, alpha, beta, ply, ctx) {
  if (ctx.nodes++ % 512 === 0 && Date.now() > ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }
  if (depth <= 0) return quiesce(state, alpha, beta, ctx, ply);

  const moves = legalMoves(state);
  if (moves.length === 0) return inCheck(state, state.turn) ? -(MATE - ply) : 0;

  orderMoves(moves);
  let best = -INF;
  for (const m of moves) {
    const u = applyMove(state, m);
    const score = -negamax(state, depth - 1, -beta, -alpha, ply + 1, ctx);
    undoMove(state, u);
    if (ctx.aborted) return 0;
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

function rootScores(state, depth, ctx, rng, noise) {
  const moves = orderMoves(legalMoves(state));
  const scored = [];
  let alpha = -INF;
  for (const m of moves) {
    const u = applyMove(state, m);
    let score;
    if (noise > 0) {
      score = -negamax(state, depth - 1, -INF, INF, 1, ctx);
      if (!ctx.aborted) score += Math.round((rng() * 2 - 1) * noise);
    } else {
      score = -negamax(state, depth - 1, -INF, -alpha, 1, ctx);
      if (score > alpha) alpha = score;
    }
    undoMove(state, u);
    if (ctx.aborted) break;
    scored.push({ move: m, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored;
}

function findMateInOne(state, moves) {
  for (const m of moves) {
    const u = applyMove(state, m);
    const reply = legalMoves(state);
    const mate = reply.length === 0 && inCheck(state, state.turn);
    undoMove(state, u);
    if (mate) return m;
  }
  return null;
}

// Pick a move for the bot. Synchronous: the UI calls it from a Web Worker.
export function chooseMove(state, { level = 4, timeMs, rng = Math.random } = {}) {
  const lvl = typeof level === 'object' ? level : levelById(level);
  const moves = legalMoves(state);
  if (!moves.length) return null;
  if (moves.length === 1) return moves[0];

  const mate = findMateInOne(state, moves);
  if (mate) return mate;

  if (lvl.blunder > 0 && rng() < lvl.blunder) {
    return moves[Math.floor(rng() * moves.length)];
  }

  const ctx = { deadline: Date.now() + (timeMs === undefined || timeMs === null ? lvl.timeMs : timeMs), nodes: 0, aborted: false };
  let best = moves[0];
  for (let d = 1; d <= lvl.depth; d++) {
    ctx.aborted = false;
    const noise = d === lvl.depth ? lvl.noise : 0;
    const scored = rootScores(state, d, ctx, rng, noise);
    if (!ctx.aborted && scored.length) best = scored[0].move;
    if (ctx.aborted || Date.now() > ctx.deadline) break;
    if (scored.length && scored[0].score > MATE - 1000) break;
  }
  return best;
}

// fixed-depth search without weakening: used by tests and content checks.
export function bestMoveAtDepth(state, depth) {
  const ctx = { deadline: Date.now() + 60000, nodes: 0, aborted: false };
  const scored = rootScores(state, depth, ctx, Math.random, 0);
  return scored.length ? scored[0] : null;
}

// Exact full-window score for every legal move (side to move's view, centipawns,
// sorted best first). Used by the coach (coach.js): slower than chooseMove because
// nothing is pruned at the root, so a bad move's real loss is not hidden.
export function analyseMoves(state, depth = 3) {
  const ctx = { deadline: Date.now() + 60000, nodes: 0, aborted: false };
  const moves = orderMoves(legalMoves(state));
  const scored = [];
  for (const m of moves) {
    const u = applyMove(state, m);
    const score = -negamax(state, depth - 1, -INF, INF, 1, ctx);
    undoMove(state, u);
    scored.push({ move: m, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored;
}

// Top moves for the sandbox: iterative deepening under a time cap. Every root
// move gets a full-window score at each depth (so the shown evals are exact),
// moves are ordered by the previous depth's scores, and the deepest finished
// iteration wins. A forced mate ends the search as soon as it is found, since
// the first iteration that sees a mate has found the shortest one.
export function analyseTopMoves(state, { maxDepth = 5, timeMs = 1500, limit = 3 } = {}) {
  const root = legalMoves(state);
  if (!root.length) return [];
  const ctx = { deadline: Date.now() + timeMs, nodes: 0, aborted: false };
  let scored = orderMoves(root).map((move) => ({ move, score: -INF }));
  for (let d = 1; d <= maxDepth; d++) {
    if (d > 1) scored.sort((a, b) => b.score - a.score);
    const next = [];
    for (const item of scored) {
      const u = applyMove(state, item.move);
      const score = -negamax(state, d - 1, -INF, INF, 1, ctx);
      undoMove(state, u);
      if (ctx.aborted) break;
      next.push({ move: item.move, score });
    }
    if (ctx.aborted) break;
    next.sort((a, b) => b.score - a.score);
    scored = next;
    if (scored[0].score >= MATE - 1000) break;
    if (Date.now() > ctx.deadline) break;
  }
  return scored.slice(0, limit);
}
