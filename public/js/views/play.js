import { api } from '../api.js';
import { h, icon, toast } from '../ui.js';
import { Board } from '../board.js';
import {
  startingPosition, applyMove, findMoveByUci, toSan, uciOf, gameStatus, toFen
} from '../chess/engine.js';
import { getBotMove } from '../chess/bot-client.js';

export default async function playView(ctx) {
  const levels = ctx.app.levels && ctx.app.levels.length ? ctx.app.levels : (await api.get('/api/bootstrap')).levels;
  const settings = ctx.app.settings || {};

  let state = startingPosition();
  let history = []; // [{ uci, san }]
  let lastMove = null;
  let playerColor = 'w';
  let levelId = settings.lastLevel || 4;
  let thinking = false;
  let over = null;
  let reported = false;
  let hint = null;
  let generation = 0;
  let destroyed = false;

  const boardWrap = h('div', { class: 'board-wrap' });
  const board = new Board(boardWrap, { onMove: onPlayerMove, orientation: playerColor });
  const statusEl = h('div', { class: 'note-box' }, 'Choose a level and press New game.');
  const movesEl = h('div', { class: 'moves' });

  const levelSel = h('select', { class: 'select' },
    ...levels.map((l) => h('option', { value: String(l.id), selected: l.id === levelId }, `${l.name} \u2014 ${l.elo}`))
  );
  const colorSel = h('select', { class: 'select' },
    h('option', { value: 'w' }, 'White'),
    h('option', { value: 'b' }, 'Black'),
    h('option', { value: 'random' }, 'Random')
  );
  const blurbEl = h('p', { class: 'tiny muted' });
  const newBtn = h('button', { class: 'btn primary', type: 'button', onclick: newGame }, h('span', { html: icon('refresh', 15) }), 'New game');
  const undoBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: undoMove }, 'Take back');
  const hintBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: askHint }, 'Hint');
  const resignBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: resign }, h('span', { html: icon('flag', 14) }), 'Resign');
  const flipBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: flip }, h('span', { html: icon('flip', 14) }), 'Flip');

  function setBlurb() {
    const l = levels.find((x) => x.id === levelId) || levels[3];
    blurbEl.textContent = l ? `${l.name} (${l.elo}): ${l.blurb}` : '';
  }

  function levelChanged() {
    levelId = Number(levelSel.value);
    setBlurb();
    api.post('/api/settings', { lastLevel: levelId }).catch(() => {});
  }

  function pushMove(move) {
    const san = toSan(state, move);
    applyMove(state, move);
    history.push({ uci: uciOf(move), san });
    lastMove = move;
  }

  function statusText() {
    if (over) {
      if (over.result === 'draw') return `Draw \u2014 ${over.reason}.`;
      const won = over.result === playerColor;
      const how = over.reason === 'resignation' ? 'You resigned' : over.reason === 'checkmate' ? 'Checkmate' : over.reason;
      return `${how} \u2014 ${won ? 'you win!' : 'the bot wins.'} Press New game for another.`;
    }
    if (thinking) return 'Bot is thinking...';
    const st = gameStatus(state);
    if (state.turn === playerColor) return (st.check ? 'Check! ' : '') + 'Your move.';
    return 'Bot to move.';
  }

  function render() {
    if (destroyed) return;
    board.setState(state, {
      lastMove,
      hint,
      interactive: !thinking && !over && state.turn === playerColor
    });
    statusEl.textContent = statusText();
    statusEl.classList.toggle('ok', Boolean(over));

    if (!history.length) {
      movesEl.replaceChildren(h('span', { class: 'empty-moves' }, 'No moves yet.'));
    } else {
      movesEl.replaceChildren(
        ...history.map((m, i) =>
          h('span', { class: `mv${i === history.length - 1 ? ' cur' : ''}` },
            i % 2 === 0 ? `${i / 2 + 1}. ${m.san}` : m.san
          )
        )
      );
      movesEl.scrollTop = movesEl.scrollHeight;
    }
    undoBtn.disabled = thinking || !history.length || Boolean(over);
    hintBtn.disabled = thinking || Boolean(over) || state.turn !== playerColor;
    resignBtn.disabled = Boolean(over);
  }

  async function startBot() {
    if (over || destroyed) return;
    thinking = true;
    render();
    const gen = generation;
    const fen = toFen(state);
    let mv = null;
    try {
      mv = await getBotMove(fen, levelId);
    } catch {
      mv = null;
    }
    if (destroyed || gen !== generation) return;
    thinking = false;
    if (!mv) {
      render();
      toast('The bot could not move.');
      return;
    }
    const move = findMoveByUci(state, uciOf(mv));
    if (!move) {
      render();
      return;
    }
    pushMove(move);
    if (!afterMove()) render();
  }

  function afterMove() {
    const st = gameStatus(state);
    if (st.over) {
      over = st;
      render();
      finishGame();
      return true;
    }
    return false;
  }

  function onPlayerMove(move) {
    if (over || thinking || state.turn !== playerColor) return;
    hint = null;
    pushMove(move);
    render();
    if (afterMove()) return;
    startBot();
  }

  async function finishGame() {
    if (reported || !over) return;
    reported = true;
    const result = over.result === 'draw' ? 'draw' : over.result === playerColor ? 'win' : 'loss';
    try {
      const res = await api.post('/api/games', {
        levelId,
        result,
        plies: history.length,
        moves: history.map((m) => m.san),
        opening: 'London System'
      });
      ctx.app.rating = res.rating;
      await ctx.reload().catch(() => {});
      const word = result === 'win' ? 'Win' : result === 'loss' ? 'Loss' : 'Draw';
      toast(`${word}. Rating estimate: ${res.rating.value}`);
    } catch (e) {
      if (e.message !== 'unauthorized') toast('Could not save the game: ' + e.message);
    }
    render();
  }

  function rebuild() {
    state = startingPosition();
    lastMove = null;
    hint = null;
    over = null;
    reported = false;
    for (const item of history) {
      const m = findMoveByUci(state, item.uci);
      if (!m) break;
      applyMove(state, m);
      lastMove = m;
    }
    const st = gameStatus(state);
    if (st.over) over = st;
  }

  function newGame() {
    generation++;
    thinking = false;
    over = null;
    reported = false;
    history = [];
    lastMove = null;
    hint = null;
    const choice = colorSel.value;
    playerColor = choice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : choice;
    board.setOrientation(playerColor);
    state = startingPosition();
    render();
    if (state.turn !== playerColor) startBot();
  }

  function undoMove() {
    if (thinking || over || !history.length) return;
    generation++;
    history.pop();
    rebuild();
    if (state.turn !== playerColor && history.length) {
      history.pop();
      rebuild();
    }
    render();
    if (state.turn !== playerColor) startBot();
  }

  function resign() {
    if (over) return;
    over = { over: true, result: playerColor === 'w' ? 'b' : 'w', reason: 'resignation' };
    thinking = false;
    generation++;
    render();
    finishGame();
  }

  function flip() {
    board.setOrientation(board.orientation === 'w' ? 'b' : 'w');
  }

  async function askHint() {
    if (thinking || over || state.turn !== playerColor) return;
    thinking = true;
    render();
    const gen = generation;
    let mv = null;
    try {
      mv = await getBotMove(toFen(state), 4);
    } catch {
      mv = null;
    }
    if (destroyed || gen !== generation) return;
    thinking = false;
    if (mv) {
      const m = findMoveByUci(state, uciOf(mv));
      if (m) {
        hint = m;
        toast(`Hint: try ${toSan(state, m)}`);
      }
    }
    render();
  }

  levelSel.addEventListener('change', levelChanged);
  setBlurb();
  newGame();

  const el = h('div', { class: 'game-layout' },
    h('div', { class: 'stack' },
      boardWrap,
      statusEl,
      h('div', { class: 'controls-row' }, undoBtn, hintBtn, flipBtn, resignBtn)
    ),
    h('div', { class: 'stack' },
      h('div', { class: 'card stack-s' },
        h('div', { class: 'kicker' }, 'SETUP'),
        h('div', { class: 'field' }, h('label', {}, 'Bot level'), levelSel),
        blurbEl,
        h('div', { class: 'field' }, h('label', {}, 'Play as'), colorSel),
        h('div', { class: 'row' }, newBtn)
      ),
      h('div', { class: 'card stack-s' },
        h('div', { class: 'kicker' }, 'MOVES'),
        movesEl,
        h('p', { class: 'tiny muted' }, 'Click a piece, then click a red dot. The result is saved when the game ends and moves your rating estimate.')
      )
    )
  );

  return {
    el,
    cleanup() {
      destroyed = true;
      generation++;
    }
  };
}
