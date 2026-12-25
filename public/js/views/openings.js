import { api } from '../api.js';
import { h, icon, toast, pct } from '../ui.js';
import { Board } from '../board.js';
import {
  startingPosition, applyMove, findMoveByUci, toSan, uciOf
} from '../chess/engine.js';

function lineSans(line) {
  const s = startingPosition();
  const out = [];
  for (const u of line.moves) {
    const m = findMoveByUci(s, u);
    if (!m) break;
    out.push(toSan(s, m));
    applyMove(s, m);
  }
  return out;
}

function stateAt(line, plies) {
  const s = startingPosition();
  let last = null;
  for (let i = 0; i < plies; i++) {
    const m = findMoveByUci(s, line.moves[i]);
    if (!m) break;
    applyMove(s, m);
    last = m;
  }
  return { state: s, lastMove: last };
}

function moveListEl(sans, cursor, onJump) {
  const nodes = [];
  if (!sans.length) return h('div', { class: 'moves' }, h('span', { class: 'empty-moves' }, 'No moves.'));
  for (let i = 0; i < sans.length; i += 2) {
    const num = h('span', { class: 'mv', style: { color: 'var(--dim)', cursor: 'default' } }, `${i / 2 + 1}.`);
    const white = h('span', {
      class: `mv${cursor === i + 1 ? ' cur' : ''}`,
      style: { cursor: 'pointer' },
      onclick: () => onJump(i + 1)
    }, sans[i]);
    const kids = [num, white];
    if (i + 1 < sans.length) {
      kids.push(h('span', {
        class: `mv${cursor === i + 2 ? ' cur' : ''}`,
        style: { cursor: 'pointer' },
        onclick: () => onJump(i + 2)
      }, sans[i + 1]));
    }
    nodes.push(...kids);
  }
  return h('div', { class: 'moves' }, ...nodes);
}

function noteFor(line, cursor) {
  if (cursor === 0) return 'Press Forward (or the arrow keys) to play through the line. The note for each move appears here.';
  const uci = line.moves[cursor - 1];
  return line.notes[uci] || (cursor % 2 === 0 ? 'Black continues with the plan.' : 'White continues with the plan.');
}

function courses(data) {
  return [data.london, data.caro].filter(Boolean);
}

function allLines(data) {
  return courses(data).flatMap((c) => c.lines || []);
}

function linesSection(ctx, course) {
  const side = course.side || 'White';
  return h('div', { class: 'stack-s' },
    h('div', { class: 'spread' },
      h('h2', {}, `Lines — ${course.name}`),
      h('span', { class: 'tiny muted mono' }, `You play ${side} · read a line, then drill it from memory`)
    ),
    h('div', { class: 'grid grid-2' },
      ...course.lines.map((line) => {
        const sans = lineSans(line);
        const p = line.progress || { completed: false, bestPly: 0, drills: 0 };
        const pPct = pct(p.bestPly, line.moves.length);
        return h('div', { class: `line-card${p.completed ? ' done' : ''} stack-s` },
          h('div', { class: 'spread' },
            h('div', { class: 'line-name' }, line.name),
            p.completed ? h('span', { class: 'tag red' }, 'Done') : h('span', { class: 'tag' }, 'Level ' + line.level)
          ),
          h('div', { class: 'line-sans' }, sans.join(' ')),
          h('div', { class: 'progress-track', style: { height: '8px' } }, h('span', { style: { width: `${pPct}%` } })),
          h('div', { class: 'spread' },
            h('span', { class: 'tiny muted mono' }, p.completed ? `Drilled ${p.drills}\u00d7` : p.bestPly ? `${p.bestPly}/${line.moves.length} plies` : 'Not started'),
            h('div', { class: 'row' },
              h('button', { class: 'btn small', type: 'button', onclick: () => ctx.navigate(`openings/line/${line.id}`) }, 'Read'),
              h('button', { class: 'btn small primary', type: 'button', onclick: () => ctx.navigate(`openings/drill/${line.id}`) }, 'Drill')
            )
          )
        );
      })
    )
  );
}

function courseCard(course) {
  return h('div', { class: 'card red stack-s' },
    h('div', { class: 'spread' },
      h('div', { class: 'kicker' }, course.name.toUpperCase()),
      h('span', { class: 'tag outline' }, `For ${course.side || 'White'}`)
    ),
    h('p', {}, course.summary),
    h('div', { class: 'callout' }, h('span', { class: 'upper tiny' }, `${course.whyLabel || 'Why this'}. `), course.why),
    h('div', { class: 'grid grid-2', style: { marginTop: '4px' } },
      h('div', {},
        h('div', { class: 'kicker', style: { marginBottom: '6px' } }, 'THE SETUP'),
        h('ul', { class: 'stack-s', style: { listStyle: 'square', paddingLeft: '18px' } },
          ...course.setup.map((s) => h('li', { class: 'tiny' }, s))
        )
      ),
      h('div', {},
        h('div', { class: 'kicker', style: { marginBottom: '6px' } }, 'CORE IDEAS'),
        h('ul', { class: 'stack-s', style: { listStyle: 'square', paddingLeft: '18px' } },
          ...course.coreIdeas.map((s) => h('li', { class: 'tiny' }, s))
        )
      )
    )
  );
}

function overview(ctx, data) {
  return h('div', { class: 'stack' },
    ...courses(data).flatMap((course) => [courseCard(course), linesSection(ctx, course)]),

    h('div', { class: 'stack-s' },
      h('h2', {}, 'Other openings'),
      h('p', { class: 'tiny muted' }, 'You do not need to memorise these to reach 1200. Know the idea, the first moves and the plan.'),
      h('div', { class: 'grid grid-2' },
        ...data.others.map((o) => {
          const s = startingPosition();
          const sans = [];
          for (const u of o.moves || []) {
            const m = findMoveByUci(s, u);
            if (!m) break;
            sans.push(toSan(s, m));
            applyMove(s, m);
          }
          return h('div', { class: 'card stack-s' },
            h('div', { class: 'spread' },
              h('h3', {}, o.name),
              h('span', { class: 'tag' }, o.for)
            ),
            h('div', { class: 'line-sans' }, sans.join(' ')),
            h('p', { class: 'tiny' }, h('strong', {}, 'Idea. '), o.idea),
            h('p', { class: 'tiny muted' }, h('strong', {}, 'Plan. '), o.plan)
          );
        })
      )
    )
  );
}

function lineView(ctx, data, lineId) {
  const line = allLines(data).find((l) => l.id === lineId);
  if (!line) return notFound();
  const sans = lineSans(line);
  const viewSide = line.whiteMoves === false ? 'b' : 'w';
  let cursor = 0;

  const boardWrap = h('div', { class: 'board-wrap' });
  const board = new Board(boardWrap, { orientation: viewSide });
  const noteEl = h('div', { class: 'note-box' });
  const movesHost = h('div');
  const trackEl = h('div', { class: 'progress-track', style: { height: '8px' } }, h('span'));
  const positionEl = h('span', { class: 'tiny mono muted' });
  const prevBtn = h('button', { class: 'btn small', type: 'button', onclick: () => jump(cursor - 1) }, '\u25C0 Back');
  const nextBtn = h('button', { class: 'btn small primary', type: 'button', onclick: () => jump(cursor + 1) }, 'Forward \u25B6');
  const startBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: () => jump(0) }, 'Start');
  const endBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: () => jump(line.moves.length) }, 'End');

  function jump(plies) {
    cursor = Math.max(0, Math.min(line.moves.length, plies));
    render();
  }

  function render() {
    const { state, lastMove } = stateAt(line, cursor);
    board.setState(state, { lastMove, interactive: false });
    noteEl.replaceChildren(
      cursor === 0
        ? noteFor(line, 0)
        : h('span', {},
          h('strong', { class: 'mono' }, `${cursor}. ${sans[cursor - 1]}`),
          ' \u2014 ',
          noteFor(line, cursor)
        )
    );
    movesHost.replaceChildren(moveListEl(sans, cursor, (p) => jump(p)));
    trackEl.firstChild.style.width = `${pct(cursor, line.moves.length)}%`;
    positionEl.textContent = `Ply ${cursor} / ${line.moves.length}`;
    prevBtn.disabled = cursor === 0;
    nextBtn.disabled = cursor >= line.moves.length;
    startBtn.disabled = cursor === 0;
    endBtn.disabled = cursor >= line.moves.length;
  }

  function onKey(e) {
    if (e.key === 'ArrowRight') jump(cursor + 1);
    else if (e.key === 'ArrowLeft') jump(cursor - 1);
  }
  window.addEventListener('keydown', onKey);

  render();

  const el = h('div', { class: 'stack' },
    h('div', { class: 'spread' },
      h('button', { class: 'btn small ghost', type: 'button', onclick: () => ctx.navigate('openings') }, h('span', { html: icon('back', 14) }), 'All lines'),
      h('button', { class: 'btn small primary', type: 'button', onclick: () => ctx.navigate(`openings/drill/${line.id}`) }, 'Drill this line')
    ),
    h('h2', {}, line.name),
    h('div', { class: 'game-layout' },
      h('div', { class: 'stack' }, boardWrap, h('div', { class: 'controls-row' }, startBtn, prevBtn, nextBtn, endBtn)),
      h('div', { class: 'stack' },
        h('div', { class: 'card stack-s' },
          h('div', { class: 'spread' }, h('div', { class: 'kicker' }, 'MOVES'), positionEl),
          trackEl,
          movesHost,
          noteEl
        ),
        h('div', { class: 'card stack-s' },
          h('div', { class: 'kicker' }, 'IDEAS IN THIS LINE'),
          h('ul', { class: 'stack-s', style: { listStyle: 'square', paddingLeft: '18px' } },
            ...line.ideas.map((t) => h('li', { class: 'tiny' }, t))
          )
        )
      )
    )
  );

  return {
    el,
    cleanup() {
      window.removeEventListener('keydown', onKey);
    }
  };
}

function drillView(ctx, data, lineId) {
  const line = allLines(data).find((l) => l.id === lineId);
  if (!line) return notFound();
  const sans = lineSans(line);
  const userColor = line.whiteMoves === false ? 'b' : 'w';

  let state = startingPosition();
  let step = 0;
  let lastMove = null;
  let bad = 0;
  let done = false;
  let saved = false;
  let timer = null;
  let hintMove = null;
  let message = 'Your move. Play the line from memory \u2014 the note explains the idea.';
  let destroyed = false;

  const boardWrap = h('div', { class: 'board-wrap' });
  const board = new Board(boardWrap, { orientation: userColor, onMove: onUserMove });
  const statusEl = h('div', { class: 'note-box' });
  const movesHost = h('div');
  const trackEl = h('div', { class: 'progress-track', style: { height: '8px' } }, h('span'));
  const hintBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: revealHint }, 'Hint');
  const againBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: reset }, h('span', { html: icon('refresh', 14) }), 'Drill again');

  function saveProgress(plies, completed) {
    api.post('/api/openings/progress', { lineId: line.id, bestPly: plies, completed, drill: completed })
      .then(() => ctx.reload())
      .catch(() => {});
  }

  function status() {
    if (done) return 'Line complete. Press "Drill again" to repeat it, or open another line.';
    if (state.turn !== userColor || timer) return 'Opponent replies...';
    return message;
  }

  function render() {
    if (destroyed) return;
    board.setState(state, {
      lastMove,
      hint: hintMove,
      interactive: !done && !timer && state.turn === userColor
    });
    const parts = [];
    if (step > 0) {
      parts.push(
        h('div', { class: 'tiny mono muted' }, `${step}. ${sans[step - 1]}`),
        h('div', { style: { marginTop: '4px' } }, line.notes[line.moves[step - 1]] || 'Move played.')
      );
    }
    if (done) {
      parts.push(h('p', { class: 'tiny', style: { marginTop: '6px' } }, status()));
    } else if (step === 0 || state.turn === userColor) {
      parts.push(h('p', { class: 'tiny', style: { marginTop: '6px', color: 'var(--ink)' } }, status()));
    } else {
      parts.push(h('p', { class: 'tiny muted', style: { marginTop: '6px' } }, 'Opponent replies...'));
    }
    statusEl.replaceChildren(...parts);
    statusEl.classList.toggle('ok', done);
    movesHost.replaceChildren(moveListEl(sans, step, () => {}));
    trackEl.firstChild.style.width = `${pct(step, line.moves.length)}%`;
    hintBtn.disabled = done || state.turn !== userColor;
    againBtn.disabled = !done && step === 0;
  }

  function revealHint() {
    if (done || state.turn !== userColor) return;
    const m = findMoveByUci(state, line.moves[step]);
    if (!m) return;
    hintMove = m;
    message = `Hint: ${toSan(state, m)} \u2014 ${line.notes[line.moves[step]] || 'that is the move.'}`;
    bad = 2;
    render();
  }

  function finish() {
    done = true;
    timer = null;
    if (!saved) {
      saved = true;
      saveProgress(step, true);
      toast('Line complete.');
    }
    render();
  }

  function opponentTurn() {
    if (step >= line.moves.length) {
      finish();
      return;
    }
    if (state.turn === userColor) {
      message = 'Your move.';
      render();
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      if (destroyed) return;
      const m = findMoveByUci(state, line.moves[step]);
      if (!m) {
        finish();
        return;
      }
      applyMove(state, m);
      lastMove = m;
      step++;
      saveProgress(step, false);
      if (step >= line.moves.length) finish();
      else {
        message = 'Your move.';
        bad = 0;
        hintMove = null;
        render();
        if (state.turn !== userColor) opponentTurn();
      }
    }, 480);
    render();
  }

  function onUserMove(move) {
    if (done || timer || state.turn !== userColor) return;
    const expected = line.moves[step];
    if (uciOf(move) !== expected) {
      bad++;
      board.flashBad();
      const exp = findMoveByUci(state, expected);
      if (bad >= 2 && exp) {
        hintMove = exp;
        message = `Hint: ${toSan(state, exp)} \u2014 ${line.notes[expected] || 'that is the move.'}`;
      } else {
        message = 'Not the line. Look at the position it is trying to build and try again.';
      }
      render();
      return;
    }
    applyMove(state, move);
    lastMove = move;
    step++;
    bad = 0;
    hintMove = null;
    saveProgress(step, false);
    if (step >= line.moves.length) {
      finish();
      return;
    }
    opponentTurn();
  }

  function reset() {
    clearTimeout(timer);
    timer = null;
    destroyed = false;
    state = startingPosition();
    step = 0;
    lastMove = null;
    bad = 0;
    done = false;
    saved = false;
    hintMove = null;
    message = 'Your move. Play the line from memory \u2014 the note explains the idea.';
    render();
    if (state.turn !== userColor) opponentTurn();
  }

  render();
  // A Black course line starts with White's move: play it so it is Black to move.
  if (state.turn !== userColor) opponentTurn();

  const el = h('div', { class: 'stack' },
    h('div', { class: 'spread' },
      h('button', { class: 'btn small ghost', type: 'button', onclick: () => ctx.navigate(`openings/line/${line.id}`) }, h('span', { html: icon('back', 14) }), 'Read the line'),
      h('button', { class: 'btn small ghost', type: 'button', onclick: () => ctx.navigate('openings') }, 'All lines')
    ),
    h('h2', {}, 'Drill \u2014 ' + line.name),
    h('div', { class: 'game-layout' },
      h('div', { class: 'stack' }, boardWrap, h('div', { class: 'controls-row' }, hintBtn, againBtn)),
      h('div', { class: 'stack' },
        h('div', { class: 'card stack-s' },
          h('div', { class: 'kicker' }, 'THE LINE'),
          trackEl,
          movesHost,
          statusEl
        ),
        h('div', { class: 'card stack-s' },
          h('div', { class: 'kicker' }, 'HOW TO DRILL'),
          h('p', { class: 'tiny muted' }, `You play ${userColor === 'b' ? 'Black' : 'White'}. ${userColor === 'b' ? 'White' : 'Black'} answers automatically. Play each ${userColor === 'b' ? 'Black' : 'White'} move from memory; after one miss you get the note as a hint, after two you get the move. Finish the line once to mark it done.`)
        )
      )
    )
  );

  return {
    el,
    cleanup() {
      destroyed = true;
      clearTimeout(timer);
      timer = null;
    }
  };
}

function notFound() {
  return h('div', { class: 'stack' },
    h('div', { class: 'empty' }, 'That line does not exist.'),
    h('a', { class: 'btn small', href: '#/openings' }, 'Back to Openings')
  );
}

export default async function openingsView(ctx) {
  const data = await api.get('/api/openings');
  const [mode, lineId] = ctx.params;
  if (mode === 'line' && lineId) return lineView(ctx, data, lineId);
  if (mode === 'drill' && lineId) return drillView(ctx, data, lineId);
  return overview(ctx, data);
}
