import { api } from '../api.js';
import { h, pct, toast } from '../ui.js';

export default async function planView(ctx) {
  const data = await api.get('/api/plan');
  const checked = { ...data.checked };

  function phaseCard(phase) {
    const doneCount = () => phase.items.filter((i) => checked[i.id]).length;
    const bar = h('div', { class: 'progress-track' }, h('span', { style: { width: `${pct(doneCount(), phase.items.length)}%` } }));
    const countEl = h('span', { class: 'tiny mono muted' }, `${doneCount()}/${phase.items.length}`);
    const list = h('div', { class: 'stack-s' });

    phase.items.forEach((item) => {
      const btn = h('button', {
        type: 'button',
        class: `check-item${checked[item.id] ? ' on' : ''}`,
        'aria-pressed': checked[item.id] ? 'true' : 'false'
      },
        h('span', { class: 'check-box' }, checked[item.id] ? '\u00d7' : ''),
        h('span', { class: 'check-text' }, item.text)
      );
      btn.addEventListener('click', async () => {
        const next = !checked[item.id];
        checked[item.id] = next;
        btn.classList.toggle('on', next);
        btn.setAttribute('aria-pressed', next ? 'true' : 'false');
        btn.firstChild.textContent = next ? '\u00d7' : '';
        bar.firstChild.style.width = `${pct(doneCount(), phase.items.length)}%`;
        countEl.textContent = `${doneCount()}/${phase.items.length}`;
        try {
          await api.post('/api/plan/toggle', { id: item.id, checked: next });
          await ctx.reload().catch(() => {});
        } catch (e) {
          checked[item.id] = !next;
          toast('Could not save: ' + e.message);
          btn.classList.toggle('on', !next);
          btn.firstChild.textContent = !next ? '\u00d7' : '';
        }
      });
      list.append(btn);
    });

    return h('div', { class: 'card stack-s' },
      h('div', { class: 'phase-head' },
        h('span', { class: 'range' }, phase.range),
        h('h2', {}, phase.title),
        h('span', { class: 'spacer' }),
        countEl
      ),
      h('p', { class: 'tiny muted' }, phase.summary),
      bar,
      list
    );
  }

  return h('div', { class: 'stack' },
    h('div', { class: 'card red stack-s' },
      h('div', { class: 'kicker' }, 'THE PLAN'),
      h('h2', {}, data.title),
      h('p', {}, data.intro),
      h('ul', { class: 'stack-s', style: { listStyle: 'square', paddingLeft: '18px' } },
        ...data.rules.map((r) => h('li', { class: 'tiny' }, r))
      )
    ),
    ...data.phases.map(phaseCard),
    h('div', { class: 'card stack-s' },
      h('div', { class: 'kicker' }, 'WEEKLY ROUTINE'),
      h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'When'), h('th', {}, 'What'))),
        h('tbody', {},
          ...data.routine.map((r) => h('tr', {}, h('td', { class: 'num' }, r.when), h('td', {}, r.what)))
        )
      )
    ),
    h('div', { class: 'card stack-s' },
      h('div', { class: 'kicker' }, 'FREE RESOURCES'),
      h('div', { class: 'stack-s' },
        ...data.resources.map((r) =>
          h('div', { class: 'row', style: { alignItems: 'flex-start', gap: '12px' } },
            h('span', { class: 'tag outline' }, 'FREE'),
            h('div', {},
              h('div', {},
                r.where.startsWith('http')
                  ? h('a', { href: r.where, target: '_blank', rel: 'noopener', class: 'red mono' }, r.name)
                  : h('strong', {}, r.name),
                r.where.startsWith('http') ? null : h('span', { class: 'tiny mono muted' }, ` \u00b7 ${r.where}`)
              ),
              h('div', { class: 'tiny muted' }, r.why)
            )
          )
        )
      )
    )
  );
}
