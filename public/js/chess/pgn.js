// Read a game pasted as PGN, as SAN move text ("1. e4 c5 2. Nf3") or as bare
// SAN ("e4 c5 Nf3") or UCI ("e2e4 c7c5"). Returns the moves with SAN and the
// position before each one, ready for the game review. Pure: runs under node:test.

import { startingPosition, legalMoves, findMoveBySan, findMoveByUci, applyMove, cloneState, toSan, uciOf, toFen } from './engine.js';

const RESULTS = new Set(['1-0', '0-1', '1/2-1/2', '½-½', '*']);

// Repair the small text damage OCR often adds to a move list before parseMoves
// reads it: curly dashes, stray bars, semicolons (which PGN would read as a
// comment) and "l." / "I." for a move number.
export function tidyOcrText(raw) {
  let text = String(raw || '').replace(/\r/g, '');
  text = text.replace(/[\u2013\u2014\u2212]/g, '-').replace(/[\u00d7\u2715\u2716]/g, 'x');
  text = text.replace(/[|_~]/g, ' ');
  text = text.replace(/;/g, ' ');
  text = text.replace(/(^|\s)[lI]\.(?=\s|$)/g, (m, pre) => `${pre}1.`);
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

// Build numbered SAN move text from a list of { san, color } moves, for the
// review box (Notate). A normal game from White gives "1. e4 e5 2. Nf3".
export function formatMoves(moves) {
  const out = [];
  let num = 1;
  let afterWhite = false;
  for (const m of moves || []) {
    if (m.color === 'w') {
      out.push(`${num}.`, m.san);
      num++;
      afterWhite = true;
    } else if (!afterWhite) {
      out.push(`${num}...`, m.san);
      num++;
      afterWhite = false;
    } else {
      out.push(m.san);
      afterWhite = false;
    }
  }
  return out.join(' ');
}

function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  let prev = new Array(n + 1);
  let cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    const swap = prev;
    prev = cur;
    cur = swap;
  }
  return prev[n];
}

// One legal move whose SAN is one typo away from what OCR read (two when the
// token is long). Two equally close moves mean we do not guess.
function closestLegalMove(state, san) {
  const maxD = san.length >= 5 ? 2 : 1;
  let best = null;
  let bestD = maxD + 1;
  let tie = false;
  for (const mv of legalMoves(state)) {
    const s = toSan(state, mv);
    if (Math.abs(s.length - san.length) > maxD) continue;
    const d = editDistance(san, s);
    if (d < bestD) {
      best = mv;
      bestD = d;
      tie = false;
    } else if (d === bestD) {
      tie = true;
    }
  }
  return best && !tie && bestD <= maxD ? best : null;
}

// OCR often loses the space between two moves ("e4e5"). Try to cut a token
// into legal moves, shortest first, without guessing over a typo.
function splitGlued(state, tok, depth = 0) {
  if (depth > 8 || tok.length < 2) return null;
  for (let k = 1; k < tok.length; k++) {
    const head = tok.slice(0, k);
    const mv = findMoveBySan(state, cleanSan(head));
    if (!mv) continue;
    const after = cloneState(state);
    applyMove(after, mv);
    const rest = tok.slice(k);
    const tail = closestLegalMove(after, cleanSan(rest));
    if (tail) return [mv, tail];
    const nested = splitGlued(after, rest, depth + 1);
    if (nested) return [mv, ...nested];
  }
  return null;
}

function cleanSan(raw) {
  let s = String(raw);
  if (/^e\.?p\.?$/i.test(s)) return '';
  s = s.replace(/[!?]+$/g, '').replace(/e\.p\.?$/i, '');
  s = s.replace(/0/g, 'O');
  s = s.replace(/^([a-h]x?[a-h][18])([qrbnQRBN])$/, (_, a, p) => `${a}=${p.toUpperCase()}`);
  return s;
}

export function parseMoves(input, opts = {}) {
  const fuzzy = Boolean(opts && opts.fuzzy);
  let text = String(input || '').replace(/\r/g, '');
  // Drop PGN tag lines and escape lines.
  text = text.split('\n').filter((l) => !/^\s*\[.*\]\s*$/.test(l) && !/^\s*%/.test(l)).join('\n');
  text = text.replace(/\{[^}]*\}/g, ' ');
  text = text.replace(/;[^\n]*/g, ' ');
  let prev;
  do {
    prev = text;
    text = text.replace(/\([^()]*\)/g, ' '); // nested variations, innermost first
  } while (text !== prev);
  text = text.replace(/\$\d+/g, ' ');

  const tokens = text.split(/\s+/).map((t) => t.trim()).filter(Boolean);
  const state = startingPosition();
  const moves = [];
  for (const rawTok of tokens) {
    const tok = (fuzzy
      ? rawTok.replace(/^\d+[.,:;]+/, '').replace(/^\.+/, '')
      : rawTok.replace(/^\d+\.+/, '').replace(/^\.+/, '')).trim();
    if (!tok) continue;
    if (RESULTS.has(tok)) break;
    if (/^[!?]+$/.test(tok)) continue;
    // In OCR text, skip labels such as "Moves", "White" or "Analysis", but keep
    // moves whose digit OCR may have read as a letter ("exdS").
    if (fuzzy) {
      const castling = /^[oO0][-]?[oO0]([-][oO0])?[+#]?$/.test(tok);
      const moveLike = /\d/.test(tok) || castling || /^(?:[KQRBN])?[a-h]?x?[a-h][a-zA-Z0-9]/.test(tok);
      if (!moveLike) continue;
    }

    const ply = moves.length;
    const san = cleanSan(tok);
    let m = san ? findMoveBySan(state, san) : null;
    if (!m && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(tok)) m = findMoveByUci(state, tok);
    if (!m && fuzzy) {
      const glued = splitGlued(state, tok);
      if (glued) {
        for (const g of glued) {
          moves.push({ uci: uciOf(g), san: toSan(state, g), color: state.turn, num: state.fullmove, fenBefore: toFen(state) });
          applyMove(state, g);
        }
        continue;
      }
    }
    if (!m && fuzzy && san) m = closestLegalMove(state, san);
    if (!m) {
      const why = legalMoves(state).length ? 'it is not a legal move in the position' : 'the game is already over';
      return { moves, error: `Could not read move ${ply + 1} ("${tok}"): ${why}.` };
    }
    moves.push({ uci: uciOf(m), san: toSan(state, m), color: state.turn, num: state.fullmove, fenBefore: toFen(state) });
    applyMove(state, m);
  }
  if (!moves.length) {
    return { moves, error: 'No moves found. Paste a chess.com game link, a PGN, or moves like "1. e4 c5 2. Nf3".' };
  }
  return { moves, error: null };
}
