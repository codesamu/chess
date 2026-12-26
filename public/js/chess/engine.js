// Chess rules in one place. Pure functions over a plain state object, so the
// same file runs in the browser, in the bot Web Worker and under node:test.
//
// Board index: 0 = a8, 7 = h8, 56 = a1, 63 = h1. Rank r = idx >> 3 (0 = rank 8),
// file f = idx & 7 (0 = a).
//
// Piece ints: type 1..6 (P N B R Q K) with bit 8 set for black.
//   1 = white pawn, 9 = black pawn, 6 = white king, 14 = black king.
// A zero is an empty square.

export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;
export const BLACK_BIT = 8;

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const PIECE_CHARS = ' PNBRQK';
const FEN_CHARS = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };

const N_OFF = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const B_DIR = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const R_DIR = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const K_DIR = [...B_DIR, ...R_DIR];

export const pieceType = (p) => p & 7;
export const pieceColor = (p) => (p & BLACK_BIT ? 'b' : 'w');
export const makePiece = (color, type) => type | (color === 'b' ? BLACK_BIT : 0);
export const other = (c) => (c === 'w' ? 'b' : 'w');

export function squareName(i) {
  return 'abcdefgh'[i & 7] + String(8 - (i >> 3));
}

export function parseSquare(name) {
  const f = name.charCodeAt(0) - 97;
  const r = 8 - Number(name[1]);
  return r * 8 + f;
}

function pieceFromChar(ch) {
  const lower = ch.toLowerCase();
  const type = FEN_CHARS[lower];
  if (!type) throw new Error(`Bad FEN piece: ${ch}`);
  return ch === lower ? type | BLACK_BIT : type;
}

function charFromPiece(p) {
  const ch = PIECE_CHARS[p & 7];
  return p & BLACK_BIT ? ch.toLowerCase() : ch;
}

export function parseFen(fen) {
  const parts = String(fen).trim().split(/\s+/);
  const rows = parts[0].split('/');
  if (rows.length !== 8) throw new Error('Bad FEN: need 8 ranks');
  const board = new Array(64).fill(0);
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') f += Number(ch);
      else {
        if (f > 7) throw new Error('Bad FEN: rank too long');
        board[r * 8 + f] = pieceFromChar(ch);
        f++;
      }
    }
    if (f !== 8) throw new Error('Bad FEN: rank length');
  }
  const turn = parts[1] === 'b' ? 'b' : 'w';
  const rights = parts[2] || '-';
  const castling = {
    wK: rights.includes('K'),
    wQ: rights.includes('Q'),
    bK: rights.includes('k'),
    bQ: rights.includes('q')
  };
  const ep = parts[3] && parts[3] !== '-' ? parseSquare(parts[3]) : -1;
  return {
    board,
    turn,
    castling,
    ep,
    halfmove: Number(parts[4] || 0),
    fullmove: Number(parts[5] || 1)
  };
}

export function toFen(state) {
  const rows = [];
  for (let r = 0; r < 8; r++) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = state.board[r * 8 + f];
      if (!p) empty++;
      else {
        if (empty) {
          row += String(empty);
          empty = 0;
        }
        row += charFromPiece(p);
      }
    }
    if (empty) row += String(empty);
    rows.push(row);
  }
  const c = state.castling;
  const rights = (c.wK ? 'K' : '') + (c.wQ ? 'Q' : '') + (c.bK ? 'k' : '') + (c.bQ ? 'q' : '') || '-';
  return `${rows.join('/')} ${state.turn} ${rights} ${state.ep >= 0 ? squareName(state.ep) : '-'} ${state.halfmove} ${state.fullmove}`;
}

export function startingPosition() {
  return parseFen(START_FEN);
}

export function cloneState(state) {
  return {
    board: state.board.slice(),
    turn: state.turn,
    castling: { ...state.castling },
    ep: state.ep,
    halfmove: state.halfmove,
    fullmove: state.fullmove
  };
}

function mkMove(from, to, piece, captured, promo, ep, castle, dbl) {
  return { from, to, piece, captured, promo, ep, castle, dbl };
}

export function findKing(board, color) {
  const k = color === 'b' ? KING | BLACK_BIT : KING;
  for (let i = 0; i < 64; i++) if (board[i] === k) return i;
  return -1;
}

export function isAttacked(state, sq, by) {
  const { board } = state;
  const bit = by === 'b' ? BLACK_BIT : 0;
  const r = sq >> 3;
  const f = sq & 7;

  // Pawns: a white pawn attacks upward (dr = -1), so it stands at r + 1.
  const pr = by === 'w' ? r + 1 : r - 1;
  if (pr >= 0 && pr < 8) {
    const pawn = PAWN | bit;
    if (f > 0 && board[pr * 8 + f - 1] === pawn) return true;
    if (f < 7 && board[pr * 8 + f + 1] === pawn) return true;
  }

  const kn = KNIGHT | bit;
  for (const [dr, df] of N_OFF) {
    const nr = r + dr;
    const nf = f + df;
    if (nr < 0 || nr > 7 || nf < 0 || nf > 7) continue;
    if (board[nr * 8 + nf] === kn) return true;
  }

  const kg = KING | bit;
  for (const [dr, df] of K_DIR) {
    const nr = r + dr;
    const nf = f + df;
    if (nr < 0 || nr > 7 || nf < 0 || nf > 7) continue;
    if (board[nr * 8 + nf] === kg) return true;
  }

  const q = QUEEN | bit;
  const rk = ROOK | bit;
  for (const [dr, df] of R_DIR) {
    let nr = r + dr;
    let nf = f + df;
    while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      const pc = board[nr * 8 + nf];
      if (pc) {
        if (pc === rk || pc === q) return true;
        break;
      }
      nr += dr;
      nf += df;
    }
  }

  const bs = BISHOP | bit;
  for (const [dr, df] of B_DIR) {
    let nr = r + dr;
    let nf = f + df;
    while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      const pc = board[nr * 8 + nf];
      if (pc) {
        if (pc === bs || pc === q) return true;
        break;
      }
      nr += dr;
      nf += df;
    }
  }
  return false;
}

export function inCheck(state, color) {
  const k = findKing(state.board, color);
  if (k < 0) return false;
  return isAttacked(state, k, other(color));
}

// Pseudo-legal moves for state.turn. Castling is generated only when every
// rule (rights, empty squares, not attacked through check) holds.
export function generateMoves(state, { capturesOnly = false } = {}) {
  const { board, turn, ep, castling } = state;
  const moves = [];
  const usBit = turn === 'b' ? BLACK_BIT : 0;
  const dir = turn === 'w' ? -1 : 1;
  const startRank = turn === 'w' ? 6 : 1;
  const promoRank = turn === 'w' ? 0 : 7;

  for (let from = 0; from < 64; from++) {
    const p = board[from];
    if (!p || (p & BLACK_BIT) !== usBit) continue;
    const t = p & 7;
    const r = from >> 3;
    const f = from & 7;

    if (t === PAWN) {
      const one = from + dir * 8;
      if (one >= 0 && one < 64 && !board[one]) {
        const r1 = one >> 3;
        if (r1 === promoRank) {
          if (capturesOnly) moves.push(mkMove(from, one, p, 0, QUEEN, false, null, false));
          else for (const pr of [QUEEN, ROOK, BISHOP, KNIGHT]) moves.push(mkMove(from, one, p, 0, pr, false, null, false));
        } else if (!capturesOnly) {
          moves.push(mkMove(from, one, p, 0, 0, false, null, false));
          if (r === startRank) {
            const two = from + dir * 16;
            if (!board[two]) moves.push(mkMove(from, two, p, 0, 0, false, null, true));
          }
        }
      }
      for (const df of [-1, 1]) {
        const nf = f + df;
        const nr = r + dir;
        if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
        const to = nr * 8 + nf;
        const cap = board[to];
        if (cap && (cap & BLACK_BIT) !== usBit) {
          if (nr === promoRank) {
            const promos = capturesOnly ? [QUEEN] : [QUEEN, ROOK, BISHOP, KNIGHT];
            for (const pr of promos) moves.push(mkMove(from, to, p, cap, pr, false, null, false));
          } else {
            moves.push(mkMove(from, to, p, cap, 0, false, null, false));
          }
        } else if (!cap && to === ep) {
          moves.push(mkMove(from, to, p, p ^ BLACK_BIT, 0, true, null, false));
        }
      }
    } else if (t === KNIGHT || t === KING) {
      const offs = t === KNIGHT ? N_OFF : K_DIR;
      for (const [dr, df] of offs) {
        const nr = r + dr;
        const nf = f + df;
        if (nr < 0 || nr > 7 || nf < 0 || nf > 7) continue;
        const to = nr * 8 + nf;
        const cap = board[to];
        if (cap && (cap & BLACK_BIT) === usBit) continue;
        if (capturesOnly && !cap) continue;
        moves.push(mkMove(from, to, p, cap, 0, false, null, false));
      }
      if (t === KING && !capturesOnly) {
        const them = other(turn);
        if (turn === 'w') {
          if (castling.wK && board[60] === KING && board[63] === ROOK && !board[61] && !board[62]
            && !isAttacked(state, 60, them) && !isAttacked(state, 61, them) && !isAttacked(state, 62, them)) {
            moves.push(mkMove(60, 62, board[60], 0, 0, false, 'K', false));
          }
          if (castling.wQ && board[60] === KING && board[56] === ROOK && !board[57] && !board[58] && !board[59]
            && !isAttacked(state, 60, them) && !isAttacked(state, 59, them) && !isAttacked(state, 58, them)) {
            moves.push(mkMove(60, 58, board[60], 0, 0, false, 'Q', false));
          }
        } else {
          if (castling.bK && board[4] === (KING | BLACK_BIT) && board[7] === (ROOK | BLACK_BIT) && !board[5] && !board[6]
            && !isAttacked(state, 4, them) && !isAttacked(state, 5, them) && !isAttacked(state, 6, them)) {
            moves.push(mkMove(4, 6, board[4], 0, 0, false, 'K', false));
          }
          if (castling.bQ && board[4] === (KING | BLACK_BIT) && board[0] === (ROOK | BLACK_BIT) && !board[1] && !board[2] && !board[3]
            && !isAttacked(state, 4, them) && !isAttacked(state, 3, them) && !isAttacked(state, 2, them)) {
            moves.push(mkMove(4, 2, board[4], 0, 0, false, 'Q', false));
          }
        }
      }
    } else {
      const dirs = t === ROOK ? R_DIR : t === BISHOP ? B_DIR : K_DIR;
      for (const [dr, df] of dirs) {
        let nr = r + dr;
        let nf = f + df;
        while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
          const to = nr * 8 + nf;
          const cap = board[to];
          if (cap) {
            if ((cap & BLACK_BIT) !== usBit) moves.push(mkMove(from, to, p, cap, 0, false, null, false));
            break;
          }
          if (!capturesOnly) moves.push(mkMove(from, to, p, 0, 0, false, null, false));
          nr += dr;
          nf += df;
        }
      }
    }
  }
  return moves;
}

export function applyMove(state, move) {
  const { board } = state;
  const us = state.turn;
  const epCapSq = move.ep ? move.to + (us === 'w' ? 8 : -8) : -1;
  const undo = {
    move,
    capturedSq: move.captured ? (move.ep ? epCapSq : move.to) : -1,
    capturedPiece: move.captured || 0,
    castling: { ...state.castling },
    ep: state.ep,
    halfmove: state.halfmove,
    fullmove: state.fullmove,
    turn: us
  };

  if (move.captured) board[move.ep ? epCapSq : move.to] = 0;
  board[move.from] = 0;
  board[move.to] = move.promo ? makePiece(us, move.promo) : move.piece;

  if (move.castle === 'K') {
    if (us === 'w') { board[63] = 0; board[61] = ROOK; } else { board[7] = 0; board[5] = ROOK | BLACK_BIT; }
  } else if (move.castle === 'Q') {
    if (us === 'w') { board[56] = 0; board[59] = ROOK; } else { board[0] = 0; board[3] = ROOK | BLACK_BIT; }
  }

  const c = state.castling;
  const t = move.piece & 7;
  if (t === KING) {
    if (us === 'w') { c.wK = false; c.wQ = false; } else { c.bK = false; c.bQ = false; }
  }
  if (move.from === 63 || move.to === 63) c.wK = false;
  if (move.from === 56 || move.to === 56) c.wQ = false;
  if (move.from === 7 || move.to === 7) c.bK = false;
  if (move.from === 0 || move.to === 0) c.bQ = false;

  state.ep = move.dbl ? (move.from + move.to) / 2 : -1;
  state.halfmove = t === PAWN || move.captured ? 0 : state.halfmove + 1;
  if (us === 'b') state.fullmove++;
  state.turn = us === 'w' ? 'b' : 'w';
  return undo;
}

export function undoMove(state, undo) {
  const { board } = state;
  const m = undo.move;
  const us = undo.turn;
  board[m.from] = m.piece;
  board[m.to] = 0;
  if (m.castle === 'K') {
    if (us === 'w') { board[63] = ROOK; board[61] = 0; } else { board[7] = ROOK | BLACK_BIT; board[5] = 0; }
  } else if (m.castle === 'Q') {
    if (us === 'w') { board[56] = ROOK; board[59] = 0; } else { board[0] = ROOK | BLACK_BIT; board[3] = 0; }
  }
  if (undo.capturedPiece) board[undo.capturedSq] = undo.capturedPiece;
  state.castling = undo.castling;
  state.ep = undo.ep;
  state.halfmove = undo.halfmove;
  state.fullmove = undo.fullmove;
  state.turn = undo.turn;
}

export function legalMoves(state) {
  const out = [];
  const us = state.turn;
  for (const m of generateMoves(state)) {
    const u = applyMove(state, m);
    if (!inCheck(state, us)) out.push(m);
    undoMove(state, u);
  }
  return out;
}

export function legalMovesFrom(state, from) {
  return legalMoves(state).filter((m) => m.from === from);
}

export function uciOf(move) {
  return squareName(move.from) + squareName(move.to) + (move.promo ? PIECE_CHARS[move.promo].toLowerCase() : '');
}

export function findMoveByUci(state, uci) {
  const from = parseSquare(uci.slice(0, 2));
  const to = parseSquare(uci.slice(2, 4));
  const promo = uci.length > 4 ? FEN_CHARS[uci[4].toLowerCase()] : 0;
  const wantPromo = uci.length > 4 ? promo : 0;
  return legalMoves(state).find((m) => m.from === from && m.to === to && (m.promo || 0) === (wantPromo || (m.promo ? m.promo : 0))) || null;
}

export function moveFrom(state, from, to, promo = 0) {
  return legalMoves(state).find((m) => m.from === from && m.to === to && (!m.promo || m.promo === promo)) || null;
}

function withSuffix(state, move, san) {
  const u = applyMove(state, move);
  const opp = state.turn;
  let suffix = '';
  if (inCheck(state, opp)) suffix = legalMoves(state).length === 0 ? '#' : '+';
  undoMove(state, u);
  return san + suffix;
}

export function toSan(state, move) {
  const t = move.piece & 7;
  if (move.castle === 'K') return withSuffix(state, move, 'O-O');
  if (move.castle === 'Q') return withSuffix(state, move, 'O-O-O');
  let san = '';
  if (t === PAWN) {
    if (move.captured) san += 'abcdefgh'[move.from & 7] + 'x';
    san += squareName(move.to);
    if (move.promo) san += '=' + PIECE_CHARS[move.promo];
    return withSuffix(state, move, san);
  }
  san += PIECE_CHARS[t];
  const others = legalMoves(state).filter(
    (m) => m.from !== move.from && (m.piece & 7) === t && m.to === move.to
  );
  if (others.length) {
    const sameFile = others.some((m) => (m.from & 7) === (move.from & 7));
    const sameRank = others.some((m) => (m.from >> 3) === (move.from >> 3));
    if (!sameFile) san += 'abcdefgh'[move.from & 7];
    else if (!sameRank) san += String(8 - (move.from >> 3));
    else san += squareName(move.from);
  }
  if (move.captured) san += 'x';
  san += squareName(move.to);
  return withSuffix(state, move, san);
}

const stripSan = (s) => String(s).replace(/[+#!?]+$/g, '').replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O');

export function findMoveBySan(state, san) {
  const want = stripSan(san);
  for (const m of legalMoves(state)) {
    if (stripSan(toSan(state, m)) === want) return m;
  }
  return null;
}

export function sanLine(fen, ucis) {
  const state = typeof fen === 'string' ? parseFen(fen) : cloneState(fen);
  const out = [];
  for (const u of ucis) {
    const m = findMoveByUci(state, u);
    if (!m) return { ok: false, at: u, san: out };
    out.push(toSan(state, m));
    applyMove(state, m);
  }
  return { ok: true, san: out, state };
}

function insufficientMaterial(board) {
  let minors = 0;
  for (const p of board) {
    if (!p) continue;
    const t = p & 7;
    if (t === PAWN || t === ROOK || t === QUEEN) return false;
    if (t === KNIGHT || t === BISHOP) minors++;
  }
  return minors <= 1;
}

export function gameStatus(state) {
  const moves = legalMoves(state);
  const check = inCheck(state, state.turn);
  if (moves.length === 0) {
    if (check) return { over: true, result: other(state.turn), reason: 'checkmate', check: true };
    return { over: true, result: 'draw', reason: 'stalemate', check: false };
  }
  if (state.halfmove >= 100) return { over: true, result: 'draw', reason: 'fifty-move rule', check };
  if (insufficientMaterial(state.board)) return { over: true, result: 'draw', reason: 'insufficient material', check };
  return { over: false, result: null, reason: null, check };
}

export function materialCount(state) {
  const out = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const p of state.board) {
    if (!p) continue;
    const t = p & 7;
    if (t === KING) continue;
    out[pieceColor(p)]['pnbrq'[t - 1]]++;
  }
  return out;
}

const START_COUNTS = { 1: 8, 2: 2, 3: 2, 4: 2, 5: 1 };
const PIECE_VALUE = { 1: 1, 2: 3, 3: 3, 4: 5, 5: 9 };

// Chess.com style material: for each side the opponent pieces it captured
// (sorted by value) and the points its remaining pieces lead by.
export function materialInfo(state) {
  const onBoard = { w: [0, 0, 0, 0, 0, 0], b: [0, 0, 0, 0, 0, 0] };
  for (const p of state.board) {
    if (p) onBoard[pieceColor(p)][(p & 7) - 1]++;
  }
  const value = { w: 0, b: 0 };
  for (const c of ['w', 'b']) {
    for (let t = 1; t <= 5; t++) value[c] += onBoard[c][t - 1] * PIECE_VALUE[t];
  }
  const captured = { w: [], b: [] };
  for (const c of ['w', 'b']) {
    const them = other(c);
    for (let t = 1; t <= 5; t++) {
      const missing = Math.max(0, START_COUNTS[t] - onBoard[them][t - 1]);
      for (let i = 0; i < missing; i++) captured[c].push(t);
    }
  }
  const diff = value.w - value.b;
  return {
    captured,
    value,
    diff,
    advantage: { w: Math.max(0, diff), b: Math.max(0, -diff) }
  };
}

export function perft(state, depth) {
  if (depth === 0) return 1;
  let nodes = 0;
  for (const m of generateMoves(state)) {
    const u = applyMove(state, m);
    if (!inCheck(state, u.turn)) nodes += perft(state, depth - 1);
    undoMove(state, u);
  }
  return nodes;
}
