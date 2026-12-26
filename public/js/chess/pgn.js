// Read a game pasted as PGN, as SAN move text ("1. e4 c5 2. Nf3") or as bare
// SAN ("e4 c5 Nf3") or UCI ("e2e4 c7c5"). Returns the moves with SAN and the
// position before each one, ready for the game review. Pure: runs under node:test.

import { startingPosition, legalMoves, findMoveBySan, findMoveByUci, applyMove, toSan, uciOf, toFen } from './engine.js';

const RESULTS = new Set(['1-0', '0-1', '1/2-1/2', '½-½', '*']);

function cleanSan(raw) {
  let s = String(raw);
  if (/^e\.?p\.?$/i.test(s)) return '';
  s = s.replace(/[!?]+$/g, '').replace(/e\.p\.?$/i, '');
  s = s.replace(/0/g, 'O');
  s = s.replace(/^([a-h]x?[a-h][18])([qrbnQRBN])$/, (_, a, p) => `${a}=${p.toUpperCase()}`);
  return s;
}

export function parseMoves(input) {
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
    const tok = rawTok.replace(/^\d+\.+/, '').replace(/^\.+/, '');
    if (!tok) continue;
    if (RESULTS.has(tok)) break;
    if (/^[!?]+$/.test(tok)) continue;

    const ply = moves.length;
    const san = cleanSan(tok);
    let m = san ? findMoveBySan(state, san) : null;
    if (!m && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(tok)) m = findMoveByUci(state, tok);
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
