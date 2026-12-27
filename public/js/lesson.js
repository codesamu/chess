// Shared lesson pieces: the step-through board reader, the line drill, the guide
// article page and the annotated real-game page. Openings, Counters and Real games
// all use these so the reading experience is the same everywhere.
import { h, icon, toast, pct } from './ui.js';
import { api } from './api.js';
import { Board } from './board.js';
import { playerBar } from './material.js';
import { playSfx, soundFor } from './sound.js';
import { startingPosition, applyMove, findMoveByUci, toSan, uciOf } from './chess/engine.js';

export function lineSans(line) {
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

export function stateAt(moves, plies) {
  const s = startingPosition();
  let last = null;
  for (let i = 0; i < plies; i++) {
    const m = findMoveByUci(s, moves[i]);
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
    nodes.push(h('span', { class: 'mv n' }, `${i / 2 + 1}.`));
    nodes.push(h('span', {
      class: `mv${cursor === i + 1 ? ' cur' : ''}`,
      onclick: () => onJump(i + 1)
    }, sans[i]));
    if (i + 1 < sans.length) {
      nodes.push(h('span', {
        class: `mv${cursor === i + 2 ? ' cur' : ''}`,
        onclick: () => onJump(i + 2)
      }, sans[i + 1]));
    }
  }
  return h('div', { class: 'moves' }, ...nodes);
}

// All lines in the library, each tagged with its guide and route base.
export function allLibraryLines(data) {
  const out = [];
  for (const guide of data.openings || []) for (const line of guide.lines || []) out.push({ line, guide, base: 'openings' });
  for (const guide of data.counters || []) for (const line of guide.lines || []) out.push({ line, guide, base: 'counters' });
  for (const guide of data.traps || []) for (const line of guide.lines || []) out.push({ line, guide, base: 'traps' });
  return out;
}

// ── the reader: any list of moves with notes, on a board ─────────
export function readerView({
  title, meta, intro, moves, notes, ideas, ideasTitle = 'WHAT TO REMEMBER',
  orientation = 'w', backHref, backLabel, actions = []
}) {
  const sans = lineSans({ moves });
  let cursor = 0;

  const boardWrap = h('div', { class: 'board-wrap' });
  const board = new Board(boardWrap, { orientation });
  const topBar = playerBar();
  const bottomBar = playerBar();
  const boardCol = h('div', { class: 'board-col' }, topBar.el, boardWrap, bottomBar.el);
  const bottomColor = orientation === 'b' ? 'b' : 'w';
  const topColor = bottomColor === 'w' ? 'b' : 'w';
  const colorName = (c) => (c === 'w' ? 'White' : 'Black');
  const noteEl = h('div', { class: 'note-box' });
  const movesHost = h('div');
  const trackEl = h('div', { class: 'progress-track', style: { height: '6px' } }, h('span'));
  const positionEl = h('span', { class: 'tiny mono muted' });
  const prevBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: () => jump(cursor - 1) }, '\u25C0 Back');
  const nextBtn = h('button', { class: 'btn small primary', type: 'button', onclick: () => jump(cursor + 1) }, 'Forward \u25B6');
  const startBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: () => jump(0) }, 'Start');
  const endBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: () => jump(moves.length) }, 'End');

  function jump(plies) {
    cursor = Math.max(0, Math.min(moves.length, plies));
    render();
  }

  function noteText() {
    if (cursor === 0) return intro || 'Press Forward or click a move to step through. The note for each move appears here.';
    const uci = moves[cursor - 1];
    return (notes && notes[uci]) || 'The game continues.';
  }

  function render() {
    const { state, lastMove } = stateAt(moves, cursor);
    board.setState(state, { lastMove, interactive: false });
    bottomBar.set({ state, color: bottomColor, name: colorName(bottomColor) });
    topBar.set({ state, color: topColor, name: colorName(topColor) });
    noteEl.replaceChildren(
      cursor === 0
        ? noteText()
        : h('span', {}, h('strong', { class: 'mono' }, `${cursor}. ${sans[cursor - 1]}`), ' \u2014 ', noteText())
    );
    movesHost.replaceChildren(moveListEl(sans, cursor, (p) => jump(p)));
    trackEl.firstChild.style.width = `${pct(cursor, moves.length)}%`;
    positionEl.textContent = `Move ${cursor} / ${moves.length}`;
    prevBtn.disabled = cursor === 0;
    nextBtn.disabled = cursor >= moves.length;
    startBtn.disabled = cursor === 0;
    endBtn.disabled = cursor >= moves.length;
  }

  function onKey(e) {
    if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.key === 'ArrowRight') jump(cursor + 1);
    else if (e.key === 'ArrowLeft') jump(cursor - 1);
  }
  window.addEventListener('keydown', onKey);
  render();

  const el = h('div', { class: 'stack' },
    h('div', { class: 'spread' },
      h('button', { class: 'btn small ghost', type: 'button', onclick: () => { location.hash = `#/${backHref || 'openings'}`; } },
        h('span', { html: icon('back', 14) }), backLabel || 'Back'),
      h('div', { class: 'row' }, ...actions)
    ),
    h('div', { class: 'stack-s' },
      h('h2', {}, title),
      meta ? h('div', { class: 'tiny muted' }, meta) : null
    ),
    h('div', { class: 'game-layout' },
      h('div', { class: 'stack' },
        boardCol,
        h('div', { class: 'controls-row' }, startBtn, prevBtn, nextBtn, endBtn)
      ),
      h('div', { class: 'stack' },
        h('div', { class: 'card stack-s' },
          h('div', { class: 'spread' }, h('div', { class: 'kicker' }, 'MOVES'), positionEl),
          trackEl,
          movesHost,
          noteEl
        ),
        ideas && ideas.length
          ? h('div', { class: 'card stack-s' },
            h('div', { class: 'kicker' }, ideasTitle),
            h('ul', { class: 'bullets' }, ...ideas.map((t) => h('li', {}, t)))
          )
          : null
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

// ── the drill: play your side of a line from memory ─────────────
export function drillView(ctx, { line, backHref, backLabel }) {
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
  const topBar = playerBar();
  const bottomBar = playerBar();
  const boardCol = h('div', { class: 'board-col' }, topBar.el, boardWrap, bottomBar.el);
  const statusEl = h('div', { class: 'note-box' });
  const movesHost = h('div');
  const trackEl = h('div', { class: 'progress-track', style: { height: '6px' } }, h('span'));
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
    bottomBar.set({ state, color: userColor, name: 'You', sub: userColor === 'w' ? 'White' : 'Black' });
    topBar.set({ state, color: userColor === 'w' ? 'b' : 'w', name: 'Opponent', sub: userColor === 'w' ? 'Black' : 'White' });
    const parts = [];
    if (step > 0) {
      parts.push(
        h('div', { class: 'tiny mono muted' }, `${step}. ${sans[step - 1]}`),
        h('div', { style: { marginTop: '4px' } }, line.notes[line.moves[step - 1]] || 'Move played.')
      );
    }
    if (done) parts.push(h('p', { class: 'tiny', style: { marginTop: '6px' } }, status()));
    else if (step === 0 || state.turn === userColor) parts.push(h('p', { class: 'tiny', style: { marginTop: '6px' } }, status()));
    else parts.push(h('p', { class: 'tiny muted', style: { marginTop: '6px' } }, 'Opponent replies...'));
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
      playSfx(soundFor(state, m));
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
  if (state.turn !== userColor) opponentTurn();

  const el = h('div', { class: 'stack' },
    h('div', { class: 'spread' },
      h('button', { class: 'btn small ghost', type: 'button', onclick: () => { location.hash = `#/${backHref}`; } },
        h('span', { html: icon('back', 14) }), backLabel),
      h('button', { class: 'btn small ghost', type: 'button', onclick: () => { location.hash = `#/${backHref.split('/')[0]}`; } }, 'All guides')
    ),
    h('h2', {}, 'Drill \u2014 ' + line.name),
    h('div', { class: 'game-layout' },
      h('div', { class: 'stack' }, boardCol, h('div', { class: 'controls-row' }, hintBtn, againBtn)),
      h('div', { class: 'stack' },
        h('div', { class: 'card stack-s' },
          h('div', { class: 'kicker' }, 'THE LINE'),
          trackEl,
          movesHost,
          statusEl
        ),
        h('div', { class: 'card stack-s' },
          h('div', { class: 'kicker' }, 'HOW TO DRILL'),
          h('p', { class: 'tiny muted' }, `You play ${userColor === 'b' ? 'Black' : 'White'}. ${userColor === 'b' ? 'White' : 'Black'} answers automatically. Play each ${userColor === 'b' ? 'Black' : 'White'} move from memory; after two misses you get the move. Finish the line once to mark it done.`)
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

// ── guide article page (opening or counter) ─────────────────────
export function guidePage(ctx, { data, guide, base, kind }) {
  const isCounter = kind === 'counter';
  const isTrap = kind === 'trap';
  const backLabel = isCounter ? 'All counters' : isTrap ? 'All traps' : 'All openings';
  const lines = guide.lines || [];
  const readBtn = h('button', {
    class: `btn small ${guide.read ? 'ghost' : 'primary'}`,
    type: 'button'
  }, guide.read ? 'Read \u2713' : 'Mark as read');

  readBtn.addEventListener('click', async () => {
    const next = !guide.read;
    try {
      await api.post('/api/library/read', { id: guide.id, read: next });
      guide.read = next;
      readBtn.className = `btn small ${next ? 'ghost' : 'primary'}`;
      readBtn.textContent = next ? 'Read \u2713' : 'Mark as read';
      toast(next ? 'Marked as read.' : 'Marked as unread.');
      await ctx.reload().catch(() => {});
    } catch (e) {
      if (e.message !== 'unauthorized') toast('Could not save: ' + e.message);
    }
  });

  const lineCards = lines.map((line) => {
    const sans = lineSans(line);
    const p = line.progress || { completed: false, bestPly: 0, drills: 0 };
    return h('div', { class: `line-card${p.completed ? ' done' : ''} stack-s` },
      h('div', { class: 'spread' },
        h('div', { class: 'line-name' }, line.name),
        p.completed ? h('span', { class: 'tag accent' }, 'Drilled') : h('span', { class: 'tag' }, 'Level ' + line.level)
      ),
      h('div', { class: 'line-sans' }, sans.join(' ')),
      h('div', { class: 'spread' },
        h('span', { class: 'tiny muted' }, p.completed ? `Drilled ${p.drills}\u00d7` : p.bestPly ? `Best: ${p.bestPly}/${line.moves.length} plies` : 'Not drilled yet'),
        h('div', { class: 'row' },
          h('button', { class: 'btn small', type: 'button', onclick: () => { location.hash = `#/${base}/line/${line.id}`; } }, 'Read line'),
          h('button', { class: 'btn small primary', type: 'button', onclick: () => { location.hash = `#/${base}/drill/${line.id}`; } }, 'Drill')
        )
      )
    );
  });

  const relatedGames = (guide.gameIds || [])
    .map((id) => (data.games || []).find((g) => g.id === id))
    .filter(Boolean);

  const keyPoints = isCounter ? (guide.plan || []) : (guide.coreIdeas || []);

  return h('div', { class: 'stack' },
    h('div', { class: 'spread' },
      h('button', { class: 'btn small ghost', type: 'button', onclick: () => { location.hash = `#/${base}`; } },
        h('span', { html: icon('back', 14) }), backLabel),
      h('div', { class: 'row' }, readBtn)
    ),
    h('div', { class: 'stack-s' },
      h('div', { class: 'row' },
        h('span', { class: 'tag accent' }, `${guide.side}${isCounter ? ' · counter' : isTrap ? ' · trap' : ''}`),
        guide.tag ? h('span', { class: 'tag' }, guide.tag) : null
      ),
      h('h2', {}, guide.name),
      h('p', { class: 'lead' }, guide.summary)
    ),
    h('div', { class: 'card stack-s' },
      h('div', { class: 'kicker' }, isCounter ? 'THE PLAN' : 'WHY PLAY IT'),
      isCounter
        ? h('ul', { class: 'bullets' }, ...(guide.plan || []).map((t) => h('li', {}, t)))
        : h('p', {}, guide.why || guide.summary)
    ),
    !isCounter && (guide.setup || []).length
      ? h('div', { class: 'card stack-s' },
        h('div', { class: 'kicker' }, 'THE SETUP'),
        h('ul', { class: 'bullets' }, ...guide.setup.map((t) => h('li', {}, t)))
      )
      : null,
    keyPoints.length && !isCounter
      ? h('div', { class: 'card stack-s' },
        h('div', { class: 'kicker' }, 'CORE IDEAS'),
        h('ul', { class: 'bullets' }, ...keyPoints.map((t) => h('li', {}, t)))
      )
      : null,
    h('div', { class: 'stack-s' },
      h('div', { class: 'spread' },
        h('h3', {}, isCounter ? 'The lines' : 'Lines to learn'),
        h('span', { class: 'tiny muted' }, 'Read a line, then drill it from memory')
      ),
      h('div', { class: 'grid grid-2' }, ...lineCards)
    ),
    relatedGames.length
      ? h('div', { class: 'stack-s' },
        h('h3', {}, 'See it in a real game'),
        h('div', { class: 'grid grid-2' },
          ...relatedGames.map((g) =>
            h('button', { class: 'game-card', type: 'button', onclick: () => { location.hash = `#/games/${g.id}`; } },
              h('div', { class: 'spread' },
                h('span', { class: 'kicker' }, `${g.year} · ${g.result}`),
                g.studied ? h('span', { class: 'tag accent' }, 'Studied') : null
              ),
              h('div', { class: 'game-card-title' }, g.name),
              h('div', { class: 'tiny muted' }, `${g.white} vs ${g.black} \u00b7 ${g.event}`)
            )
          )
        )
      )
      : null
  );
}
