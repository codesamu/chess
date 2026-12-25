import { api } from '../api.js';
import { h, icon, toast } from '../ui.js';
import { Board } from '../board.js';
import {
  parseFen, applyMove, findMoveByUci, toSan, uciOf
} from '../chess/engine.js';

export default async function tacticsView(ctx) {
  const data = await api.get('/api/puzzles');
  const all = data.puzzles;
  const themes = data.themes;

  let themeFilter = null;
  let list = all.slice();
  let index = 0;
  let puzzle = null;
  let state = null;
  let solverColor = 'w';
  let step = 0;
  let lastMove = null;
  let wrongTries = 0;
  let solved = null;
  let busy = false;
  let revealing = false;
  let timer = null;
  let hintMove = null;
  let message = '';
  let destroyed = false;

  const boardWrap = h('div', { class: 'board-wrap' });
  const board = new Board(boardWrap, { orientation: 'w', onMove: onUserMove });
  const noPuzzleEl = h('div', { class: 'empty', style: { display: 'none' } }, 'No puzzles for this theme.');
  boardWrap.append(noPuzzleEl);
  const statusEl = h('div', { class: 'note-box' });
  const titleEl = h('div', { class: 'spread' });
  const feedbackEl = h('div', { class: 'stack-s' });
  const chipsEl = h('div', { class: 'row' });
  const hintBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: showHint }, 'Hint');
  const skipBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: skip }, 'Show solution');
  const nextBtn = h('button', { class: 'btn small primary', type: 'button', onclick: nextPuzzle }, h('span', { html: icon('forward', 14) }), 'Next puzzle');

  function filtered() {
    return themeFilter ? all.filter((p) => p.themes.includes(themeFilter)) : all.slice();
  }

  function counts() {
    const t = Date.now();
    const solvedCount = all.filter((p) => p.progress && p.progress.solved > 0).length;
    const due = list.filter((p) => p.progress && p.progress.seen > 0 && p.progress.due <= t).length;
    return { solvedCount, due };
  }

  function solutionSan(p) {
    const s = parseFen(p.fen);
    const out = [];
    for (const u of p.solution) {
      const m = findMoveByUci(s, u);
      if (!m) break;
      out.push(toSan(s, m));
      applyMove(s, m);
    }
    return out;
  }

  function themeName(id) {
    return (themes.find((t) => t.id === id) || { name: id }).name;
  }

  function loadPuzzle() {
    clearTimeout(timer);
    timer = null;
    puzzle = list[index] || null;
    wrongTries = 0;
    solved = null;
    busy = false;
    revealing = false;
    step = 0;
    lastMove = null;
    hintMove = null;
    if (!puzzle) {
      state = null;
      message = '';
      render();
      return;
    }
    state = parseFen(puzzle.fen);
    solverColor = state.turn;
    board.setOrientation(solverColor);
    message = `Find the best move for ${solverColor === 'w' ? 'White' : 'Black'}.`;
    render();
  }

  function finish(ok) {
    solved = ok;
    busy = false;
    revealing = false;
    render();
    api.post('/api/puzzles/attempt', { id: puzzle.id, correct: ok })
      .then(async (res) => {
        if (destroyed) return;
        puzzle.progress = {
          ...(puzzle.progress || {}),
          seen: res.progress.seen,
          solved: res.progress.solved,
          due: res.progress.due,
          streak: res.progress.streak,
          lastResult: res.progress.lastResult
        };
        ctx.app.rating = res.rating;
        await ctx.reload().catch(() => {});
        if (res.firstSolve) toast(`First solve \u2014 rating estimate: ${res.rating.value}`);
        render();
      })
      .catch((e) => {
        if (e.message !== 'unauthorized') toast('Could not save: ' + e.message);
      });
  }

  function replyThenContinue() {
    busy = true;
    message = 'Correct. Opponent replies...';
    render();
    timer = setTimeout(() => {
      timer = null;
      if (destroyed || !puzzle || solved !== null) return;
      const rep = findMoveByUci(state, puzzle.solution[step]);
      if (!rep) {
        finish(true);
        return;
      }
      applyMove(state, rep);
      lastMove = rep;
      step++;
      busy = false;
      if (step >= puzzle.solution.length) {
        finish(true);
        return;
      }
      message = 'Correct. Keep going \u2014 finish it.';
      render();
    }, 520);
  }

  function onUserMove(move) {
    if (!puzzle || busy || revealing || solved !== null) return;
    const expected = puzzle.solution[step];
    if (uciOf(move) !== expected) {
      wrongTries++;
      board.flashBad();
      const exp = findMoveByUci(state, expected);
      if (wrongTries >= 2 && exp) {
        hintMove = exp;
        message = `Hint: ${toSan(state, exp)} \u2014 ${puzzle.idea}`;
      } else {
        message = 'Not the move. Look for checks, captures and threats. Try again.';
      }
      render();
      return;
    }
    applyMove(state, move);
    lastMove = move;
    step++;
    wrongTries = 0;
    hintMove = null;
    render();
    if (step >= puzzle.solution.length) {
      finish(true);
      return;
    }
    replyThenContinue();
  }

  function showHint() {
    if (!puzzle || busy || revealing || solved !== null) return;
    const exp = findMoveByUci(state, puzzle.solution[step]);
    if (!exp) return;
    hintMove = exp;
    message = `Hint: ${toSan(state, exp)} \u2014 ${puzzle.idea}`;
    render();
  }

  function autoPlay() {
    if (!puzzle || solved !== null) return;
    if (step >= puzzle.solution.length) {
      finish(false);
      return;
    }
    const m = findMoveByUci(state, puzzle.solution[step]);
    if (!m) {
      finish(false);
      return;
    }
    applyMove(state, m);
    lastMove = m;
    step++;
    render();
    if (step >= puzzle.solution.length) {
      finish(false);
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      if (!destroyed) autoPlay();
    }, 420);
  }

  function skip() {
    if (!puzzle || solved !== null || busy || revealing) return;
    clearTimeout(timer);
    timer = null;
    revealing = true;
    message = 'Here is the solution.';
    autoPlay();
  }

  function nextPuzzle() {
    if (!list.length) return;
    index = (index + 1) % list.length;
    loadPuzzle();
  }

  function selectTheme(id) {
    themeFilter = themeFilter === id ? null : id;
    list = filtered();
    index = 0;
    loadPuzzle();
  }

  function renderChips() {
    chipsEl.replaceChildren(
      h('button', {
        type: 'button',
        class: `chip${themeFilter === null ? ' active' : ''}`,
        onclick: () => selectTheme(null)
      }, `All ${all.length}`),
      ...themes.map((th) => {
        const n = all.filter((p) => p.themes.includes(th.id)).length;
        if (!n) return null;
        return h('button', {
          type: 'button',
          class: `chip${themeFilter === th.id ? ' active' : ''}`,
          onclick: () => selectTheme(th.id)
        }, `${th.name} ${n}`);
      })
    );
  }

  function render() {
    if (destroyed) return;
    renderChips();

    if (!puzzle) {
      board.el.style.display = 'none';
      noPuzzleEl.style.display = '';
      titleEl.replaceChildren();
      statusEl.textContent = '';
      feedbackEl.replaceChildren();
      hintBtn.disabled = true;
      skipBtn.disabled = true;
      nextBtn.disabled = true;
      queueLabel.textContent = '0 / 0';
      return;
    }
    board.el.style.display = '';
    noPuzzleEl.style.display = 'none';

    const active = !busy && !revealing && solved === null;
    board.setState(state, { lastMove, hint: hintMove, interactive: active });

    titleEl.replaceChildren(
      h('h3', {}, puzzle.title),
      h('div', { class: 'row' },
        ...puzzle.themes.map((t) => h('span', { class: 'tag' }, themeName(t))),
        h('span', { class: 'tag red' }, 'Level ' + puzzle.difficulty)
      )
    );

    if (solved === true) statusEl.textContent = 'Solved. Read why it works, then take the next puzzle.';
    else if (solved === false) statusEl.textContent = 'Solution shown. Read why it works, then take the next puzzle.';
    else if (busy || revealing) statusEl.textContent = message;
    else statusEl.textContent = `Your move \u2014 find the best move for ${solverColor === 'w' ? 'White' : 'Black'}.`;
    statusEl.classList.toggle('ok', solved === true);

    if (solved !== null) {
      const parts = [];
      if (solved === false) parts.push(h('div', { class: 'tiny mono muted' }, `Solution: ${solutionSan(puzzle).join(' ')}`));
      parts.push(
        h('div', { class: 'callout tiny' }, h('strong', {}, 'Idea. '), puzzle.idea),
        h('p', { class: 'tiny' }, puzzle.explanation)
      );
      feedbackEl.replaceChildren(...parts);
    } else if (active && message) {
      feedbackEl.replaceChildren(h('div', { class: 'callout tiny' }, message));
    } else {
      feedbackEl.replaceChildren();
    }

    hintBtn.disabled = !active;
    skipBtn.disabled = !active;

    const c = counts();
    nextBtn.disabled = !puzzle;
    queueLabel.textContent = `${index + 1} / ${list.length} \u00b7 solved ${c.solvedCount}/${all.length}`;
  }

  const queueLabel = h('span', { class: 'tiny mono muted' });

  const el = h('div', { class: 'game-layout' },
    h('div', { class: 'stack' },
      boardWrap,
      statusEl
    ),
    h('div', { class: 'stack' },
      h('div', { class: 'card stack-s' },
        h('div', { class: 'kicker' }, 'PUZZLE'),
        titleEl,
        h('div', { class: 'spread' },
          queueLabel,
          h('div', { class: 'controls-row' }, hintBtn, skipBtn, nextBtn)
        ),
        feedbackEl
      ),
      h('div', { class: 'card stack-s' },
        h('div', { class: 'kicker' }, 'THEMES'),
        chipsEl,
        h('p', { class: 'tiny muted' }, 'Click a theme to filter. Solved puzzles come back later for review; missed ones come back in 10 minutes.')
      ),
      h('div', { class: 'card stack-s' },
        h('div', { class: 'kicker' }, 'WHAT TO LOOK FOR'),
        h('div', { class: 'theme-list' },
          ...themes.map((th) =>
            h('div', { class: 'theme-row' },
              h('h4', {}, th.name),
              h('p', {}, th.def)
            )
          )
        )
      )
    )
  );

  loadPuzzle();

  return {
    el,
    cleanup() {
      destroyed = true;
      clearTimeout(timer);
      timer = null;
    }
  };
}
