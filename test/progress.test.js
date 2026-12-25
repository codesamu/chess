import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  eloNext, puzzleRating, schedulePuzzle, computeStreak, pickPuzzleQueue, summarize, addActivity, dayKey
} from '../server/progress.js';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'content');
const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
const content = { openings: read('openings.json'), tactics: read('tactics.json'), plan: read('plan.json') };

const DAY = 24 * 60 * 60 * 1000;

test('eloNext: win vs equal gives +16 at K=32, loss gives -16', () => {
  assert.equal(eloNext(1000, 1000, 1, 32), 1016);
  assert.equal(eloNext(1000, 1000, 0, 32), 984);
  assert.equal(eloNext(1000, 1000, 0.5, 32), 1000);
  assert.ok(eloNext(1000, 1200, 1, 32) > 1016, 'beating a higher-rated opponent gains more');
  assert.ok(eloNext(1200, 600, 0.5, 32) < 1200, 'drawing a lower-rated opponent loses points');
});

test('puzzleRating maps difficulty 1..3 to 600/800/1000', () => {
  assert.equal(puzzleRating(1), 600);
  assert.equal(puzzleRating(2), 800);
  assert.equal(puzzleRating(3), 1000);
  assert.equal(puzzleRating(9), 1000);
});

test('schedulePuzzle: first solve comes back in a day, a miss in 10 minutes', () => {
  const now = 1_700_000_000_000;
  const right = schedulePuzzle(undefined, true, now);
  assert.equal(right.seen, 1);
  assert.equal(right.solved, 1);
  assert.equal(right.streak, 1);
  assert.equal(right.due, now + DAY);
  assert.equal(right.interval, 1);

  const wrong = schedulePuzzle(right, false, now + 5 * DAY);
  assert.equal(wrong.wrong, 1);
  assert.equal(wrong.solved, 1, 'previous solves are kept');
  assert.equal(wrong.streak, 0);
  assert.equal(wrong.interval, 0);
  assert.equal(wrong.due, now + 5 * DAY + 10 * 60 * 1000);
  assert.ok(wrong.ease < right.ease);

  const again = schedulePuzzle(wrong, true, now + 5 * DAY + DAY);
  assert.equal(again.interval, 1);
  assert.equal(again.streak, 1);

  let r = right;
  for (let i = 0; i < 10; i++) r = schedulePuzzle(r, true, r.due);
  assert.ok(r.interval <= 21, 'interval is capped at 21 days');
  assert.ok(r.ease <= 2.8, 'ease is capped');
});

test('computeStreak counts consecutive active days up to today or yesterday', () => {
  const base = new Date(2026, 11, 25, 12, 0, 0).getTime();
  const activity = {};
  addActivity(activity, base, 'puzzles', 1);
  addActivity(activity, base - DAY, 'games', 1);
  addActivity(activity, base - 2 * DAY, 'drills', 1);
  assert.equal(computeStreak(activity, base), 3);
  assert.equal(computeStreak(activity, base + DAY), 3, 'a streak survives until the day is over');
  assert.equal(computeStreak(activity, base + 2 * DAY), 0, 'two empty days end the streak');
});

test('pickPuzzleQueue: due first, then unseen in content order, then rest', () => {
  const now = 10 * DAY;
  const puzzles = content.tactics.puzzles;
  const records = {
    [puzzles[0].id]: { seen: 2, due: now + DAY },       // not due yet
    [puzzles[1].id]: { seen: 1, due: now - 100 },       // due now
    [puzzles[2].id]: { seen: 3, due: now - 5 * DAY }    // due long ago
  };
  const q = pickPuzzleQueue(puzzles, records, now, null);
  assert.equal(q[0].id, puzzles[2].id, 'oldest due first');
  assert.equal(q[1].id, puzzles[1].id, 'other due next');
  assert.equal(q[2].id, puzzles[3].id, 'then unseen puzzles in content order');
  assert.ok(q.indexOf(puzzles[0]) > q.indexOf(puzzles[3]));

  const forked = pickPuzzleQueue(puzzles, records, now, 'fork');
  assert.ok(forked.every((p) => p.themes.includes('fork')));
});

test('summarize merges content counts with stored progress', () => {
  const now = new Date(2026, 11, 25, 12, 0, 0).getTime();
  const db = {
    puzzles: { [content.tactics.puzzles[0].id]: { seen: 2, solved: 1, attempts: 2, wrong: 1, due: now + DAY } },
    openings: { [content.openings.london.lines[0].id]: { completed: true, bestPly: 15, drills: 1 } },
    plan: { p1_check: true, p1_check2: true, ['p1-check']: true },
    games: [
      { result: 'win', levelId: 2 },
      { result: 'loss', levelId: 4 },
      { result: 'draw', levelId: 3 }
    ],
    activity: { [dayKey(now)]: { puzzles: 2, solved: 1, games: 1, wins: 1, drills: 0 } }
  };
  const s = summarize(db, content, now);
  assert.equal(s.puzzles.total, content.tactics.puzzles.length);
  assert.equal(s.puzzles.seen, 1);
  assert.equal(s.puzzles.solved, 1);
  assert.equal(s.puzzles.attempts, 2);
  assert.equal(s.puzzles.correct, 1);
  assert.equal(s.puzzles.accuracy, 50);
  assert.equal(s.games.total, 3);
  assert.equal(s.games.wins, 1);
  assert.equal(s.openings.completed, 1);
  assert.equal(s.plan.checked, 1);
  assert.equal(s.today.puzzles, 2);
  assert.equal(s.streak, 1);
});
