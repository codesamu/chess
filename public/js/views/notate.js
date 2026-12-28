// Notate: a free board for writing down a game played on a real board. Any
// piece of either colour can be moved, in the order the game was played. No
// engine runs here: no eval bar, no best moves, no mate hints. When the game
// is done, the moves go to the shared Stockfish review stage.

import { h, icon, toast } from '../ui.js';
import { Board } from '../board.js';
import {
  startingPosition, cloneState, applyMove, toSan, gameStatus, pieceColor
} from '../chess/engine.js';
import { formatMoves } from '../chess/pgn.js';
import { playerBar } from '../material.js';
import reviewView from './review.js';

export default async function notateView(ctx) {
  let state = startingPosition();
  let past = []; // snapshots for Undo: { state, lastMove }
  let history = []; // [{ san, color }]
  let lastMove = null;
  let destroyed = false;
  let mode = 'notate'; // 'notate' | 'review'
  let reviewCleanup = null;
  let reviewGen = 0;

  const boardWrap = h('div', { class: 'board-wrap' });
  const board = new Board(boardWrap, { onMove, orientation: 'w' });
  const topBar = playerBar();
  const bottomBar = playerBar();
  const boardCol = h('div', { class: 'board-col' }, topBar.el, boardWrap, bottomBar.el);

  const statusEl = h('div', { class: 'note-box slim' });
  const movesEl = h('div', { class: 'moves' });

  const resetBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: reset },
    h('span', { html: icon('refresh', 14) }), 'Reset');
  const undoBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: undo }, 'Undo');
  const reviewBtn = h('button', { class: 'btn primary', type: 'button', onclick: startReview },
    h('span', { html: icon('target', 15) }), 'Review with Stockfish');
  const flipBtn = h('button', {
    class: 'btn small ghost flip-btn', type: 'button', onclick: flip,
    title: 'Rotate the board: put Black at the bottom', 'aria-label': 'Flip board, Black at the bottom'
  }, h('span', { html: icon('flip', 14) }), 'Flip');
  // Keep the flip button with the board, so it is in view while looking at it.
  bottomBar.el.querySelector('.player-head').append(flipBtn);

  function sideName(c) {
    return c === 'w' ? 'White' : 'Black';
  }

  function statusText() {
    const st = gameStatus(state);
    if (st.over) {
      if (st.result === 'draw') return `Draw \u2014 ${st.reason}.`;
      return `Checkmate \u2014 ${sideName(st.result)} wins.`;
    }
    return `${sideName(state.turn)} to move.${st.check ? ' Check.' : ''}`;
  }

  function updatePlayers() {
    const bottom = board.orientation;
    const topSide = bottom === 'w' ? 'b' : 'w';
    bottomBar.set({ state, color: bottom, name: sideName(bottom), sub: state.turn === bottom ? 'To move' : '' });
    topBar.set({ state, color: topSide, name: sideName(topSide), sub: state.turn === topSide ? 'To move' : '' });
  }

  function renderMoves() {
    if (!history.length) {
      movesEl.replaceChildren(h('span', { class: 'empty-moves' }, 'No moves yet.'));
      return;
    }
    movesEl.replaceChildren(
      ...history.map((m, i) =>
        h('span', { class: `mv${i === history.length - 1 ? ' cur' : ''}` },
          i % 2 === 0 ? `${i / 2 + 1}. ${m.san}` : m.san
        )
      )
    );
  }

  function render() {
    if (destroyed) return;
    board.setState(state, { lastMove, interactive: true, freeMove: true });
    updatePlayers();
    statusEl.textContent = statusText();
    statusEl.classList.toggle('ok', gameStatus(state).over);
    renderMoves();
    undoBtn.disabled = !past.length;
    reviewBtn.disabled = !history.length;
  }

  // Apply a move made by the user. Moving a piece of the side not to move
  // switches the turn to that side first, then the normal rules apply.
  function commit(move) {
    const before = cloneState(state);
    const next = cloneState(before);
    const color = pieceColor(move.piece);
    if (next.turn !== color) {
      next.turn = color;
      next.ep = -1;
    }
    const san = toSan(next, move);
    applyMove(next, move);
    past.push({ state: before, lastMove });
    state = next;
    lastMove = move;
    history.push({ san, color });
    render();
  }

  function onMove(move) {
    if (destroyed || mode !== 'notate') return;
    commit(move);
  }

  function undo() {
    const prev = past.pop();
    if (!prev) return;
    state = prev.state;
    lastMove = prev.lastMove;
    history.pop();
    render();
  }

  function reset() {
    state = startingPosition();
    past = [];
    history = [];
    lastMove = null;
    render();
  }

  function flip() {
    board.setOrientation(board.orientation === 'w' ? 'b' : 'w');
    updatePlayers();
  }

  // Hand the recorded moves to the shared review stage. Stockfish checks the
  // game only now, after the notation is finished, so nothing is spoiled
  // while the game is being written down.
  async function startReview() {
    if (destroyed || !history.length) return;
    const gen = ++reviewGen;
    mode = 'review';
    if (typeof reviewCleanup === 'function') {
      reviewCleanup();
      reviewCleanup = null;
    }
    const backBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: backToNotate },
      h('span', { html: icon('back', 14) }), 'Back to notate');
    const lead = h('div', { class: 'card stack-s' },
      h('div', { class: 'spread' },
        h('div', { class: 'kicker' }, 'NOTATED GAME'),
        backBtn
      ),
      h('p', { class: 'tiny muted' }, 'Your notated moves are in the box below. Pick the side you played, then press Review with Stockfish.')
    );
    root.replaceChildren(h('div', { class: 'card' }, h('p', { class: 'tiny muted' }, 'Opening the review...')));
    let res = null;
    try {
      res = await reviewView(ctx, { stockfish: true, initialText: formatMoves(history), lead });
    } catch {
      res = null;
    }
    if (destroyed || gen !== reviewGen) {
      if (res && typeof res.cleanup === 'function') res.cleanup();
      return;
    }
    if (!res || !res.el) {
      mode = 'notate';
      root.replaceChildren(notateEl);
      render();
      toast('Could not open the review.');
      return;
    }
    reviewCleanup = typeof res.cleanup === 'function' ? res.cleanup : null;
    root.replaceChildren(res.el);
  }

  function backToNotate() {
    if (destroyed) return;
    reviewGen++;
    if (typeof reviewCleanup === 'function') {
      reviewCleanup();
      reviewCleanup = null;
    }
    mode = 'notate';
    root.replaceChildren(notateEl);
    render();
  }

  const notateEl = h('div', { class: 'game-layout' },
    h('div', { class: 'stack' },
      boardCol
    ),
    h('div', { class: 'stack' },
      h('div', { class: 'card stack-s' },
        h('div', { class: 'spread' },
          h('div', { class: 'kicker' }, 'NOTATE'),
          statusEl
        ),
        h('div', { class: 'controls-row' }, undoBtn, resetBtn),
        reviewBtn,
        h('p', { class: 'tiny muted' }, 'Move the pieces for both sides in the order the game was played, like writing down a game from a real board. No engine moves and no evaluation are shown while you do this. After the game, press Review with Stockfish to check every move.')
      ),
      h('div', { class: 'card stack-s' },
        h('div', { class: 'kicker' }, 'MOVES'),
        movesEl
      )
    )
  );

  const root = h('div', { class: 'stack' }, notateEl);
  render();

  return {
    el: root,
    cleanup() {
      destroyed = true;
      reviewGen++;
      if (typeof reviewCleanup === 'function') {
        reviewCleanup();
        reviewCleanup = null;
      }
      board.drag = null;
    }
  };
}
