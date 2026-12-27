import { api } from '../api.js';
import { h, icon } from '../ui.js';

export default async function todayView(ctx) {
  const [b, planRes, library] = await Promise.all([
    api.get('/api/bootstrap'),
    api.get('/api/plan'),
    api.get('/api/library')
  ]);
  ctx.app.bootstrap = b;
  ctx.app.settings = b.settings;
  ctx.app.levels = b.levels || [];

  const today = b.today || { puzzles: 0, solved: 0, games: 0, wins: 0, drills: 0 };
  const counts = b.counts;
  const traps = library.traps || [];
  const guides = [...library.openings, ...library.counters, ...traps];
  const guidesRead = guides.filter((g) => g.read).length;
  const openingsRead = library.openings.filter((g) => g.read).length;
  const countersRead = library.counters.filter((g) => g.read).length;
  const trapsRead = traps.filter((g) => g.read).length;
  const gamesStudied = library.games.filter((g) => g.studied).length;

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

  const featureCard = (kicker, title, big, label, text, buttonLabel, href, primary = false) =>
    h('div', { class: 'card feature stack-s' },
      h('div', { class: 'spread' },
        h('div', { class: 'kicker' }, kicker),
        h('span', { class: 'feature-icon', html: icon(href === 'openings' ? 'book' : href === 'counters' ? 'shield' : href === 'traps' ? 'target' : 'games', 18) })
      ),
      h('h3', {}, title),
      h('div', { class: 'stat-num' }, big),
      h('div', { class: 'stat-label' }, label),
      h('p', { class: 'tiny muted' }, text),
      h('button', { class: `btn small ${primary ? 'primary' : 'ghost'}`, type: 'button', onclick: () => ctx.navigate(href) }, buttonLabel)
    );

  return h('div', { class: 'stack' },
    h('div', { class: 'card hero stack' },
      h('div', { class: 'kicker' }, 'CHESS STUDY'),
      h('h2', {}, 'Learn chess from real games.'),
      h('p', { class: 'lead' }, `${hello}${name ? `, ${name}` : ''}. Read modern openings and how to counter them. See the ideas in annotated real games. Then play the bot and review your own games.`),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', onclick: () => ctx.navigate('openings') }, h('span', { html: icon('book', 15) }), 'Start with the openings'),
        h('button', { class: 'btn', type: 'button', onclick: () => ctx.navigate('games') }, h('span', { html: icon('games', 15) }), 'Study a real game')
      )
    ),

    h('div', { class: 'grid grid-3' },
      featureCard('OPENINGS', 'Modern openings', `${openingsRead}/${library.openings.length}`, 'guides read',
        `${counts.linesCompleted}/${counts.linesTotal} lines drilled. London, Italian, Queen's Gambit, Caro-Kann and Sicilian.`,
        'Open the library', 'openings', true),
      featureCard('COUNTERS', 'How to counter', `${countersRead}/${library.counters.length}`, 'counter guides read',
        'Know what your opponent will try against your opening — and what to do about it.',
        'See the counters', 'counters'),
      featureCard('TRAPS', 'Opening traps', `${trapsRead}/${traps.length}`, 'traps studied',
        'Legal\'s Mate, the Alien Gambit, Fried Liver and more — learn them, drill them, and never fall for them.',
        'Learn the traps', 'traps'),
      featureCard('REAL GAMES', 'Real games', `${gamesStudied}/${library.games.length}`, 'games studied',
        'Annotated games from 1750 to 2001, with the plans that repeat in your own games.',
        'Study the games', 'games')
    ),

    h('div', { class: 'grid grid-2' },
      h('div', { class: 'card stack-s' },
        h('div', { class: 'kicker' }, 'YOUR STUDY'),
        h('div', { class: 'stat-grid' },
          h('div', { class: 'stat' }, h('div', { class: 'stat-num accent' }, String(b.streak)), h('div', { class: 'stat-label' }, 'Day streak')),
          h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, `${guidesRead}/${guides.length}`), h('div', { class: 'stat-label' }, 'Guides read')),
          h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, `${counts.linesCompleted}/${counts.linesTotal}`), h('div', { class: 'stat-label' }, 'Lines drilled')),
          h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, String(today.games)), h('div', { class: 'stat-label' }, 'Bot games today'))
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
          h('a', { class: 'tiny accent-link', href: '#/plan' }, `${counts.planChecked}/${counts.planTotal} done \u2192`)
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
