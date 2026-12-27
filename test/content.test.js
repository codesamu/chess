import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  startingPosition, parseFen, applyMove, undoMove, findMoveByUci, legalMoves, gameStatus, toSan, inCheck, pieceColor, pieceType
} from '../public/js/chess/engine.js';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'content');
const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
const openings = read('openings.json');
const library = read('library.json');
const traps = read('traps.json');
const tactics = read('tactics.json');
const plan = read('plan.json');

const VALUES = { 1: 1, 2: 3, 3: 3, 4: 5, 5: 9, 6: 0 };
function material(state, color) {
  let sum = 0;
  for (const p of state.board) {
    if (!p || pieceColor(p) !== color) continue;
    sum += VALUES[pieceType(p)];
  }
  return sum;
}

test('opening courses: every move is legal, notes line up with moves', () => {
  const courses = [openings.london, openings.caro];
  assert.ok(openings.london.lines.length >= 4);
  assert.ok(openings.caro.lines.length >= 3);
  const ids = new Set();
  for (const course of courses) {
    for (const line of course.lines) {
      assert.ok(!ids.has(line.id), `duplicate line id ${line.id}`);
      ids.add(line.id);
      const s = startingPosition();
      line.moves.forEach((uci, i) => {
        const m = findMoveByUci(s, uci);
        assert.ok(m, `${line.id}: move ${i + 1} (${uci}) is illegal after ${line.moves.slice(0, i).join(' ')}`);
        assert.equal(pieceColor(m.piece), i % 2 === 0 ? 'w' : 'b', `${line.id}: ${uci} is not the right side to move`);
        applyMove(s, m);
      });
      // The line must drill the side it is for: White moves on even indices, Black on odd ones.
      const userParity = line.whiteMoves === false ? 1 : 0;
      for (const [i, uci] of line.moves.entries()) {
        if (i % 2 === userParity) assert.ok(line.notes[uci], `${line.id}: move ${uci} has no note`);
      }
      for (const key of Object.keys(line.notes)) {
        assert.ok(line.moves.includes(key), `${line.id}: note for ${key} has no matching move`);
      }
      assert.ok(line.ideas.length >= 2, `${line.id}: needs ideas`);
    }
  }
});

test('Caro-Kann course is for Black and starts 1.e4 c6 2.d4 d5', () => {
  assert.equal(openings.caro.side, 'Black');
  for (const line of openings.caro.lines) {
    assert.equal(line.whiteMoves, false, `${line.id}: must drill Black's moves`);
    assert.deepEqual(line.moves.slice(0, 4), ['e2e4', 'c7c6', 'd2d4', 'd7d5']);
  }
  assert.ok(!openings.others.some((o) => o.id === 'caro-kann'), 'caro-kann card moved into the course');
});

test('library: opening and counter guides replay legally with notes on every move', () => {
  const guides = [...library.openings, ...library.counters];
  assert.ok(library.openings.length >= 3, 'at least three modern openings');
  assert.ok(library.counters.length >= 5, 'a counter guide for each main opening');
  const ids = new Set();
  for (const guide of guides) {
    assert.ok(!ids.has(guide.id), `duplicate guide id ${guide.id}`);
    ids.add(guide.id);
    assert.ok(guide.summary && guide.side, `${guide.id}: needs summary and side`);
    assert.ok((guide.setup || guide.plan || []).length >= 3, `${guide.id}: needs setup or plan points`);
    assert.ok(guide.lines.length >= 2, `${guide.id}: needs at least two lines`);
    for (const line of guide.lines) {
      assert.ok(!ids.has(line.id), `duplicate line id ${line.id}`);
      ids.add(line.id);
      const s = startingPosition();
      line.moves.forEach((uci, i) => {
        const m = findMoveByUci(s, uci);
        assert.ok(m, `${line.id}: move ${i + 1} (${uci}) is illegal`);
        assert.equal(pieceColor(m.piece), i % 2 === 0 ? 'w' : 'b', `${line.id}: ${uci} is not the right side to move`);
        applyMove(s, m);
      });
      const userParity = line.whiteMoves === false ? 1 : 0;
      for (const [i, uci] of line.moves.entries()) {
        if (i % 2 === userParity) assert.ok(line.notes[uci], `${line.id}: drilled move ${uci} has no note`);
      }
      const missing = line.moves.filter((uci) => !line.notes[uci]);
      assert.equal(missing.length, 0, `${line.id}: ${missing.length} moves with no note`);
      for (const key of Object.keys(line.notes)) assert.ok(line.moves.includes(key), `${line.id}: note for ${key} has no move`);
      assert.ok(line.ideas.length >= 2, `${line.id}: needs ideas`);
    }
  }
});

test('traps: every trap replays legally with notes on every move and unique ids', () => {
  assert.ok(traps.traps.length >= 3, 'at least three opening traps');
  const ids = new Set();
  for (const g of [...library.openings, ...library.counters]) ids.add(g.id);
  for (const guide of traps.traps) {
    assert.ok(!ids.has(guide.id), `duplicate guide id ${guide.id}`);
    ids.add(guide.id);
    assert.ok(guide.name && guide.side && guide.summary && guide.why, `${guide.id}: needs name, side, summary and why`);
    assert.ok((guide.coreIdeas || []).length >= 2, `${guide.id}: needs core ideas`);
    assert.ok(guide.lines.length >= 1, `${guide.id}: needs a line`);
    const gameIds = new Set(library.games.map((g) => g.id));
    for (const gid of guide.gameIds || []) assert.ok(gameIds.has(gid), `${guide.id}: game ${gid} does not exist`);
    for (const line of guide.lines) {
      assert.ok(!ids.has(line.id), `duplicate line id ${line.id}`);
      ids.add(line.id);
      const s = startingPosition();
      line.moves.forEach((uci, i) => {
        const m = findMoveByUci(s, uci);
        assert.ok(m, `${line.id}: move ${i + 1} (${uci}) is illegal`);
        assert.equal(pieceColor(m.piece), i % 2 === 0 ? 'w' : 'b', `${line.id}: ${uci} is not the right side to move`);
        applyMove(s, m);
      });
      const missing = line.moves.filter((uci) => !line.notes[uci]);
      assert.equal(missing.length, 0, `${line.id}: ${missing.length} moves with no note`);
      for (const key of Object.keys(line.notes)) assert.ok(line.moves.includes(key), `${line.id}: note for ${key} has no move`);
      assert.ok(line.ideas.length >= 2, `${line.id}: needs ideas`);
    }
  }
  for (const id of ['tr-legals-mate', 'tr-scholars-nc6', 'tr-scholars-bc5', 'tr-shilling-mate']) {
    const line = traps.traps.flatMap((g) => g.lines).find((l) => l.id === id);
    const s = startingPosition();
    for (const uci of line.moves) applyMove(s, findMoveByUci(s, uci));
    const end = gameStatus(s);
    assert.equal(end.reason, 'checkmate', `${id}: should end in checkmate`);
  }
});

test('library: real games replay legally and carry notes and a lesson', () => {
  assert.ok(library.games.length >= 4, 'at least four real games');
  const ids = new Set();
  for (const g of library.games) {
    assert.ok(!ids.has(g.id), `duplicate game id ${g.id}`);
    ids.add(g.id);
    assert.ok(g.name && g.white && g.black && g.result && g.opening && g.lesson, `${g.id}: missing header or lesson`);
    const s = startingPosition();
    g.moves.forEach((uci, i) => {
      const m = findMoveByUci(s, uci);
      assert.ok(m, `${g.id}: move ${i + 1} (${uci}) is illegal`);
      applyMove(s, m);
    });
    assert.ok(Object.keys(g.notes).length >= 6, `${g.id}: needs notes`);
    for (const key of Object.keys(g.notes)) assert.ok(g.moves.includes(key), `${g.id}: note for ${key} has no move`);
  }
  for (const id of ['opera-game', 'legals-mate', 'reti-tartakower', 'polerio-domenico', 'ganguly-madaminov', 'muhlok-kostic']) {
    const g = library.games.find((x) => x.id === id);
    const s = startingPosition();
    for (const uci of g.moves) applyMove(s, findMoveByUci(s, uci));
    const end = gameStatus(s);
    assert.equal(end.over, true, `${id}: should end the game`);
    assert.equal(end.reason, 'checkmate', `${id}: should end in checkmate`);
  }
});

test('other openings: moves are legal', () => {
  for (const o of openings.others) {
    const s = startingPosition();
    for (const uci of o.moves) {
      const m = findMoveByUci(s, uci);
      assert.ok(m, `${o.id}: ${uci} illegal`);
      applyMove(s, m);
    }
    assert.ok(o.idea && o.plan, `${o.id}: needs idea and plan`);
  }
});

test('tactics: every puzzle solution is legal and wins as promised', () => {
  const themeIds = new Set(tactics.themes.map((t) => t.id));
  const ids = new Set();
  for (const p of tactics.puzzles) {
    assert.ok(!ids.has(p.id), `duplicate puzzle id ${p.id}`);
    ids.add(p.id);
    for (const th of p.themes) assert.ok(themeIds.has(th), `${p.id}: unknown theme ${th}`);
    const s = parseFen(p.fen);
    const startStatus = gameStatus(s);
    assert.equal(startStatus.over, false, `${p.id}: start position is already over`);
    assert.equal(startStatus.check, false, `${p.id}: side to move starts in check — puzzles are not legal then`);
    const solver = s.turn;
    const before = material(s, solver) - material(s, solver === 'w' ? 'b' : 'w');
    p.solution.forEach((uci, i) => {
      const m = findMoveByUci(s, uci);
      assert.ok(m, `${p.id}: solution move ${i + 1} (${uci}) is illegal after ${p.solution.slice(0, i).join(' ')}`);
      assert.equal(toSan(s, m).length > 0, true);
      applyMove(s, m);
    });
    const end = gameStatus(s);
    if (p.goal === 'mate') {
      assert.equal(p.solution.length % 2, 1, `${p.id}: mate line must end with the solver's move`);
      assert.equal(end.over, true, `${p.id}: mate line does not end the game`);
      assert.equal(end.reason, 'checkmate', `${p.id}: ends in ${end.reason}, not checkmate`);
      assert.equal(end.result, solver, `${p.id}: mate is for the wrong side`);
      assert.equal(inCheck(s, s.turn), true);
    } else {
      const after = material(s, solver) - material(s, solver === 'w' ? 'b' : 'w');
      assert.ok(after - before >= 2, `${p.id}: only gained ${after - before} pawns of material`);
    }
    assert.ok(p.explanation && p.idea, `${p.id}: needs idea and explanation`);
  }
});

test('mate-in-1 puzzles really are mate in one', () => {
  for (const p of tactics.puzzles) {
    if (p.goal !== 'mate' || p.solution.length !== 1) continue;
    const s = parseFen(p.fen);
    const mates = legalMoves(s).filter((m) => {
      const u = applyMove(s, m);
      const ok = legalMoves(s).length === 0 && inCheck(s, s.turn);
      undoMove(s, u);
      return ok;
    });
    assert.ok(mates.length >= 1, `${p.id}: no mate in 1 on the board`);
  }
});

test('plan: phases have unique item ids and routine rows', () => {
  const ids = new Set();
  for (const phase of plan.phases) {
    assert.ok(phase.range && phase.title && phase.summary);
    for (const item of phase.items) {
      assert.ok(!ids.has(item.id), `duplicate plan item ${item.id}`);
      ids.add(item.id);
      assert.ok(item.text.length > 10);
    }
  }
  assert.equal(plan.phases.length, 4);
  assert.ok(plan.routine.length >= 3);
});
