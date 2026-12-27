// Pure progress rules: Elo estimate, puzzle schedule, streak, summary.
// No I/O, so node:test pins them down directly.

export const START_RATING = 500;
export const GOAL_RATING = 1200;
const DAY = 24 * 60 * 60 * 1000;

// Elo update: score is 1 (win), 0.5 (draw) or 0 (loss) against `opponent`.
export function eloNext(current, opponent, score, k = 32) {
  const expected = 1 / (1 + Math.pow(10, (opponent - current) / 400));
  return Math.round(current + k * (score - expected));
}

// A puzzle's rating grows with its difficulty 1..3.
export function puzzleRating(difficulty) {
  return 600 + (Math.max(1, Math.min(3, Number(difficulty) || 1)) - 1) * 200;
}

export const emptyRecord = (now = 0) => ({
  seen: 0,
  solved: 0,
  attempts: 0,
  wrong: 0,
  streak: 0,
  ease: 2.2,
  interval: 0,
  due: 0,
  lastResult: null,
  last: now
});

// Spaced repetition for tactics: a first clean solve comes back tomorrow, a
// miss comes back in 10 minutes, the interval grows only on correct answers
// and is capped at 21 days.
export function schedulePuzzle(rec, correct, now) {
  const r = { ...emptyRecord(now), ...(rec || {}) };
  r.seen += 1;
  r.attempts += 1;
  r.last = now;
  r.lastResult = correct ? 'right' : 'wrong';
  if (correct) {
    r.solved += 1;
    r.streak += 1;
    r.ease = Math.min(2.8, Math.round((r.ease + 0.05) * 100) / 100);
    r.interval = r.interval === 0 ? 1 : Math.min(21, Math.round(r.interval * r.ease));
    r.due = now + r.interval * DAY;
  } else {
    r.wrong += 1;
    r.streak = 0;
    r.ease = Math.max(1.6, Math.round((r.ease - 0.2) * 100) / 100);
    r.interval = 0;
    r.due = now + 10 * 60 * 1000;
  }
  return r;
}

export function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Record one activity on the day of `ts`. Mutates and returns the day bucket.
export function addActivity(activity, ts, field, n = 1) {
  const k = dayKey(ts);
  const day = activity[k] || (activity[k] = { puzzles: 0, solved: 0, games: 0, wins: 0, drills: 0 });
  day[field] = (day[field] || 0) + n;
  return day;
}

const activeDay = (activity, k) => {
  const a = activity[k];
  return Boolean(a && ((a.puzzles || 0) + (a.solved || 0) + (a.games || 0) + (a.drills || 0) > 0));
};

// Consecutive active days ending today (or yesterday, so a streak survives
// until the day is over).
export function computeStreak(activity, now) {
  const d = new Date(now);
  const key = (dt) => dayKey(dt.getTime());
  if (!activeDay(activity, key(d))) {
    d.setDate(d.getDate() - 1);
    if (!activeDay(activity, key(d))) return 0;
  }
  let streak = 0;
  while (activeDay(activity, key(d))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

// Queue order for the tactics trainer: puzzles due for review first (oldest
// due first), then unseen puzzles, then the rest (nearest due first). A theme
// filter narrows the pool but keeps the same order.
export function pickPuzzleQueue(puzzles, records, now, theme = null) {
  const pool = theme ? puzzles.filter((p) => p.themes.includes(theme)) : puzzles.slice();
  const rank = (p) => {
    const r = records[p.id];
    if (r && r.due <= now && r.seen > 0) return 0;
    if (!r || r.seen === 0) return 1;
    return 2;
  };
  return pool.sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    const da = records[a.id]?.due ?? 0;
    const db = records[b.id]?.due ?? 0;
    if (ra === 0) return da - db;
    if (ra === 2) return da - db;
    return puzzles.indexOf(a) - puzzles.indexOf(b);
  });
}

// Pure summary of the stored state for the Progress and Today views.
export function summarize(db, content, now) {
  const today = dayKey(now);
  const t = db.activity[today] || { puzzles: 0, solved: 0, games: 0, wins: 0, drills: 0 };
  const todayAny = { puzzles: 0, solved: 0, games: 0, wins: 0, drills: 0, ...t };

  const puzzles = content.tactics.puzzles;
  const recs = db.puzzles || {};
  const seen = puzzles.filter((p) => recs[p.id]?.seen > 0).length;
  const solvedOnce = puzzles.filter((p) => recs[p.id]?.solved > 0).length;
  const attempts = Object.values(recs).reduce((n, r) => n + (r.attempts || 0), 0);
  const correct = Object.values(recs).reduce((n, r) => n + (r.solved || 0), 0);
  const mistakes = Object.values(recs).reduce((n, r) => n + (r.wrong || 0), 0);
  const due = puzzles.filter((p) => recs[p.id] && recs[p.id].due <= now).length;

  const games = db.games || [];
  const wins = games.filter((g) => g.result === 'win').length;
  const draws = games.filter((g) => g.result === 'draw').length;
  const losses = games.filter((g) => g.result === 'loss').length;

  const lines = ['london', 'caro'].flatMap((k) => content.openings[k]?.lines || []);
  const completedLines = lines.filter((l) => db.openings[l.id]?.completed).length;

  const planIds = [];
  for (const phase of content.plan.phases) for (const item of phase.items) planIds.push(item.id);
  const planChecked = planIds.filter((id) => db.plan[id]).length;

  // Reading library: guides (openings + counters) and annotated real games.
  const lib = content.library || { openings: [], counters: [], games: [] };
  const openingKeys = ['london', 'caro'].filter((k) => content.openings?.[k]);
  const guideIds = new Set([
    ...openingKeys.map((k) => content.openings[k].id || k),
    ...(lib.openings || []).map((g) => g.id),
    ...(lib.counters || []).map((g) => g.id),
    ...((content.traps && content.traps.traps) || []).map((g) => g.id)
  ]);
  const learn = db.learn || {};
  const library = {
    guidesTotal: guideIds.size,
    guidesRead: [...guideIds].filter((id) => learn[id]).length,
    gamesTotal: (lib.games || []).length,
    gamesStudied: (lib.games || []).filter((g) => learn[g.id]).length
  };

  return {
    today: todayAny,
    streak: computeStreak(db.activity || {}, now),
    puzzles: {
      total: puzzles.length,
      seen,
      solved: solvedOnce,
      due,
      attempts,
      correct,
      mistakes,
      accuracy: attempts ? Math.round((correct / attempts) * 100) : 0
    },
    games: { total: games.length, wins, draws, losses },
    openings: { total: lines.length, completed: completedLines },
    library,
    plan: { total: planIds.length, checked: planChecked }
  };
}
