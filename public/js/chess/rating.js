// Accuracy and estimated Elo for a reviewed game, chess.com style.
// Pure: no I/O, so node:test pins it down directly.

// Chance of winning (0..100) from an evaluation in centipawns, for the side
// the score belongs to. Same logistic curve lichess uses; mate scores clamp.
export function winPercent(cp) {
  const c = Math.max(-10000, Math.min(10000, Number(cp) || 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

// Accuracy of one move (0..100) from the evaluation before and after it, both
// from the mover's point of view, using chess.com's win-probability formula.
export function moveAccuracy(evalBefore, evalAfter) {
  const drop = winPercent(evalBefore) - winPercent(evalAfter);
  if (drop <= 0) return 100;
  const acc = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return Math.max(0, Math.min(100, acc));
}

// Accuracy (0..100) -> estimated Elo. A rough anchor table: 50% is about a
// beginner, 80% a strong club player, 100% near-perfect play. Linear between
// the anchors and linear extrapolation below 40%.
const RATING_ANCHORS = [
  [40, 400],
  [50, 600],
  [60, 850],
  [70, 1150],
  [80, 1500],
  [90, 1900],
  [100, 2400]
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
// mean accuracy and the estimated Elo, rounded to the nearest 10.
export function gameRating(accuracies) {
  const list = (accuracies || []).filter((n) => Number.isFinite(n));
  if (!list.length) return null;
  const mean = list.reduce((s, n) => s + n, 0) / list.length;
  return {
    accuracy: Math.round(mean * 10) / 10,
    rating: Math.round(ratingForAccuracy(mean) / 10) * 10
  };
}
