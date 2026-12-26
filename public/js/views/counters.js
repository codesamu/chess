import { api } from '../api.js';
import { h, icon } from '../ui.js';
import { guidePage, readerView, drillView, allLibraryLines } from '../lesson.js';

function counterCards(data) {
  return data.counters.map((guide) => {
    const lines = guide.lines || [];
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
        h('span', { class: 'tiny muted' }, `${lines.length} lines to know`),
        h('button', { class: 'btn small primary', type: 'button', onclick: () => { location.hash = `#/counters/guide/${guide.id}`; } }, h('span', { html: icon('shield', 13) }), 'Read the plan')
      )
    );
  });
}

function overview(ctx, data) {
  return h('div', { class: 'stack' },
    h('div', { class: 'stack-s' },
      h('p', { class: 'lead' }, 'What do you do when you face an opening you do not play? Read how to meet it: the key pawn breaks, the pieces to trade, and the traps to avoid.'),
      h('span', { class: 'tiny muted' }, `${data.counters.filter((g) => g.read).length}/${data.counters.length} counter guides read`)
    ),
    h('div', { class: 'grid grid-2' }, ...counterCards(data))
  );
}

export default async function countersView(ctx) {
  const data = await api.get('/api/library');
  const [mode, id] = ctx.params;

  if (mode === 'guide' && id) {
    const guide = data.counters.find((g) => g.id === id);
    if (!guide) return h('div', { class: 'empty' }, 'That counter guide does not exist.');
    return guidePage(ctx, { data, guide, base: 'counters', kind: 'counter' });
  }

  if ((mode === 'line' || mode === 'drill') && id) {
    const found = allLibraryLines(data).find((x) => x.line.id === id);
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
