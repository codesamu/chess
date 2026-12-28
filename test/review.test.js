import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeTcn, parseChessComUrl } from '../public/js/chess/tcn.js';
import { parseMoves, tidyOcrText, formatMoves } from '../public/js/chess/pgn.js';
import { startingPosition, findMoveByUci, applyMove, toSan } from '../public/js/chess/engine.js';
import { winPercent, moveAccuracy, ratingForAccuracy, gameRating } from '../public/js/chess/rating.js';

test('chess.com links: analysis/game/live and daily', () => {
  assert.deepEqual(parseChessComUrl('https://www.chess.com/analysis/game/live/190815427786/analysis'), { format: 'live', id: '190815427786' });
  assert.deepEqual(parseChessComUrl('https://chess.com/game/daily/123456'), { format: 'daily', id: '123456' });
  assert.deepEqual(parseChessComUrl('https://www.chess.com/analysis/game/live/190815427786/analysis?tab=review'), { format: 'live', id: '190815427786' });
  assert.equal(parseChessComUrl('https://example.com/game/live/123'), null);
  assert.equal(parseChessComUrl('1. e4 c5'), null);
});

test('TCN decode: ordinary moves, castling, promotion', () => {
  assert.deepEqual(decodeTcn('mC0K'), ['e2e4', 'e7e5']);
  assert.deepEqual(decodeTcn('lB!T'), ['d2d4', 'g8f6']);
  assert.deepEqual(decodeTcn('eg'), ['e1g1']); // O-O
  assert.deepEqual(decodeTcn('ec'), ['e1c1']); // O-O-O
  assert.deepEqual(decodeTcn('W~'), ['a7a8q']); // a7-a8=Q
  assert.throws(() => decodeTcn('abc'), /Bad chess.com move list/);
});

test('parseMoves: numbered SAN, bare SAN and UCI', () => {
  const a = parseMoves('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6');
  assert.equal(a.error, null);
  assert.deepEqual(a.moves.map((m) => m.uci), ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6']);
  assert.deepEqual(a.moves.map((m) => m.san), ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
  assert.equal(a.moves[0].color, 'w');
  assert.equal(a.moves[1].color, 'b');
  assert.equal(a.moves[2].num, 2);
  assert.match(a.moves[0].fenBefore, /^rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/RNBQKBNR w/);

  const b = parseMoves('d4 Nf6 c4 e6');
  assert.equal(b.error, null);
  assert.deepEqual(b.moves.map((m) => m.san), ['d4', 'Nf6', 'c4', 'e6']);

  const c = parseMoves('e2e4 c7c5 g1f3');
  assert.equal(c.error, null);
  assert.deepEqual(c.moves.map((m) => m.san), ['e4', 'c5', 'Nf3']);
});

test('parseMoves: PGN with headers, comments, variations, NAGs and result', () => {
  const pgn = [
    '[Event "Test"]',
    '[White "A"]',
    '[Black "B"]',
    '[Result "0-1"]',
    '',
    '1. f3 {a weak move} e5 2. g4 (2. e4 Nf6 3. e5) 2... Qh4# 0-1'
  ].join('\n');
  const r = parseMoves(pgn);
  assert.equal(r.error, null);
  assert.deepEqual(r.moves.map((m) => m.san), ['f3', 'e5', 'g4', 'Qh4#']);
  assert.equal(r.moves.length, 4);
});

test('parseMoves: castling written with zeros and check suffixes', () => {
  const r = parseMoves('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. 0-0 Nf6 5. d3 O-O');
  assert.equal(r.error, null);
  assert.equal(r.moves[6].san, 'O-O');
  assert.equal(r.moves[7].san, 'Nf6');
  assert.equal(r.moves[8].san, 'd3');
  assert.equal(r.moves[9].san, 'O-O');
});

test('parseMoves: an illegal move stops with a clear error and keeps the moves before it', () => {
  const r = parseMoves('1. e4 e5 2. Nf6');
  assert.equal(r.moves.length, 2);
  assert.match(r.error, /move 3 \("Nf6"\).*not a legal move/);
});

test('parseMoves: no moves gives a helpful error', () => {
  const r = parseMoves('hello there');
  assert.equal(r.moves.length, 0);
  assert.match(r.error, /Could not read move 1/);
  const empty = parseMoves('   ');
  assert.equal(empty.moves.length, 0);
  assert.match(empty.error, /No moves found/);
});

test('parseMoves fuzzy: repairs common OCR letter and digit swaps and skips labels', () => {
  const r = parseMoves('Moves\n1. e4 d5 2,exdS 2... QxdS', { fuzzy: true });
  assert.equal(r.error, null);
  assert.deepEqual(r.moves.map((m) => m.san), ['e4', 'd5', 'exd5', 'Qxd5']);

  // Glued tokens, a lost space between two moves, are cut into legal moves.
  const glued = parseMoves('1.e4e5 2.Nf3Nc6 3.Bc4Bcd', { fuzzy: true });
  assert.equal(glued.error, null);
  assert.deepEqual(glued.moves.map((m) => m.san), ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']);

  // A SAN token that is one typo from two legal moves is not guessed.
  const ambiguous = parseMoves('1. e4 eS', { fuzzy: true });
  assert.equal(ambiguous.moves.length, 1);
  assert.match(ambiguous.error, /move 2/);

  // Without fuzzy mode the old, strict behaviour stays.
  const strict = parseMoves('Moves\n1. e4 e5');
  assert.equal(strict.moves.length, 0);
  assert.match(strict.error, /Could not read move 1/);
});

test('tidyOcrText: strips comment marks, bars and curly dashes', () => {
  const t = tidyOcrText('l. e4 e5 ; 2. Nf3 | Nc6\r\n  —  d4 0-0 _');
  assert.equal(t, '1. e4 e5 2. Nf3 Nc6\n- d4 0-0');
});

test('formatMoves: builds numbered SAN text from notated moves and round-trips', () => {
  assert.equal(formatMoves([]), '');
  assert.equal(
    formatMoves([
      { san: 'e4', color: 'w' }, { san: 'e5', color: 'b' },
      { san: 'Nf3', color: 'w' }, { san: 'Nc6', color: 'b' },
      { san: 'Bb5', color: 'w' }
    ]),
    '1. e4 e5 2. Nf3 Nc6 3. Bb5'
  );
  // A game that starts with Black's move gets the "1..." prefix.
  assert.equal(formatMoves([{ san: 'e5', color: 'b' }, { san: 'Nf3', color: 'w' }]), '1... e5 2. Nf3');

  const text = formatMoves([
    { san: 'e4', color: 'w' }, { san: 'e5', color: 'b' },
    { san: 'Nf3', color: 'w' }, { san: 'Nc6', color: 'b' },
    { san: 'Bc4', color: 'w' }, { san: 'Bc5', color: 'b' },
    { san: 'O-O', color: 'w' }
  ]);
  const r = parseMoves(text);
  assert.equal(r.error, null);
  assert.deepEqual(r.moves.map((m) => m.san), ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O']);
});

test('rating: win% and move accuracy from evaluations', () => {
  assert.equal(Math.round(winPercent(0)), 50);
  assert.ok(winPercent(300) > winPercent(0));
  assert.ok(winPercent(-300) < winPercent(0));
  assert.ok(winPercent(99999) > 80);
  assert.equal(moveAccuracy(50, 50), 100);
  assert.equal(moveAccuracy(50, 80), 100); // improving is still 100
  const small = moveAccuracy(30, 0);
  const medium = moveAccuracy(100, 0);
  const blunder = moveAccuracy(0, -400);
  assert.ok(small > 80 && small < 95);
  assert.ok(medium < small && medium > 40);
  assert.ok(blunder < medium && blunder >= 0);
});

test('rating: accuracy maps to a chess.com-like estimated Elo', () => {
  assert.ok(ratingForAccuracy(50) < ratingForAccuracy(70));
  assert.ok(ratingForAccuracy(70) < ratingForAccuracy(90));
  assert.equal(ratingForAccuracy(0), 200);
  assert.equal(ratingForAccuracy(100), 3200);
  // Chess.com average accuracy by rating: 69% ~ 400, 75.7% ~ 1000, 84% ~ 2000.
  assert.ok(Math.abs(ratingForAccuracy(75.7) - 1000) <= 20);
  assert.ok(Math.abs(ratingForAccuracy(69) - 400) <= 20);
  assert.ok(ratingForAccuracy(84) > 1900 && ratingForAccuracy(84) < 2100);
  assert.equal(gameRating([]), null);
  // Harmonic mean: one bad move pulls the game down, it is not averaged away.
  const clean = gameRating([95, 95, 95, 95, 95]);
  const oneBad = gameRating([100, 100, 100, 100, 20]);
  assert.equal(clean.accuracy, 95);
  assert.equal(clean.rating, 2900);
  assert.ok(oneBad.accuracy < clean.accuracy - 10);
  assert.ok(oneBad.rating < clean.rating - 200);
  const g = gameRating([100, 90, 80]);
  assert.equal(g.accuracy, 89.3);
  assert.equal(g.rating, Math.round(ratingForAccuracy(g.accuracy) / 10) * 10);
});

test('rating: a blunder always hurts, even in a decided position', () => {
  // A blunder in a lost position has little win% to lose, so the eval alone
  // would still score it high. The verdict caps it.
  const raw = moveAccuracy(-500, -800);
  assert.ok(raw > 20);
  assert.equal(moveAccuracy(-500, -800, 'blunder'), 15);
  assert.ok(moveAccuracy(-500, -800, 'mistake') <= 45);
  // A 150 cp slip from an equal position scores above the mistake cap alone.
  assert.ok(moveAccuracy(0, -150) > 45);
  assert.equal(moveAccuracy(0, -150, 'mistake'), 45);
  assert.ok(moveAccuracy(0, -30, 'inaccuracy') <= 75);
  // A good move is untouched by a good verdict.
  assert.equal(moveAccuracy(50, 70, 'best'), 100);

  // A beginner game: 25 clean moves and 5 blunders is not 90%.
  const accs = [...Array(25).fill(98), ...Array(5).fill(moveAccuracy(-500, -800, 'blunder'))];
  const verdicts = [...Array(25).fill('good'), ...Array(5).fill('blunder')];
  const bad = gameRating(accs, verdicts);
  assert.ok(bad.accuracy < 35, `expected a low accuracy, got ${bad.accuracy}`);
  assert.equal(bad.rating, 200);
  // Without verdicts the old numbers stay, so the formula is still the same.
  assert.equal(gameRating([100, 100, 100, 100, 20]).accuracy, 55.6);
});

test('parseMoves: every move is legal when replayed (SAN kept in step with the engine)', () => {
  const r = parseMoves('1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 5. Ng3 Bg6 6. h4 h6 7. Nf3');
  assert.equal(r.error, null);
  const s = startingPosition();
  for (const m of r.moves) {
    const mv = findMoveByUci(s, m.uci);
    assert.ok(mv, `${m.uci} should be legal`);
    assert.equal(toSan(s, mv), m.san);
    applyMove(s, mv);
  }
});
