import { api } from '../api.js';
import { h, icon } from '../ui.js';
import { guidePage, readerView, drillView } from '../lesson.js?v=30';

function trapCards(data) {
  return data.traps.map((guide) => {
    const lines = guide.lines || [];
    const drilled = lines.filter((l) => l.progress && l.progress.completed).length;
    return h('div', { class: `card guide-card stack-s${guide.read ? ' read' : ''}` },
      h('div', { class: 'spread' },
        h('span', { class: 'tag accent' }, `You play ${guide.side}`),
        h('div', { class: 'row' },
          guide.tag ? h('span', { class: 'tag' }, guide.tag) : null,
          guide.read ? h('span', { class: 'tag accent-soft' }, 'Read \u2713') : null
        )
      ),
      h('h3', {}, guide.name),
      h('p', { class: 'tiny muted' }, guide.summary),
      h('div', { class: 'spread' },
        h('span', { class: 'tiny muted' }, `${lines.length} line${lines.length === 1 ? '' : 's'} \u00b7 ${drilled} drilled`),
        h('button', { class: 'btn small primary', type: 'button', onclick: () => { location.hash = `#/traps/guide/${guide.id}`; } }, h('span', { html: icon('target', 13) }), 'Learn the trap')
      )
    );
  });
}

function overview(ctx, data) {
  return h('div', { class: 'stack' },
    h('div', { class: 'stack-s' },
      h('p', { class: 'lead' }, 'Opening traps to learn by heart: the moves, why they work, and how to punish the defender when the trap is refused. Step through each line, then drill it from memory.'),
      h('span', { class: 'tiny muted' }, `${data.traps.filter((g) => g.read).length}/${data.traps.length} traps studied`)
    ),
    h('div', { class: 'grid grid-2' }, ...trapCards(data))
  );
}

export default async function trapsView(ctx) {
  const data = await api.get('/api/library');
  const [mode, id] = ctx.params;

  if (mode === 'guide' && id) {
    const guide = data.traps.find((g) => g.id === id);
    if (!guide) return h('div', { class: 'empty' }, 'That trap does not exist.');
    return guidePage(ctx, { data, guide, base: 'traps', kind: 'trap' });
  }

  if ((mode === 'line' || mode === 'drill') && id) {
    // Look the trap line up here so the route works even if an older cached lesson.js is loaded.
    const found = (data.traps || [])
      .flatMap((g) => (g.lines || []).map((l) => ({ line: l, guide: g, base: 'traps' })))
      .find((x) => x.line.id === id);
    if (!found) return h('div', { class: 'empty' }, 'That line does not exist.');
    const { line, guide, base } = found;
    if (mode === 'drill') {
      return drillView(ctx, { line, backHref: `${base}/guide/${guide.id}`, backLabel: `Back to ${guide.name}` });
    }
    return readerView({
      title: line.name,
      meta: `${guide.name} \u00b7 you play ${line.whiteMoves === false ? 'Black' : 'White'}`,
      intro: 'Press Forward or click a move. The note for each move appears here.',
      moves: line.moves,
      notes: line.notes,
      ideas: line.ideas,
      orientation: line.whiteMoves === false ? 'b' : 'w',
      backHref: `${base}/guide/${guide.id}`,
      backLabel: `Back to ${guide.name}`,
      actions: [
        h('button', { class: 'btn small primary', type: 'button', onclick: () => { location.hash = `#/${base}/drill/${line.id}`; } }, 'Drill this line')
      ]
    });
  }

  return overview(ctx, data);
}
