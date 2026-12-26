import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseFen, toFen, startingPosition, legalMoves, applyMove, undoMove, toSan, findMoveBySan,
  findMoveByUci, uciOf, gameStatus, inCheck, perft, START_FEN, cloneState, materialInfo
} from '../public/js/chess/engine.js';

test('FEN round trip and start position', () => {
  const s = startingPosition();
  assert.equal(toFen(s), START_FEN);
  assert.equal(legalMoves(s).length, 20);
  const kiwipete = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
  assert.equal(toFen(parseFen(kiwipete)), kiwipete);
});

test('perft: start position', () => {
  assert.equal(perft(startingPosition(), 1), 20);
  assert.equal(perft(startingPosition(), 2), 400);
  assert.equal(perft(startingPosition(), 3), 8902);
});

test('perft: kiwipete (castling, pins, en passant)', () => {
  const s = parseFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  assert.equal(perft(s, 1), 48);
  assert.equal(perft(s, 2), 2039);
});

test('perft: en passant and promotion position', () => {
  const s = parseFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
  assert.equal(perft(s, 1), 14);
  assert.equal(perft(s, 2), 191);
});

test('SAN: opening moves, capture, castling, promotion, checkmate', () => {
  const s = startingPosition();
  assert.equal(toSan(s, findMoveBySan(s, 'e4')), 'e4');
  assert.equal(toSan(s, findMoveBySan(s, 'Nf3')), 'Nf3');

  // fools mate: 1.f3 e5 2.g4 Qh4#
  const f = startingPosition();
  for (const san of ['f3', 'e5', 'g4']) applyMove(f, findMoveBySan(f, san));
  const qh4 = findMoveBySan(f, 'Qh4#');
  assert.ok(qh4, 'Qh4# found');
  applyMove(f, qh4);
  const st = gameStatus(f);
  assert.equal(st.over, true);
  assert.equal(st.reason, 'checkmate');
  assert.equal(st.result, 'b');

  // castling SAN
  const c = parseFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.equal(toSan(c, findMoveBySan(c, 'O-O')), 'O-O');
  assert.equal(toSan(c, findMoveBySan(c, 'O-O-O')), 'O-O-O');
  const u = applyMove(c, findMoveBySan(c, 'O-O'));
  assert.equal(c.board[62], 6);
  assert.equal(c.board[61], 4);
  assert.equal(c.castling.wK, false);
  undoMove(c, u);
  assert.equal(toFen(c), 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');

  // promotion SAN + en passant capture
  const p = parseFen('8/P7/8/8/8/8/8/7k w - - 0 1');
  assert.equal(toSan(p, findMoveByUci(p, 'a7a8q')), 'a8=Q+');
  const ep = parseFen('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  const epMove = findMoveBySan(ep, 'exd6');
  assert.ok(epMove && epMove.ep);
  applyMove(ep, epMove);
  assert.equal(ep.board[35], 0, 'black pawn on d5 removed');
});

test('stalemate and check detection', () => {
  const s = parseFen('7k/5Q2/6K1/8/8/8/8/8 w - - 0 1');
  // Qg7 is stalemate? 1.Qg7#? No: black Kh8, Qg7 is mate (protected by Kg6).
  // Use a known stalemate: black Kh8, white Kf7, Qg6 -> stalemate after waiting? Test direct:
  const st = parseFen('7k/5K2/6Q1/8/8/8/8/8 b - - 0 1');
  const status = gameStatus(st);
  assert.equal(status.over, true);
  assert.equal(status.reason, 'stalemate');
  assert.equal(status.result, 'draw');
  assert.equal(inCheck(st, 'b'), false);
  assert.equal(gameStatus(s).over, false);
});

test('applying and undoing a sequence restores the exact FEN', () => {
  const s = startingPosition();
  const before = toFen(s);
  const line = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'];
  const undos = [];
  for (const san of line) {
    const m = findMoveBySan(s, san);
    assert.ok(m, san);
    undos.push(applyMove(s, m));
  }
  for (const u of undos.reverse()) undoMove(s, u);
  assert.equal(toFen(s), before);
});

test('materialInfo: captured pieces and points advantage', () => {
  const s = startingPosition();
  let info = materialInfo(s);
  assert.deepEqual(info.captured, { w: [], b: [] });
  assert.deepEqual(info.advantage, { w: 0, b: 0 });
  // 1.e4 d5 2.exd5 Qxd5 3.Nc3 Qxa2 4.Rxa2: White captured a pawn and the queen
  // (10 points), Black captured two pawns (2 points); White leads by 8.
  for (const san of ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qxa2', 'Rxa2']) {
    applyMove(s, findMoveBySan(s, san));
  }
  info = materialInfo(s);
  assert.deepEqual(info.captured.w, [1, 5], 'White captured a black pawn and the queen');
  assert.deepEqual(info.captured.b, [1, 1], 'Black captured two white pawns');
  assert.equal(info.diff, 8);
  assert.deepEqual(info.advantage, { w: 8, b: 0 });
});

test('uchifu / uci helpers', () => {
  const s = startingPosition();
  const m = findMoveBySan(s, 'e4');
  assert.equal(uciOf(m), 'e2e4');
  assert.equal(findMoveByUci(s, 'e2e4').to, m.to);
  const cl = cloneState(s);
  applyMove(cl, m);
  assert.equal(toFen(s), START_FEN, 'clone is independent');
});
