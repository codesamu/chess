// Sandbox: a free board. Any piece of either colour can be moved, so the user
// can build any position, and the engine shows the best three moves for the
// side to move (same fixed-depth search the coach uses in review).

import { h, icon } from '../ui.js';
import { Board } from '../board.js';
import {
  startingPosition, cloneState, applyMove, findMoveByUci, toSan, toFen, gameStatus, pieceColor
} from '../chess/engine.js';
import { getTopMoves } from '../chess/bot-client.js';
import { evalText, mateIn } from '../chess/coach.js';
import { playerBar, evalBar } from '../material.js';
import { playSfx, soundFor } from '../sound.js';

const MAX_DEPTH = 5;
const TIME_MS = 2000;
const OLD_DEPTH = 3;
const SF_MS = 350; // Stockfish think time per position
const TOP_N = 3;
const RANK_LABEL = ['Best', '2nd', '3rd'];
const RANK_CLASS = ['best', 'excellent', 'good'];

export default async function sandboxView() {
  let state = startingPosition();
  let past = []; // snapshots for Undo: { state, lastMove }
  let history = []; // [{ san, color }]
  let lastMove = null;
  let top = null; // null = engine thinking, [] = no legal moves
  let engine = 'sf'; // 'sf' = Stockfish, 'new' = improved JS search, 'old' = frozen depth-3 JS engine
  let analysisGen = 0;
  let destroyed = false;

  const boardWrap = h('div', { class: 'board-wrap' });
  const board = new Board(boardWrap, { onMove, orientation: 'w' });
  const topBar = playerBar();
  const bottomBar = playerBar();
  const evalUi = evalBar();
  const boardStage = h('div', { class: 'board-stage' }, evalUi.el, boardWrap);
  const boardCol = h('div', { class: 'board-col' }, topBar.el, boardStage, bottomBar.el);

  const statusEl = h('div', { class: 'note-box slim' });
  const topHost = h('div', { class: 'stack-s' });
  const movesEl = h('div', { class: 'moves' });

  const engineSel = h('select', { class: 'select' },
    h('option', { value: 'sf' }, 'Stockfish — fast and strong'),
    h('option', { value: 'new' }, 'Improved — JS deeper search'),
    h('option', { value: 'old' }, 'Old — JS fixed depth 3')
  );
  const engineNote = h('p', { class: 'tiny muted' }, 'Stockfish 19: fast and strong. The answer comes in about half a second.');
  engineSel.addEventListener('change', engineChanged);

  const resetBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: reset },
    h('span', { html: icon('refresh', 14) }), 'Reset');
  const undoBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: undo }, 'Undo');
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
    const m = top && top.length ? mateIn(top[0].score) : 0;
    const mateSay = m > 0 ? ` Mate in ${m}.` : '';
    return `${sideName(state.turn)} to move.${st.check ? ' Check.' : ''}${mateSay}`;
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

  function renderAnalysis() {
    statusEl.textContent = statusText();
    if (top === null) {
      topHost.replaceChildren(h('p', { class: 'tiny muted' }, 'Engine is thinking...'));
      return;
    }
    if (!top.length) {
      const st = gameStatus(state);
      const msg = st.over
        ? (st.result === 'draw' ? `No moves: draw (${st.reason}).` : `No moves: checkmate, ${sideName(st.result)} wins.`)
        : 'No legal moves.';
      topHost.replaceChildren(h('p', { class: 'tiny muted' }, msg));
      evalUi.set(0);
      return;
    }
    const cpWhite = state.turn === 'w' ? top[0].score : -top[0].score;
    evalUi.set(cpWhite);
    topHost.replaceChildren(
      ...top.map((m, i) => {
        const mate = mateIn(m.score);
        const tip = mate > 0 ? `Mate in ${mate}`
          : mate < 0 ? `Mated in ${-mate}`
            : `eval ${evalText(m.score)}`;
        return h('button', {
          type: 'button',
          class: 'moment',
          title: `Play ${m.san}`,
          onclick: () => playTop(m)
        },
          h('span', { class: `coach-badge ${RANK_CLASS[i] || 'good'}` }, RANK_LABEL[i] || `${i + 1}th`),
          h('span', { class: 'm-move' }, m.san),
          h('span', { class: 'm-tip' }, tip)
        );
      })
    );
  }

  function render() {
    if (destroyed) return;
    board.setState(state, { lastMove, interactive: true, freeMove: true });
    updatePlayers();
    statusEl.textContent = statusText();
    statusEl.classList.toggle('ok', gameStatus(state).over);
    renderMoves();
    renderAnalysis();
    undoBtn.disabled = !past.length;
  }

  async function analyse() {
    const gen = ++analysisGen;
    top = null;
    renderAnalysis();
    let res = null;
    try {
      res = await getTopMoves(toFen(state), {
        engine,
        depth: engine === 'old' ? OLD_DEPTH : MAX_DEPTH,
        maxDepth: MAX_DEPTH,
        timeMs: TIME_MS,
        movetime: SF_MS,
        limit: TOP_N
      });
    } catch {
      res = null;
    }
    if (destroyed || gen !== analysisGen) return;
    top = Array.isArray(res) ? res : [];
    renderAnalysis();
  }

  function engineChanged() {
    engine = engineSel.value === 'old' ? 'old' : engineSel.value === 'new' ? 'new' : 'sf';
    engineNote.textContent = engine === 'old'
      ? 'Old engine: fixed depth 3. It cannot see a mate that lands on its last move.'
      : engine === 'new'
        ? 'Improved JS engine: looks deeper and sees mates at the end of the line.'
        : 'Stockfish 19: fast and strong. The answer comes in about half a second.';
    analyse();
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
    analyse();
  }

  function onMove(move) {
    if (destroyed) return;
    commit(move);
  }

  function playTop(m) {
    const move = findMoveByUci(state, m.uci);
    if (!move) return;
    playSfx(soundFor(state, move));
    commit(move);
  }

  function undo() {
    const prev = past.pop();
    if (!prev) return;
    state = prev.state;
    lastMove = prev.lastMove;
    history.pop();
    render();
    analyse();
  }

  function reset() {
    state = startingPosition();
    past = [];
    history = [];
    lastMove = null;
    render();
    analyse();
  }

  function flip() {
    board.setOrientation(board.orientation === 'w' ? 'b' : 'w');
    updatePlayers();
  }

  const el = h('div', { class: 'stack' },
    h('div', { class: 'game-layout' },
      h('div', { class: 'stack' },
        boardCol
      ),
      h('div', { class: 'stack' },
        h('div', { class: 'card stack-s' },
          h('div', { class: 'spread' },
            h('div', { class: 'kicker' }, 'SANDBOX'),
            statusEl
          ),
          topHost,
          h('div', { class: 'controls-row' }, undoBtn, resetBtn),
          h('div', { class: 'field' }, h('label', {}, 'Engine'), engineSel),
          engineNote,
          h('p', { class: 'tiny muted' }, 'Move any piece, White or Black, to build the position you want. The engine looks at the position and shows the best three moves for the side to move. Tap a move to play it.')
        ),
        h('div', { class: 'card stack-s' },
          h('div', { class: 'kicker' }, 'MOVES'),
          movesEl
        )
      )
    )
  );

  render();
  analyse();

  return {
    el,
    cleanup() {
      destroyed = true;
      analysisGen++;
      board.drag = null;
    }
  };
}
