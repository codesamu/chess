import { api } from '../api.js';
import { h, icon, pct } from '../ui.js';

export default async function todayView(ctx) {
  const [b, planRes] = await Promise.all([api.get('/api/bootstrap'), api.get('/api/plan')]);
  ctx.app.bootstrap = b;
  ctx.app.settings = b.settings;
  ctx.app.rating = b.rating;
  ctx.app.levels = b.levels || [];

  const rating = b.rating;
  const today = b.today || { puzzles: 0, solved: 0, games: 0, wins: 0, drills: 0 };
  const counts = b.counts;
  const goalPct = pct(rating.value - rating.start, rating.goal - rating.start);
  const lastLevel = (b.levels || []).find((l) => l.id === b.settings.lastLevel) || (b.levels || [])[3] || { name: 'Sharp', elo: 1200 };

  const nextItems = [];
  for (const phase of planRes.phases) {
    for (const item of phase.items) {
      if (!planRes.checked[item.id] && nextItems.length < 3) nextItems.push({ phase, item });
    }
  }
  const dayOfYear = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 86400000);
  const rule = planRes.rules[dayOfYear % planRes.rules.length];
  const name = (b.settings.name || '').trim();
  const hour = new Date().getHours();
  const hello = hour < 5 ? 'Late session' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const actionCard = (kicker, title, big, text, buttonLabel, href, red = false) =>
    h('div', { class: `card${red ? ' red' : ''} stack-s` },
      h('div', { class: 'kicker' }, kicker),
      h('h3', {}, title),
      h('div', { class: 'stat-num' + (red ? ' red' : '') }, big),
      h('p', { class: 'tiny muted' }, text),
      h('button', { class: 'btn primary small', type: 'button', onclick: () => ctx.navigate(href) }, buttonLabel)
    );

  return h('div', { class: 'stack' },
    h('div', { class: 'card red stack' },
      h('div', { class: 'spread' },
        h('div', {},
          h('div', { class: 'kicker' }, 'THE GOAL'),
          h('h2', {}, `${rating.start} \u2192 ${rating.goal}`)
        ),
        h('div', { style: { textAlign: 'right' } },
          h('div', { class: 'kicker', style: { justifyContent: 'flex-end' } }, 'EST. RATING'),
          h('div', { class: 'stat-num red', style: { fontSize: '40px' } }, String(rating.value))
        )
      ),
      h('div', { class: 'progress-track', style: { height: '18px' } }, h('span', { style: { width: `${goalPct}%` } })),
      h('div', { class: 'spread tiny mono muted' },
        h('span', {}, `${goalPct}% of the way`),
        h('span', {}, rating.value >= rating.goal ? 'Goal reached — keep going.' : `${rating.goal - rating.value} points to go`)
      ),
      h('p', { class: 'tiny muted' }, `${hello}${name ? `, ${name}` : ''}. ${rating.value >= rating.goal ? 'You hit 1200. Now make it stick.' : 'Win bot games and solve puzzles to move the estimate. It starts at 500.'}`)
    ),

    h('div', { class: 'grid grid-3' },
      actionCard('TACTICS', 'Solve puzzles', `${counts.puzzlesSolved}/${counts.puzzlesTotal}`,
        `${counts.puzzlesDue} due for review now. One move at a time — tactics are where the points are.`,
        'Start tactics', 'tactics', true),
      actionCard('OPENINGS', 'London System', `${counts.linesCompleted}/${counts.linesTotal} lines`,
        'Read a line, then drill it from memory. One setup, four Black replies.',
        'Open the course', 'openings'),
      actionCard('PLAY', 'Play the bot', `${lastLevel.elo}`,
        `Last level: ${lastLevel.name} (${lastLevel.elo}). Free, built in, no subscription.`,
        'New game', 'play')
    ),

    h('div', { class: 'grid grid-2' },
      h('div', { class: 'card stack-s' },
        h('div', { class: 'kicker' }, 'TODAY'),
        h('div', { class: 'stat-grid' },
          h('div', { class: 'stat' }, h('div', { class: 'stat-num red' }, String(b.streak)), h('div', { class: 'stat-label' }, 'Day streak')),
          h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, String(today.puzzles)), h('div', { class: 'stat-label' }, 'Puzzles tried')),
          h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, String(today.solved)), h('div', { class: 'stat-label' }, 'Puzzles solved')),
          h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, String(today.games)), h('div', { class: 'stat-label' }, 'Bot games'))
        ),
        h('div', { class: 'callout' },
          h('span', { class: 'kicker' }, 'RULE OF THE DAY'),
          h('p', { class: 'tiny', style: { marginTop: '6px' } }, rule)
        ),
        h('div', { class: 'row' },
          h('button', { class: 'btn small ghost', type: 'button', onclick: () => ctx.navigate('clock') }, h('span', { html: icon('clock', 14) }), 'Real-board clock'),
          h('button', { class: 'btn small ghost', type: 'button', onclick: () => ctx.navigate('progress') }, h('span', { html: icon('chart', 14) }), 'Progress')
        )
      ),
      h('div', { class: 'card stack-s' },
        h('div', { class: 'spread' },
          h('div', { class: 'kicker' }, 'NEXT IN THE PLAN'),
          h('a', { class: 'tiny red mono', href: '#/plan' }, `${counts.planChecked}/${counts.planTotal} done \u2192`)
        ),
        ...(nextItems.length
          ? nextItems.map(({ phase, item }) =>
            h('div', { class: 'row', style: { alignItems: 'flex-start', gap: '10px' } },
              h('span', { class: 'tag outline' }, phase.range),
              h('span', { class: 'tiny', style: { flex: '1 1 0' } }, item.text)
            )
          )
          : [h('div', { class: 'empty' }, 'Every plan item is ticked. Keep playing the 1200 bot.')]),
        h('button', { class: 'btn small ghost', type: 'button', onclick: () => ctx.navigate('plan') }, h('span', { html: icon('list', 14) }), 'Open the plan')
      )
    )
  );
}
