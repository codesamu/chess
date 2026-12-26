import { api } from '../api.js';
import { h, icon } from '../ui.js';
import { guidePage, readerView, drillView, allLibraryLines, lineSans } from '../lesson.js';

function openingCards(data) {
  return data.openings.map((guide) => {
    const lines = guide.lines || [];
    const drilled = lines.filter((l) => l.progress && l.progress.completed).length;
    return h('div', { class: `card guide-card stack-s${guide.read ? ' read' : ''}` },
      h('div', { class: 'spread' },
        h('span', { class: 'tag accent' }, guide.side),
        h('div', { class: 'row' },
          guide.tag ? h('span', { class: 'tag' }, guide.tag) : null,
          guide.read ? h('span', { class: 'tag accent-soft' }, 'Read \u2713') : null
        )
      ),
      h('h3', {}, guide.name),
      h('p', { class: 'tiny muted' }, guide.summary),
      h('div', { class: 'spread' },
        h('span', { class: 'tiny muted' }, `${lines.length} lines \u00b7 ${drilled} drilled`),
        h('div', { class: 'row' },
          h('button', { class: 'btn small', type: 'button', onclick: () => { location.hash = `#/openings/guide/${guide.id}`; } }, 'Read guide'),
          guide.read ? null : h('button', { class: 'btn small primary', type: 'button', onclick: () => { location.hash = `#/openings/guide/${guide.id}`; } }, h('span', { html: icon('book', 13) }), 'Start')
        )
      )
    );
  });
}

function otherOpenings(data) {
  const fullIds = new Set(data.openings.map((g) => g.id));
  const others = (data.others || []).filter((o) => !fullIds.has(o.id));
  if (!others.length) return null;
  return h('div', { class: 'stack-s' },
    h('div', { class: 'spread' },
      h('h3', {}, 'Other openings to know'),
      h('span', { class: 'tiny muted' }, 'You do not need deep theory for these.')
    ),
    h('div', { class: 'grid grid-2' },
      ...others.map((o) => {
        const sans = lineSans({ moves: o.moves || [] });
        return h('div', { class: 'card stack-s' },
          h('div', { class: 'spread' },
            h('h4', { class: 'card-title' }, o.name),
            h('span', { class: 'tag' }, o.for)
          ),
          h('div', { class: 'line-sans' }, sans.join(' ')),
          h('p', { class: 'tiny' }, h('strong', {}, 'Idea. '), o.idea),
          h('p', { class: 'tiny muted' }, h('strong', {}, 'Plan. '), o.plan)
        );
      })
    )
  );
}

function overview(ctx, data) {
  return h('div', { class: 'stack' },
    h('div', { class: 'stack-s' },
      h('p', { class: 'lead' }, 'Modern openings for White and Black. Read the article, step through the lines, then drill your moves from memory. Every line has a note on every move.'),
      h('span', { class: 'tiny muted' }, `${data.openings.filter((g) => g.read).length}/${data.openings.length} guides read`)
    ),
    h('div', { class: 'grid grid-2' }, ...openingCards(data)),
    otherOpenings(data)
  );
}

export default async function openingsView(ctx) {
  const data = await api.get('/api/library');
  const [mode, id] = ctx.params;

  if (mode === 'guide' && id) {
    const guide = data.openings.find((g) => g.id === id);
    if (!guide) return h('div', { class: 'empty' }, 'That guide does not exist.');
    return guidePage(ctx, { data, guide, base: 'openings', kind: 'opening' });
  }

  if ((mode === 'line' || mode === 'drill') && id) {
    const found = allLibraryLines(data).find((x) => x.line.id === id);
    if (!found) return h('div', { class: 'empty' }, 'That line does not exist.');
    const { line, guide, base } = found;
    if (mode === 'drill') {
      return drillView(ctx, { line, backHref: `${base}/guide/${guide.id}`, backLabel: `Back to ${guide.name}` });
    }
    const orientations = line.whiteMoves === false ? 'b' : 'w';
    return readerView({
      title: line.name,
      meta: `${guide.name} \u00b7 you play ${line.whiteMoves === false ? 'Black' : 'White'}`,
      intro: 'Press Forward or click a move. The note for each move appears here.',
      moves: line.moves,
      notes: line.notes,
      ideas: line.ideas,
      orientation: orientations,
      backHref: `${base}/guide/${guide.id}`,
      backLabel: `Back to ${guide.name}`,
      actions: [
        h('button', { class: 'btn small primary', type: 'button', onclick: () => { location.hash = `#/${base}/drill/${line.id}`; } }, 'Drill this line')
      ]
    });
  }

  return overview(ctx, data);
}
