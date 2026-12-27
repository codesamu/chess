import { api } from '../api.js';
import { h, icon, toast } from '../ui.js';
import { readerView } from '../lesson.js';

function gameCard(game) {
  return h('div', { class: `card guide-card stack-s${game.studied ? ' read' : ''}` },
    h('div', { class: 'spread' },
      h('span', { class: 'tag accent' }, `${game.year} \u00b7 ${game.result}`),
      game.studied ? h('span', { class: 'tag accent-soft' }, 'Studied \u2713') : null
    ),
    h('h3', {}, game.name),
    h('div', { class: 'tiny muted' }, `${game.white} vs ${game.black}`),
    h('div', { class: 'tiny muted' }, `${game.event} \u00b7 ${game.opening}`),
    h('p', { class: 'tiny' }, game.lesson),
    h('div', { class: 'row' },
      h('button', { class: 'btn small primary', type: 'button', onclick: () => { location.hash = `#/games/${game.id}`; } }, 'Study the game')
    )
  );
}

function overview(ctx, data) {
  return h('div', { class: 'stack' },
    h('div', { class: 'stack-s' },
      h('p', { class: 'lead' }, 'Real games, annotated move by move. Each one shows an opening idea you can use in your own games. Step through the moves first, then read the note and the lesson.'),
      h('span', { class: 'tiny muted' }, `${data.games.filter((g) => g.studied).length}/${data.games.length} games studied`)
    ),
    h('div', { class: 'grid grid-2' }, ...data.games.map(gameCard))
  );
}

function gamePage(ctx, data, game) {
  const markBtn = h('button', {
    class: `btn small ${game.studied ? 'ghost' : 'primary'}`,
    type: 'button'
  }, game.studied ? 'Studied \u2713' : 'Mark as studied');

  markBtn.addEventListener('click', async () => {
    const next = !game.studied;
    try {
      await api.post('/api/library/read', { id: game.id, read: next });
      game.studied = next;
      markBtn.className = `btn small ${next ? 'ghost' : 'primary'}`;
      markBtn.textContent = next ? 'Studied \u2713' : 'Mark as studied';
      toast(next ? 'Marked as studied.' : 'Marked as unread.');
      await ctx.reload().catch(() => {});
    } catch (e) {
      if (e.message !== 'unauthorized') toast('Could not save: ' + e.message);
    }
  });

  const linked = [...data.openings, ...data.counters, ...(data.traps || [])].find((g) => (g.gameIds || []).includes(game.id));
  const meta = `${game.white} vs ${game.black} \u00b7 ${game.event}, ${game.year} \u00b7 ${game.result} \u00b7 ${game.opening}`;

  return readerView({
    title: game.name,
    meta,
    intro: `Press Forward or click a move to play through the game. ${game.lesson}`,
    moves: game.moves,
    notes: game.notes,
    ideas: [game.lesson],
    ideasTitle: 'THE LESSON',
    orientation: 'w',
    backHref: 'games',
    backLabel: 'All real games',
    actions: [
      linked
        ? h('button', { class: 'btn small ghost', type: 'button', onclick: () => { location.hash = `#/${linked.id.startsWith('counter-') ? 'counters' : linked.id.startsWith('trap-') ? 'traps' : 'openings'}/guide/${linked.id}`; } }, h('span', { html: icon('book', 13) }), linked.name)
        : null,
      markBtn
    ].filter(Boolean)
  });
}

export default async function gamesView(ctx) {
  const data = await api.get('/api/library');
  const [id] = ctx.params;
  if (id) {
    const game = data.games.find((g) => g.id === id);
    if (!game) return h('div', { class: 'empty' }, 'That game does not exist.');
    return gamePage(ctx, data, game);
  }
  return overview(ctx, data);
}
