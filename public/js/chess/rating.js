// Accuracy and estimated Elo for a reviewed game, chess.com style.
// Pure: no I/O, so node:test pins it down directly.
//
// Chess.com's CAPS2 is not public. These constants come from a model fitted to
// chess.com's own Game Review accuracies (Wazir, 56 games, 4.1 points mean
// error), which itself follows lichess's published two-step formula. The key
// parts: eval -> winning chance with a flat S-curve, each move scored by the
// winning chance it gave up, and a game scored by the harmonic mean of its
// moves (with a floor per move) so one blunder is not hidden by many good moves.

const WIN_SLOPE = 0.0015625;
const ACC_DECAY = 0.1124375;
const ACC_BONUS = 0.484375;
const ACC_FLOOR = 24.75; // a bad move still scores at least this when averaged

// Chance of winning (0..100) from an evaluation in centipawns, for the side
// the score belongs to. Clamped at +/- 1000 cp like lichess and Wazir.
export function winPercent(cp) {
  const c = Math.max(-1000, Math.min(1000, Number(cp) || 0));
  return 50 + 50 * (2 / (1 + Math.exp(-WIN_SLOPE * c)) - 1);
}

// Accuracy of one move (0..100) from the evaluation before and after it, both
// from the mover's point of view.
export function moveAccuracy(evalBefore, evalAfter) {
  const drop = winPercent(evalBefore) - winPercent(evalAfter);
  if (drop <= 0) return 100;
  const acc = 103.1668 * Math.exp(-ACC_DECAY * drop) - 3.1669 + ACC_BONUS;
  return Math.max(0, Math.min(100, acc));
}

// Accuracy (0..100) -> estimated Elo. Anchors are chess.com's own average
// accuracy by rating (Kaufman's study of chess.com rapid games and the tables
// from chessrank / kingchess): about 400 at 69%, 1000 at 75.7%, 1600 at 80.5%,
// 2000 at 84%, 2400 at 89%. Linear between the anchors.
const RATING_ANCHORS = [
  [60, 200],
  [65, 300],
  [69, 400],
  [70, 600],
  [72, 800],
  [74, 900],
  [75.7, 1000],
  [77, 1250],
  [78, 1400],
  [80.5, 1600],
  [82, 1800],
  [84, 2000],
  [86, 2200],
  [89, 2400],
  [92, 2650],
  [95, 2900],
  [100, 3200]
];

export function ratingForAccuracy(accuracy) {
  const a = Math.max(0, Math.min(100, Number(accuracy) || 0));
  let i = 0;
  while (i < RATING_ANCHORS.length - 2 && a > RATING_ANCHORS[i + 1][0]) i++;
  const [a0, r0] = RATING_ANCHORS[i];
  const [a1, r1] = RATING_ANCHORS[i + 1];
  const r = r0 + ((a - a0) / (a1 - a0)) * (r1 - r0);
  return Math.max(200, Math.round(r));
}

// accuracies: list of per-move accuracies. Returns null when empty, else the
// game accuracy (harmonic mean, each move floored at 24.75) and the estimated
// Elo rounded to the nearest 10. The harmonic mean makes bad moves count.
export function gameRating(accuracies) {
  const list = (accuracies || []).filter((n) => Number.isFinite(n));
  if (!list.length) return null;
  const inv = list.reduce((s, n) => s + 1 / Math.max(n, ACC_FLOOR), 0);
  const accuracy = Math.round((list.length / inv) * 10) / 10;
  return {
    accuracy,
    rating: Math.round(ratingForAccuracy(accuracy) / 10) * 10
  };
}
