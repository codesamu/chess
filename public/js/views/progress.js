import { api } from '../api.js';
import { h, pct, fmtDate, fmtTime } from '../ui.js';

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

export default async function progressView(ctx) {
  const [p] = await Promise.all([api.get('/api/progress'), api.get('/api/games')]);
  const s = p.summary;
  const recent = (p.games || []).slice(0, 12);

  return h('div', { class: 'stack' },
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
