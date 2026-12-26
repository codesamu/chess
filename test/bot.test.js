import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFen, legalMoves, uciOf, startingPosition } from '../public/js/chess/engine.js';
import { chooseMove, LEVELS, evaluate, levelById, analyseMoves, analyseTopMoves, MATE } from '../public/js/chess/bot.js';
import { analyseMoves as analyseMovesLegacy } from '../public/js/chess/bot-legacy.js';

test('bot finds a mate in 1 at every level', () => {
  const s = parseFen('6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1');
  for (const lvl of LEVELS) {
    const m = chooseMove(s, { level: lvl.id, rng: () => 0.99 });
    assert.ok(m, `level ${lvl.id} moved`);
    assert.equal(uciOf(m), 'd1d8', `level ${lvl.id} plays Qd8#`);
  }
});

test('bot takes a free queen', () => {
  const s = parseFen('6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1');
  assert.equal(uciOf(chooseMove(s, { level: 4 })), 'd1d8');
});

test('bot never returns an illegal move and works from the start', () => {
  for (const lvl of LEVELS) {
    const s = startingPosition();
    const legal = new Set(legalMoves(s).map(uciOf));
    const m = chooseMove(s, { level: lvl.id, timeMs: 120, rng: () => 0.5 });
    assert.ok(m, `level ${lvl.id}`);
    assert.ok(legal.has(uciOf(m)), `level ${lvl.id} illegal move ${uciOf(m)}`);
  }
});

test('evaluation is zero for the start and positive after taking a queen', () => {
  const s = startingPosition();
  assert.equal(evaluate(s), 0);
  const w = parseFen('6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1');
  assert.ok(evaluate(w) > 500);
});

test('levelById falls back to the goal level', () => {
  assert.equal(levelById(4).elo, 1200);
  assert.equal(levelById(99).id, 4);
});

// White Kd4, Qe5 vs Black Ka4: 1.Kc3! is a forced mate in 2 (the black king has
// only Kb5/Kb3/Kb4, and each is met by mate in 1). At depth 3 the mating move
// is the last ply, so quiescence must recognise checkmate at the horizon.
const MATE_IN_2_FEN = '8/8/8/4Q3/k2K4/8/8/8 w - - 0 1';

test('analysis finds a mate in 2 at depth 3 (horizon checkmate)', () => {
  const s = parseFen(MATE_IN_2_FEN);
  const scored = analyseMoves(s, 3);
  assert.ok(scored[0].score >= MATE - 100, `best score ${scored[0].score} should be a forced mate`);
  assert.equal(uciOf(scored[0].move), 'd4c3');
});

test('the sandbox search finds the mate in 2 and the frozen old engine misses it', () => {
  const top = analyseTopMoves(parseFen(MATE_IN_2_FEN), { maxDepth: 4, timeMs: 5000, limit: 3 });
  assert.equal(top.length, 3);
  assert.ok(['d4c3', 'd4c4'].includes(uciOf(top[0].move)), `best ${uciOf(top[0].move)}`);
  assert.ok(top[0].score >= MATE - 100);
  assert.ok(top[0].score >= top[1].score && top[1].score >= top[2].score);
  const oldTop = analyseMovesLegacy(parseFen(MATE_IN_2_FEN), 3);
  assert.ok(oldTop[0].score < MATE - 100, 'the old depth-3 engine should not see the mate in 2');
});
