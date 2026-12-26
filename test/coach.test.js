import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFen, findMoveByUci, applyMove, cloneState } from '../public/js/chess/engine.js';
import { verdictFor, reviewPosition, evalText, isSacrifice } from '../public/js/chess/coach.js';

// Back-rank mate: White Kg1, Ra1. Black Kg8, pawns f7 g7 h7. Ra8# is mate in 1.
const MATE_FEN = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
// White Ke1, Rh1; Black Ke8, Bd5. The bishop on d5 attacks h1; the rook hangs.
const ROOK_FEN = '4k3/8/8/3b4/8/8/8/4K2R w - - 0 1';

test('verdict thresholds follow the chess.com bands', () => {
  assert.equal(verdictFor(true, 0).id, 'best');
  assert.equal(verdictFor(false, 5).id, 'excellent');
  assert.equal(verdictFor(false, 30).id, 'good');
  assert.equal(verdictFor(false, 80).id, 'inaccuracy');
  assert.equal(verdictFor(false, 150).id, 'mistake');
  assert.equal(verdictFor(false, 400).id, 'blunder');
});

test('evalText shows pawns or mate', () => {
  assert.equal(evalText(30), '+0.3');
  assert.equal(evalText(-140), '-1.4');
  assert.equal(evalText(0), '0.0');
  assert.equal(evalText(99999), 'M1');
  assert.equal(evalText(99997), 'M2');
  assert.equal(evalText(99995), 'M3');
  assert.equal(evalText(-99999), '-M1');
  assert.equal(evalText(-99997), '-M2');
});

test('the mate in 1 is the best move', () => {
  const state = parseFen(MATE_FEN);
  const move = findMoveByUci(state, 'a1a8');
  const rev = reviewPosition(state, move, { depth: 2 });
  assert.ok(rev);
  assert.equal(rev.san, 'Ra8#');
  assert.equal(rev.isBest, true);
  assert.equal(rev.verdict.id, 'best');
  assert.equal(rev.best.uci, 'a1a8');
  assert.equal(rev.tip, null);
  assert.ok(rev.evalAfter > 90000, `evalAfter ${rev.evalAfter} should be a forced mate`);
  assert.equal(evalText(rev.evalAfter), 'M1');
});

test('missing the mate in 1 is a blunder with a forced-mate tip', () => {
  const state = parseFen(MATE_FEN);
  const move = findMoveByUci(state, 'g1g2');
  const rev = reviewPosition(state, move, { depth: 2 });
  assert.ok(rev);
  assert.equal(rev.san, 'Kg2');
  assert.equal(rev.isBest, false);
  assert.equal(rev.verdict.id, 'blunder');
  assert.equal(rev.best.san, 'Ra8#');
  assert.ok(rev.cpLoss > 1000, `cpLoss ${rev.cpLoss} should be huge`);
  assert.match(rev.tip, /You had mate in 1: Ra8#\./);
});

test('letting the rook hang is a blunder and names a better move', () => {
  const state = parseFen(ROOK_FEN);
  const move = findMoveByUci(state, 'e1f1');
  const rev = reviewPosition(state, move, { depth: 2 });
  assert.ok(rev);
  assert.equal(rev.san, 'Kf1');
  assert.equal(rev.isBest, false);
  assert.equal(rev.verdict.id, 'blunder');
  assert.ok(rev.cpLoss >= 250, `cpLoss ${rev.cpLoss} should be at least a blunder`);
  assert.match(rev.tip, /^Better was /);
  assert.notEqual(rev.best.uci, 'e1f1');
  assert.ok(rev.evalAfter < 0, `evalAfter ${rev.evalAfter} should be losing for White`);
});

test('a move that hangs the queen is a sacrifice, a quiet move is not', () => {
  // White Qh5xg6 takes a pawn, but f7 or h7 recaptures the queen.
  const state = parseFen('4k3/5p1p/6p1/7Q/8/8/8/4K3 w - - 0 1');
  assert.equal(isSacrifice(state, findMoveByUci(state, 'h5g6')), true);
  assert.equal(isSacrifice(state, findMoveByUci(state, 'h5h4')), false);
});

test('the Opera Game queen sacrifice on move 16 is Brilliant', () => {
  // Morphy: 16.Qb8+!! Nxb8 17.Rd8# — the queen is given up and it is still mate.
  const lib = JSON.parse(readFileSync(new URL('../content/library.json', import.meta.url), 'utf8'));
  const game = lib.games.find((g) => g.id === 'opera-game');
  assert.ok(game);
  let state = parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  for (const u of game.moves.slice(0, 30)) {
    applyMove(state, findMoveByUci(state, u));
    state = cloneState(state);
  }
  assert.equal(game.moves[30], 'b3b8');
  const move = findMoveByUci(state, 'b3b8');
  assert.ok(move);
  const rev = reviewPosition(state, move, { depth: 3 });
  assert.ok(rev);
  assert.equal(rev.depth, 3, 'the mate is already seen at depth 3');
  assert.equal(rev.san, 'Qb8+');
  assert.equal(rev.isBest, true);
  assert.equal(rev.verdict.id, 'brilliant');
  assert.equal(rev.verdict.label, 'Brilliant');
  assert.ok(rev.evalAfter > 90000, `evalAfter ${rev.evalAfter} should be a forced mate`);
});

test('a move that is not legal in the position returns null', () => {
  // Two white pawns on the 8th rank is not this position: a bogus move object is refused.
  const state = parseFen(MATE_FEN);
  const bogus = { from: 12, to: 28, piece: 1, captured: 0, promo: 0, ep: false, castle: 0, dbl: false };
  assert.equal(reviewPosition(state, bogus, { depth: 1 }), null);
});
