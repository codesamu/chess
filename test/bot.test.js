import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFen, legalMoves, uciOf, startingPosition } from '../public/js/chess/engine.js';
import { chooseMove, LEVELS, evaluate, levelById } from '../public/js/chess/bot.js';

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
