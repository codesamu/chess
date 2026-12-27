import { store } from './store.js';
import content, { COURSES, openingGuides, counterGuides, trapGuides, allGuides, findLine, findPuzzle, planItemIds } from './content.js';
import { hasPassword, setPassword, verifyPassword, sessionCookie, clearCookie, isAuthed } from './auth.js';
import {
  eloNext, puzzleRating, schedulePuzzle, summarize, addActivity, pickPuzzleQueue, dayKey
} from './progress.js';
import { LEVELS, levelById } from '../public/js/chess/bot.js';
import { decodeTcn, parseChessComUrl } from '../public/js/chess/tcn.js';

const fail = (status, message) => Object.assign(new Error(message), { status });

function send(res, status, data, headers = {}) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
    ...headers
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 512 * 1024) {
        reject(fail(413, 'Payload too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        reject(fail(400, 'Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

// 8 failed logins per IP per 10 minutes.
const fails = new Map();
function isLimited(ip) {
  const r = fails.get(ip);
  return Boolean(r && Date.now() - r.first <= 10 * 60 * 1000 && r.count >= 8);
}
function recordFail(ip) {
  const now = Date.now();
  let r = fails.get(ip);
  if (!r || now - r.first > 10 * 60 * 1000) r = { first: now, count: 0 };
  r.count += 1;
  fails.set(ip, r);
}

const now = () => Date.now();

const routes = [
  ['GET', /^\/api\/me$/, ({ req, res }) => {
    send(res, 200, {
      authed: isAuthed(req),
      hasPassword: hasPassword(),
      name: store.state.settings.name
    });
  }, false],

  ['POST', /^\/api\/auth\/setup$/, ({ req, res, body }) => {
    if (hasPassword()) throw fail(409, 'Already set up. Log in instead.');
    setPassword(body.password);
    send(res, 200, { ok: true }, { 'set-cookie': sessionCookie() });
  }, false],

  ['POST', /^\/api\/auth\/login$/, ({ req, res, body }) => {
    const ip = req.socket.remoteAddress || 'unknown';
    if (isLimited(ip)) throw fail(429, 'Too many attempts. Wait 10 minutes.');
    if (!verifyPassword(body.password)) {
      recordFail(ip);
      throw fail(401, 'Wrong passphrase.');
    }
    fails.delete(ip);
    send(res, 200, { ok: true }, { 'set-cookie': sessionCookie() });
  }, false],

  ['POST', /^\/api\/auth\/logout$/, ({ res }) => {
    send(res, 200, { ok: true }, { 'set-cookie': clearCookie() });
  }, false],

  ['GET', /^\/api\/bootstrap$/, ({ res }) => {
    const s = store.state;
    const t = now();
    const sum = summarize(s, content, t);
    send(res, 200, {
      settings: s.settings,
      rating: s.rating,
      streak: sum.streak,
      today: sum.today,
      counts: {
        puzzlesTotal: sum.puzzles.total,
        puzzlesSolved: sum.puzzles.solved,
        puzzlesDue: sum.puzzles.due,
        linesTotal: sum.openings.total,
        linesCompleted: sum.openings.completed,
        guidesTotal: sum.library.guidesTotal,
        guidesRead: sum.library.guidesRead,
        gamesTotal: sum.library.gamesTotal,
        gamesStudied: sum.library.gamesStudied,
        planTotal: sum.plan.total,
        planChecked: sum.plan.checked
      },
      levels: LEVELS
    });
  }],

  ['POST', /^\/api\/settings$/, ({ res, body }) => {
    const st = store.state.settings;
    if (typeof body.theme === 'string' && ['dark', 'light'].includes(body.theme)) st.theme = body.theme;
    if (typeof body.name === 'string') st.name = body.name.trim().slice(0, 40);
    if (typeof body.sound === 'boolean') st.sound = body.sound;
    if (Number.isInteger(body.lastLevel) && body.lastLevel >= 1 && body.lastLevel <= 6) st.lastLevel = body.lastLevel;
    store.save();
    send(res, 200, { settings: st });
  }],

  // The reading library: modern opening guides, counters and annotated real games.
  ['GET', /^\/api\/library$/, ({ res }) => {
    const recs = store.state.openings;
    const learn = store.state.learn || {};
    const withLineProgress = (l) => ({
      ...l,
      progress: {
        completed: Boolean(recs[l.id]?.completed),
        bestPly: recs[l.id]?.bestPly || 0,
        drills: recs[l.id]?.drills || 0,
        last: recs[l.id]?.last || 0
      }
    });
    const withGuide = (g) => ({
      ...g,
      read: Boolean(learn[g.id]),
      lines: (g.lines || []).map(withLineProgress)
    });
    send(res, 200, {
      openings: openingGuides().map(withGuide),
      counters: counterGuides().map(withGuide),
      traps: trapGuides().map(withGuide),
      games: (content.library.games || []).map((g) => ({ ...g, studied: Boolean(learn[g.id]) })),
      others: content.openings.others,
      progress: { read: Object.keys(learn).length }
    });
  }],

  ['POST', /^\/api\/library\/read$/, ({ res, body }) => {
    const id = typeof body.id === 'string' ? body.id : '';
    const known = allGuides().some((g) => g.id === id) || (content.library.games || []).some((g) => g.id === id);
    if (!known) throw fail(404, 'Unknown guide or game.');
    if (!store.state.learn) store.state.learn = {};
    if (body.read === false) delete store.state.learn[id];
    else {
      store.state.learn[id] = true;
      addActivity(store.state.activity, now(), 'drills', 0);
    }
    store.save();
    send(res, 200, { learn: store.state.learn });
  }],

  ['GET', /^\/api\/openings$/, ({ res }) => {
    const recs = store.state.openings;
    const withProgress = (course) => ({
      ...course,
      lines: course.lines.map((l) => ({
        ...l,
        progress: {
          completed: Boolean(recs[l.id]?.completed),
          bestPly: recs[l.id]?.bestPly || 0,
          drills: recs[l.id]?.drills || 0,
          last: recs[l.id]?.last || 0
        }
      }))
    });
    const out = { others: content.openings.others };
    for (const key of COURSES) out[key] = withProgress(content.openings[key]);
    send(res, 200, out);
  }],

  ['POST', /^\/api\/openings\/progress$/, ({ res, body }) => {
    const line = findLine(body.lineId);
    if (!line) throw fail(404, 'Unknown line.');
    const t = now();
    const rec = store.state.openings[body.lineId] || { completed: false, bestPly: 0, drills: 0, last: 0 };
    const best = Number.isInteger(body.bestPly)
      ? Math.max(0, Math.min(line.moves.length, body.bestPly))
      : rec.bestPly;
    rec.bestPly = Math.max(rec.bestPly || 0, best);
    if (body.completed === true) rec.completed = true;
    if (body.drill === true) {
      rec.drills = (rec.drills || 0) + 1;
      addActivity(store.state.activity, t, 'drills', 1);
    }
    rec.last = t;
    store.state.openings[body.lineId] = rec;
    store.save();
    send(res, 200, { progress: rec });
  }],

  ['GET', /^\/api\/puzzles$/, ({ res }) => {
    const t = now();
    const recs = store.state.puzzles;
    const ordered = pickPuzzleQueue(content.tactics.puzzles, recs, t, null);
    const puzzles = ordered.map((p) => {
      const r = recs[p.id];
      return {
        ...p,
        progress: r
          ? { seen: r.seen, solved: r.solved, due: r.due, streak: r.streak, lastResult: r.lastResult }
          : null
      };
    });
    send(res, 200, {
      themes: content.tactics.themes,
      puzzles,
      counts: {
        total: puzzles.length,
        solved: puzzles.filter((p) => p.progress && p.progress.solved > 0).length,
        due: puzzles.filter((p) => p.progress && p.progress.seen > 0 && p.progress.due <= t).length
      }
    });
  }],

  ['POST', /^\/api\/puzzles\/attempt$/, ({ res, body }) => {
    const p = findPuzzle(body.id);
    if (!p) throw fail(404, 'Unknown puzzle.');
    const t = now();
    const prev = store.state.puzzles[p.id];
    const next = schedulePuzzle(prev, Boolean(body.correct), t);
    store.state.puzzles[p.id] = next;
    addActivity(store.state.activity, t, 'puzzles', 1);
    if (body.correct) addActivity(store.state.activity, t, 'solved', 1);

    const rating = store.state.rating;
    let firstSolve = false;
    if (body.correct && !(prev && prev.solved > 0)) {
      firstSolve = true;
      rating.value = eloNext(rating.value, puzzleRating(p.difficulty), 1, 12);
      rating.history.push({ at: t, value: rating.value, reason: `Puzzle: ${p.title}`, kind: 'puzzle' });
      if (rating.history.length > 200) rating.history = rating.history.slice(-200);
    }
    store.save();
    send(res, 200, { progress: next, rating, firstSolve });
  }],

  ['GET', /^\/api\/plan$/, ({ res }) => {
    send(res, 200, { ...content.plan, checked: store.state.plan });
  }],

  ['POST', /^\/api\/plan\/toggle$/, ({ res, body }) => {
    if (!planItemIds().has(body.id)) throw fail(404, 'Unknown plan item.');
    if (body.checked) store.state.plan[body.id] = true;
    else delete store.state.plan[body.id];
    store.save();
    send(res, 200, { checked: store.state.plan });
  }],

  ['POST', /^\/api\/games$/, ({ res, body }) => {
    const level = levelById(body.levelId);
    const score = body.result === 'win' ? 1 : body.result === 'draw' ? 0.5 : body.result === 'loss' ? 0 : null;
    if (score === null) throw fail(400, 'result must be win, draw or loss.');
    const t = now();
    const rating = store.state.rating;
    rating.value = eloNext(rating.value, level.elo, score, 32);
    rating.history.push({
      at: t,
      value: rating.value,
      reason: `Game vs ${level.name} (${level.elo}) — ${body.result}`,
      kind: 'game'
    });
    if (rating.history.length > 200) rating.history = rating.history.slice(-200);

    const game = {
      id: 'g' + t.toString(36),
      at: t,
      levelId: level.id,
      levelName: level.name,
      opponentElo: level.elo,
      result: body.result,
      plies: Math.max(0, Math.min(400, Number(body.plies) || 0)),
      opening: typeof body.opening === 'string' ? body.opening.slice(0, 60) : 'London System',
      moves: Array.isArray(body.moves)
        ? body.moves.slice(0, 400).map((s) => String(s).slice(0, 10))
        : []
    };
    store.state.games.push(game);
    if (store.state.games.length > 100) store.state.games = store.state.games.slice(-100);
    addActivity(store.state.activity, t, 'games', 1);
    if (body.result === 'win') addActivity(store.state.activity, t, 'wins', 1);
    store.save();
    send(res, 200, { rating, game: { ...game, moves: undefined } });
  }],

  ['GET', /^\/api\/games$/, ({ res }) => {
    const games = store.state.games
      .slice()
      .reverse()
      .map(({ moves, ...rest }) => ({ ...rest, movesPreview: moves ? moves.slice(0, 12) : [] }));
    send(res, 200, { games });
  }],

  ['GET', /^\/api\/progress$/, ({ res }) => {
    const s = store.state;
    const t = now();
    const summary = summarize(s, content, t);
    const themeStats = content.tactics.themes.map((th) => {
      const pool = content.tactics.puzzles.filter((p) => p.themes.includes(th.id));
      return {
        id: th.id,
        name: th.name,
        total: pool.length,
        solved: pool.filter((p) => s.puzzles[p.id]?.solved > 0).length
      };
    });
    const games = s.games
      .slice()
      .reverse()
      .map(({ moves, ...rest }) => rest);
    send(res, 200, {
      rating: s.rating,
      summary,
      activity: s.activity,
      today: dayKey(t),
      games,
      themeStats
    });
  }],

  // Fetch a finished chess.com live/daily game by its link (the page itself is behind
  // Cloudflare; the callback JSON is not) and decode its TCN move list to UCI moves.
  ['POST', /^\/api\/review\/fetch$/, async ({ res, body }) => {
    const ref = parseChessComUrl(body.url);
    if (!ref) throw fail(400, 'That does not look like a chess.com game link.');
    let r;
    try {
      r = await fetch(`https://www.chess.com/callback/${ref.format}/game/${ref.id}`, {
        headers: {
          accept: 'application/json',
          'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
        },
        signal: AbortSignal.timeout(12000)
      });
    } catch {
      throw fail(502, 'Could not reach chess.com. Check the link, or paste the moves instead.');
    }
    if (r.status === 404) throw fail(404, 'Chess.com has no game with that id.');
    if (!r.ok) throw fail(502, `Chess.com answered ${r.status}. Paste the moves instead.`);
    let j;
    try {
      j = await r.json();
    } catch {
      throw fail(502, 'Chess.com sent something unexpected. Paste the moves instead.');
    }
    const g = j && j.game;
    if (!g || typeof g.moveList !== 'string') throw fail(502, 'Chess.com did not return a move list for that game.');
    let moves;
    try {
      moves = decodeTcn(g.moveList);
    } catch {
      throw fail(502, 'Could not read the moves of that chess.com game.');
    }
    const h = g.pgnHeaders || {};
    send(res, 200, {
      id: ref.id,
      format: ref.format,
      moves,
      white: h.White || '',
      black: h.Black || '',
      result: h.Result || '',
      date: h.Date || '',
      termination: h.Termination || '',
      eco: h.ECO || '',
      plyCount: g.plyCount || moves.length
    });
  }],

  ['GET', /^\/api\/export$/, ({ res }) => {
    const day = dayKey(now());
    send(res, 200, store.state, {
      'content-disposition': `attachment; filename="chess-backup-${day}.json"`
    });
  }]
];

export async function handleApi(req, res) {
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    return send(res, 400, { error: 'Bad request' });
  }
  try {
    let hit = null;
    for (const [method, re, handler, auth] of routes) {
      if (method === req.method && re.test(url.pathname)) {
        hit = { handler, auth };
        break;
      }
    }
    if (!hit) return send(res, 404, { error: 'Not found' });
    if (hit.auth !== false && !isAuthed(req)) return send(res, 401, { error: 'unauthorized' });
    const body = req.method === 'GET' || req.method === 'HEAD' ? {} : await readBody(req);
    await hit.handler({ req, res, url, body });
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('[api]', err);
    if (!res.headersSent) send(res, status, { error: err.message || 'Server error' });
  }
}
