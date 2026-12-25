import { api } from '../api.js';
import { h, pct, fmtDate, fmtTime } from '../ui.js';

const DAY = 24 * 60 * 60 * 1000;

function activityGrid(activity) {
  const cells = [];
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const days = [];
  for (let i = 34; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    days.push({ d, k, a: activity[k] });
  }
  days.forEach(({ d, k, a }) => {
    const n = a ? (a.puzzles || 0) + (a.games || 0) * 2 + (a.drills || 0) * 2 : 0;
    cells.push(h('div', {
      class: `act-cell${n > 0 ? ' on' : ''}${n >= 6 ? ' strong' : ''}`,
      title: `${k}: ${a ? `${a.puzzles || 0} puzzles, ${a.solved || 0} solved, ${a.games || 0} games, ${a.drills || 0} drills` : 'nothing'}`
    }));
  });
  return h('div', {},
    h('div', { class: 'activity-grid' }, ...cells),
    h('div', { class: 'act-legend' },
      h('span', { class: 'act-cell' }), h('span', {}, 'empty'),
      h('span', { class: 'act-cell on' }), h('span', {}, 'active'),
      h('span', { class: 'act-cell on strong' }), h('span', {}, 'big day'),
      h('span', { style: { marginLeft: 'auto' } }, 'last 5 weeks')
    )
  );
}

function ratingChart(history) {
  if (!history || history.length < 2) return h('div', { class: 'tiny muted' }, 'Play a game or solve a new puzzle to start the line.');
  const vals = history.map((x) => x.value);
  const lo = Math.min(400, Math.min(...vals) - 20);
  const hi = Math.max(1250, Math.max(...vals) + 20);
  const w = 320;
  const hgt = 90;
  const pts = vals.map((v, i) => {
    const x = vals.length === 1 ? w : (i / (vals.length - 1)) * w;
    const y = hgt - ((v - lo) / (hi - lo)) * hgt;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const goalY = hgt - ((1200 - lo) / (hi - lo)) * hgt;
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', `-4 -6 ${w + 8} ${hgt + 14}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Rating estimate over time');
  const line = document.createElementNS(svgNS, 'polyline');
  line.setAttribute('points', pts);
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', '#FA0511');
  line.setAttribute('stroke-width', '2');
  const base = document.createElementNS(svgNS, 'line');
  base.setAttribute('x1', '0'); base.setAttribute('x2', String(w));
  base.setAttribute('y1', String(hgt)); base.setAttribute('y2', String(hgt));
  base.setAttribute('stroke', '#33353A'); base.setAttribute('stroke-width', '1');
  const goal = document.createElementNS(svgNS, 'line');
  goal.setAttribute('x1', '0'); goal.setAttribute('x2', String(w));
  goal.setAttribute('y1', String(goalY)); goal.setAttribute('y2', String(goalY));
  goal.setAttribute('stroke', '#F4F2ED'); goal.setAttribute('stroke-dasharray', '4 3'); goal.setAttribute('stroke-width', '1');
  svg.append(base, goal, line);
  const last = vals[vals.length - 1];
  const lastX = w;
  const lastY = hgt - ((last - lo) / (hi - lo)) * hgt;
  const dot = document.createElementNS(svgNS, 'rect');
  dot.setAttribute('x', String(lastX - 3)); dot.setAttribute('y', String(lastY - 3));
  dot.setAttribute('width', '6'); dot.setAttribute('height', '6');
  dot.setAttribute('fill', '#F4F2ED');
  svg.append(dot);
  return h('div', {},
    svg,
    h('div', { class: 'spread tiny mono muted', style: { marginTop: '4px' } },
      h('span', {}, `start ${vals[0]}`),
      h('span', {}, 'dashed = goal 1200'),
      h('span', {}, `now ${last}`)
    )
  );
}

export default async function progressView(ctx) {
  const [p, gamesRes] = await Promise.all([api.get('/api/progress'), api.get('/api/games')]);
  ctx.app.rating = p.rating;
  ctx.app.bootstrap.rating = p.rating;
  const r = p.rating;
  const s = p.summary;
  const goalPct = pct(r.value - r.start, r.goal - r.start);
  const recent = (p.games || []).slice(0, 12);

  return h('div', { class: 'stack' },
    h('div', { class: 'grid grid-2' },
      h('div', { class: 'card red stack-s' },
        h('div', { class: 'kicker' }, 'RATING ESTIMATE'),
        h('div', { class: 'spread' },
          h('div', { class: 'stat-num red', style: { fontSize: '46px' } }, String(r.value)),
          h('div', { style: { textAlign: 'right' } },
            h('div', { class: 'tiny mono muted' }, `goal ${r.goal}`),
            h('div', { class: 'tiny mono' }, r.value >= r.goal ? 'reached' : `${r.goal - r.value} to go`)
          )
        ),
        h('div', { class: 'progress-track', style: { height: '14px' } }, h('span', { style: { width: `${goalPct}%` } })),
        ratingChart(r.history),
        h('p', { class: 'tiny muted' }, 'The estimate starts at 500. It uses Elo: a win over a bot level gains more against a higher level and less against a lower one, and a draw or loss can cost points. A first-time puzzle solve counts as a win against its difficulty (600 / 800 / 1000). It is a training gauge, not a chess.com rating.')
      ),
      h('div', { class: 'card stack-s' },
        h('div', { class: 'kicker' }, 'TOTALS'),
        h('div', { class: 'stat-grid' },
          h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, String(s.streak)), h('div', { class: 'stat-label' }, 'Day streak')),
          h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, `${s.puzzles.solved}/${s.puzzles.total}`), h('div', { class: 'stat-label' }, 'Puzzles solved')),
          h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, `${s.puzzles.accuracy}%`), h('div', { class: 'stat-label' }, 'Puzzle accuracy')),
          h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, String(s.puzzles.due)), h('div', { class: 'stat-label' }, 'Due now')),
          h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, `${s.games.wins}/${s.games.total}`), h('div', { class: 'stat-label' }, 'Bot game wins')),
          h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, `${s.openings.completed}/${s.openings.total}`), h('div', { class: 'stat-label' }, 'Lines drilled')),
          h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, `${s.plan.checked}/${s.plan.total}`), h('div', { class: 'stat-label' }, 'Plan items ticked')),
          h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, `${s.games.draws}/${s.games.losses}`), h('div', { class: 'stat-label' }, 'Draws / losses'))
        ),
        h('div', { class: 'row', style: { marginTop: '4px' } },
          h('a', { class: 'btn small ghost', href: '/api/export', download: '' }, 'Download backup (JSON)')
        )
      )
    ),

    h('div', { class: 'grid grid-2' },
      h('div', { class: 'card stack-s' },
        h('div', { class: 'kicker' }, 'ACTIVITY'),
        activityGrid(p.activity || {})
      ),
      h('div', { class: 'card stack-s' },
        h('div', { class: 'kicker' }, 'TACTICS BY THEME'),
        h('div', { class: 'stack-s' },
          ...(p.themeStats || []).filter((t) => t.total > 0).map((t) =>
            h('div', {},
              h('div', { class: 'spread tiny mono' },
                h('span', {}, t.name),
                h('span', { class: 'muted' }, `${t.solved}/${t.total}`)
              ),
              h('div', { class: 'progress-track', style: { height: '8px', marginTop: '4px' } },
                h('span', { style: { width: `${pct(t.solved, t.total)}%` } })
              )
            )
          )
        )
      )
    ),

    h('div', { class: 'card stack-s' },
      h('div', { class: 'kicker' }, 'RECENT GAMES'),
      recent.length
        ? h('table', { class: 'table' },
          h('thead', {}, h('tr', {}, h('th', {}, 'When'), h('th', {}, 'Bot'), h('th', {}, 'Result'), h('th', {}, 'Plies'))),
          h('tbody', {},
            ...recent.map((g) =>
              h('tr', {},
                h('td', { class: 'num muted' }, `${fmtDate(g.at)} ${fmtTime(g.at)}`),
                h('td', {}, `${g.levelName} (${g.opponentElo})`),
                h('td', { class: g.result === 'win' ? 'result-win' : g.result === 'loss' ? 'muted' : '' }, g.result),
                h('td', { class: 'num' }, String(g.plies))
              )
            )
          )
        )
        : h('div', { class: 'empty' }, 'No bot games yet. Go to Play bot and start one against Rookie (600).')
    )
  );
}
