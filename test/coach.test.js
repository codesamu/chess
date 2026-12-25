import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFen, findMoveByUci } from '../public/js/chess/engine.js';
import { verdictFor, reviewPosition, evalText } from '../public/js/chess/coach.js';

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
  assert.equal(evalText(99950), 'forced mate');
  assert.equal(evalText(-99950), 'mate against you');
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
  assert.equal(evalText(rev.evalAfter), 'forced mate');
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
  assert.match(rev.tip, /You had a forced mate: Ra8#\./);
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

test('a move that is not legal in the position returns null', () => {
  // Two white pawns on the 8th rank is not this position: a bogus move object is refused.
  const state = parseFen(MATE_FEN);
  const bogus = { from: 12, to: 28, piece: 1, captured: 0, promo: 0, ep: false, castle: 0, dbl: false };
  assert.equal(reviewPosition(state, bogus, { depth: 1 }), null);
});
