import { api } from '../api.js';
import { h, icon, toast, pct } from '../ui.js';
import { Board } from '../board.js';
import { startingPosition, cloneState, applyMove, findMoveByUci, toSan, uciOf } from '../chess/engine.js';
import { parseMoves } from '../chess/pgn.js';
import { parseChessComUrl } from '../chess/tcn.js';
import { getStockfishReview } from '../chess/sf-review.js';
import { evalText } from '../chess/coach.js';
import { moveAccuracy, gameRating } from '../chess/rating.js';
import { playerBar, evalBar } from '../material.js';

const VERDICT_ORDER = ['brilliant', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];
const VERDICT_LABEL = {
  brilliant: 'Brilliant', best: 'Best move', excellent: 'Excellent', good: 'Good',
  inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder'
};
// Board badge glyph per verdict (chess.com style): a coloured circle on the corner of
// the destination square, next to the piece.
const BADGE_TEXT = {
  brilliant: '!!', best: '\u2605', excellent: '\u2713', good: '\u2713',
  inaccuracy: '?!', mistake: '?', blunder: '??'
};
const MARKS = { brilliant: '!!', inaccuracy: '?!', mistake: '?', blunder: '??' };
const KEY_SHOWN = new Set(['inaccuracy', 'mistake', 'blunder']);

const moveNumber = (ply) => (ply % 2 === 0 ? `${ply / 2 + 1}.` : `${Math.floor(ply / 2) + 1}...`);

// Replay the parsed moves once: states[k] is the position after k plies.
function buildStates(plies) {
  let cur = startingPosition();
  const states = [cur];
  const moveObjs = [];
  for (let i = 0; i < plies.length; i++) {
    const m = findMoveByUci(cur, plies[i].uci);
    if (!m) throw new Error(`Move ${i + 1} (${plies[i].uci}) is not legal in this position.`);
    applyMove(cur, m);
    cur = cloneState(cur);
    states.push(cloneState(cur)); // a snapshot per ply: cur itself moves on next time
    moveObjs.push(m);
  }
  return { states, moveObjs };
}

// opts.stockfish: check each move with Stockfish 19 instead of the JS coach.
// opts.lead: a card to show before the move box (Scan moves puts its uploader
// there) and opts.onReady({ setText, getText, analyse }) lets that card fill
// the move box and start the review.
export default async function reviewView(ctx, opts = {}) {
  const sfMode = Boolean(opts && opts.stockfish);
  // Stockfish for every review (it falls back to the app's own engine when it
  // cannot load). The accuracy and rating are only as good as the evals: the
  // old depth-3 JavaScript coach missed errors that Stockfish sees.
  const askReview = (fen, uci) => getStockfishReview(fen, uci);
  let fallbackWarned = false;
  let generation = 0;
  let destroyed = false;
  let game = null; // { plies, states, moveObjs, revs, meta, warning, myColor, status, done, total }
  let cursor = 0;
  let showBest = false;
  let stage = null;

  const inputEl = h('textarea', {
    class: 'review-input',
    rows: '4',
    placeholder: 'Paste a chess.com game link (https://www.chess.com/analysis/game/live/.../analysis) or the moves / a PGN: 1. e4 c6 2. d4 d5 ...',
    spellcheck: 'false',
    autocomplete: 'off'
  });
  if (opts && typeof opts.initialText === 'string') inputEl.value = opts.initialText;
  const colorSel = h('select', { class: 'select' },
    h('option', { value: 'w' }, 'White'),
    h('option', { value: 'b' }, 'Black')
  );
  const analyseBtn = h('button', { class: 'btn primary', type: 'button', onclick: analyse },
    h('span', { html: icon('target', 15) }), sfMode ? 'Review with Stockfish' : 'Analyse game');
  const errorEl = h('div', { class: 'note-box', hidden: true });
  const boardWrap = h('div', { class: 'board-wrap' });
  const board = new Board(boardWrap, { orientation: 'w' });
  const topBar = playerBar();
  const bottomBar = playerBar();
  const evalUi = evalBar();
  const boardStage = h('div', { class: 'board-stage' }, evalUi.el, boardWrap);
  const boardCol = h('div', { class: 'board-col' }, topBar.el, boardStage, bottomBar.el);
  const resultHost = h('div', { class: 'stack' });

  function setError(msg) {
    if (!msg) {
      errorEl.hidden = true;
      errorEl.textContent = '';
      return;
    }
    errorEl.hidden = false;
    errorEl.textContent = msg;
  }

  // ── the analysed game on screen ───────────────────────────────
  function buildStage() {
    const movesHost = h('div');
    const noteEl = h('div', { class: 'note-box' });
    const summaryHost = h('div', { class: 'stack-s' });
    const statusEl = h('div', { class: 'tiny muted mono' });
    const trackEl = h('div', { class: 'progress-track', style: { height: '8px' } }, h('span'));
    const startBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: () => jump(0) }, 'Start');
    const prevBtn = h('button', { class: 'btn small', type: 'button', onclick: () => jump(cursor - 1) }, '\u25C0 Back');
    const nextBtn = h('button', { class: 'btn small primary', type: 'button', onclick: () => jump(cursor + 1) }, 'Forward \u25B6');
    const endBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: () => jump(game.plies.length) }, 'End');
    const bestBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: toggleBest }, 'Show better move');
    stage = { movesHost, noteEl, summaryHost, statusEl, trackEl, startBtn, prevBtn, nextBtn, endBtn, bestBtn };
    resultHost.replaceChildren(
      h('div', { class: 'game-layout' },
        h('div', { class: 'stack' },
          boardCol,
          h('div', { class: 'controls-row' }, startBtn, prevBtn, nextBtn, endBtn, bestBtn)
        ),
        h('div', { class: 'stack' },
          h('div', { class: 'card red stack-s' },
            h('div', { class: 'spread' }, h('div', { class: 'kicker' }, 'GAME REVIEW'), statusEl),
            trackEl,
            summaryHost
          ),
          h('div', { class: 'card stack-s' },
            h('div', { class: 'kicker' }, 'MOVES'),
            movesHost,
            noteEl
          )
        )
      )
    );
  }

  function keyMoments() {
    const out = [];
    if (!game) return out;
    for (let i = 0; i < game.plies.length; i++) {
      if (game.plies[i].color !== game.myColor) continue;
      const rev = game.revs[i];
      if (rev && !rev.isBest && KEY_SHOWN.has(rev.verdict.id)) out.push({ i, rev });
    }
    return out;
  }

  // Evaluation shown in the bar, in centipawns from White's point of view:
  // the move at cursor - 1 (or the position before it when showing the better
  // move), else the latest analysed position before the cursor.
  function whiteEval(c) {
    if (c === 0 || !game) return 0;
    const last = game.revs[c - 1];
    if (showBest && last && !last.isBest) {
      return game.plies[c - 1].color === 'w' ? last.evalBefore : -last.evalBefore;
    }
    for (let i = c - 1; i >= 0; i--) {
      const r = game.revs[i];
      if (r) return game.plies[i].color === 'w' ? r.evalAfter : -r.evalAfter;
    }
    return 0;
  }

  function renderBoard() {
    const c = cursor;
    let st = game.states[c];
    let last = c > 0 ? game.moveObjs[c - 1] : null;
    let hint = null;
    let badge = null;
    const rev = c > 0 ? game.revs[c - 1] : null;
    if (rev) {
      const id = rev.verdict.id;
      badge = {
        sq: game.moveObjs[c - 1].to,
        type: id,
        text: BADGE_TEXT[id],
        label: VERDICT_LABEL[id] || rev.verdict.label
      };
    }
    if (showBest && c > 0) {
      if (rev && !rev.isBest) {
        st = game.states[c - 1];
        last = c > 1 ? game.moveObjs[c - 2] : null;
        hint = findMoveByUci(st, rev.best.uci);
        badge = hint ? { sq: hint.to, type: 'best', text: BADGE_TEXT.best, label: 'Better move' } : null;
      }
    }
    board.setState(st, { lastMove: last, hint, badge, interactive: false });
    updatePlayers(st);
    evalUi.set(whiteEval(c));
  }

  function updatePlayers(st) {
    const bottom = board.orientation;
    const top = bottom === 'w' ? 'b' : 'w';
    const meta = game.meta || {};
    const who = (c) => {
      const word = c === 'w' ? 'White' : 'Black';
      const pname = c === 'w' ? meta.white : meta.black;
      const me = c === game.myColor;
      if (pname) return { name: pname, sub: me ? `${word} \u00b7 You` : word };
      return { name: me ? 'You' : word, sub: me ? word : '' };
    };
    const b = who(bottom);
    const t = who(top);
    bottomBar.set({ state: st, color: bottom, name: b.name, sub: b.sub });
    topBar.set({ state: st, color: top, name: t.name, sub: t.sub });
  }

  function renderNote() {
    const el = stage.noteEl;
    if (cursor === 0) {
      el.className = 'note-box';
      el.replaceChildren('Press Forward, click a move, or use the left and right arrow keys to step through the game. Every move carries a verdict as soon as it is analysed.');
      return;
    }
    const i = cursor - 1;
    const ply = game.plies[i];
    const rev = game.revs[i];
    const mine = ply.color === game.myColor;
    const head = `${moveNumber(i)} ${ply.san}`;
    if (!rev) {
      el.className = 'note-box';
      el.replaceChildren(h('span', { class: 'mono' }, head), ' \u2014 ', 'Not analysed yet.');
      return;
    }
    const v = rev.verdict;
    // Eval is always shown from your point of view, so both sides read the same.
    const myEval = mine ? rev.evalAfter : -rev.evalAfter;
    const moveAcc = Math.round(moveAccuracy(rev.evalBefore, rev.evalAfter, v.id));
    el.className = `coach ${v.id}`;
    const parts = [
      h('span', { class: `coach-badge ${v.id}` }, v.label),
      h('span', { class: 'coach-main' },
        h('span', { class: 'coach-move' }, head),
        ' \u2014 ',
        v.label.toLowerCase(),
        mine ? null : ' (opponent)',
        h('span', { class: 'coach-eval' }, `  \u00b7  eval ${evalText(myEval)}  \u00b7  accuracy ${moveAcc}%`)
      )
    ];
    if (rev.tip) {
      const tip = mine ? rev.tip : rev.tip.replace(/^You /, 'Opponent ');
      parts.push(h('span', { class: 'coach-tip' }, tip));
    }
    if (showBest) {
      const before = mine ? rev.evalBefore : -rev.evalBefore;
      parts.push(h('span', { class: 'coach-tip' }, `Showing the better move: ${rev.best.san} (eval ${evalText(before)}).`));
    }
    el.replaceChildren(...parts);
  }

  function renderMoves() {
    const plies = game.plies;
    const kids = [];
    for (let i = 0; i < plies.length; i += 2) {
      kids.push(h('span', { class: 'mv', style: { color: 'var(--dim)', cursor: 'default' } }, `${i / 2 + 1}.`));
      for (let j = i; j < Math.min(i + 2, plies.length); j++) {
        const rev = game.revs[j];
        const mark = rev && MARKS[rev.verdict.id]
          ? h('span', { class: `mv-mark ${rev.verdict.id}` }, MARKS[rev.verdict.id])
          : null;
        kids.push(h('span', {
          class: `mv${cursor === j + 1 ? ' cur' : ''}`,
          style: { cursor: 'pointer' },
          onclick: () => jump(j + 1)
        }, plies[j].san, mark));
      }
    }
    stage.movesHost.replaceChildren(h('div', { class: 'moves' }, ...kids));
  }

  function sideCounts(color) {
    const counts = Object.fromEntries(VERDICT_ORDER.map((k) => [k, 0]));
    for (let i = 0; i < game.plies.length; i++) {
      if (game.plies[i].color !== color) continue;
      const rev = game.revs[i];
      if (rev) counts[rev.verdict.id] = (counts[rev.verdict.id] || 0) + 1;
    }
    return counts;
  }

  // Mean move accuracy and estimated Elo for one side, from its analysed moves.
  function sideRating(color) {
    const accs = [];
    const verdicts = [];
    for (let i = 0; i < game.plies.length; i++) {
      if (game.plies[i].color !== color) continue;
      const rev = game.revs[i];
      if (rev) {
        accs.push(moveAccuracy(rev.evalBefore, rev.evalAfter, rev.verdict.id));
        verdicts.push(rev.verdict.id);
      }
    }
    return accs.length ? gameRating(accs, verdicts) : null;
  }

  function renderSummary() {
    const kids = [];
    if (game.meta) {
      const m = game.meta;
      const bits = [`${m.white || 'White'} vs ${m.black || 'Black'}`];
      if (m.result) bits.push(m.result);
      if (m.termination) bits.push(m.termination);
      kids.push(h('p', { class: 'tiny mono muted' }, bits.join(' \u00b7 ')));
    }
    if (game.warning) kids.push(h('p', { class: 'tiny red' }, game.warning));
    const meta = game.meta || {};
    const sideLabel = (c) => {
      const word = c === 'w' ? 'White' : 'Black';
      if (c === game.myColor) return `You (${word})`;
      const pname = c === 'w' ? meta.white : meta.black;
      return pname ? `${pname} (${word})` : `Opponent (${word})`;
    };
    for (const c of [game.myColor, game.myColor === 'w' ? 'b' : 'w']) {
      const counts = sideCounts(c);
      const stats = sideRating(c);
      kids.push(h('div', { class: 'verdict-side' },
        h('div', { class: 'verdict-side-label' }, sideLabel(c)),
        stats ? h('div', { class: 'verdict-side-stats tiny mono muted' },
          `Accuracy ${stats.accuracy.toFixed(1)}% \u00b7 estimated rating ${stats.rating}`) : null,
        h('div', { class: 'verdict-counts' },
          ...VERDICT_ORDER.map((k) =>
            h('span', { class: 'verdict-count' },
              h('span', { class: `coach-badge ${k}` }, VERDICT_LABEL[k]),
              h('span', { class: 'mono' }, String(counts[k]))
            )
          )
        )
      ));
    }
    kids.push(h('p', { class: 'tiny muted' },
      'A blunder caps its move at 15%, a mistake at 45%, an inaccuracy at 75%. Each blunder also takes 5 points off the game accuracy.'));
    if (game.status !== 'done') {
      kids.push(h('p', { class: 'tiny muted' }, `Looking at the moves (${game.done} of ${game.total})...`));
      stage.summaryHost.replaceChildren(...kids);
      return;
    }
    const moments = keyMoments();
    if (!moments.length) {
      kids.push(h('p', { class: 'tiny muted' }, 'No inaccuracies, mistakes or blunders in your moves. Clean game.'));
    } else {
      kids.push(h('div', { class: 'kicker', style: { marginTop: '4px' } }, `WHERE IT WENT WRONG (${moments.length})`));
      for (const { i, rev } of moments) {
        const ply = game.plies[i];
        const tip = rev.tip ? `${rev.tip} ` : '';
        kids.push(h('button', {
          type: 'button',
          class: `moment${cursor === i + 1 ? ' cur' : ''}`,
          onclick: () => jump(i + 1)
        },
          h('span', { class: `coach-badge ${rev.verdict.id}` }, rev.verdict.label),
          h('span', { class: 'm-move' }, `${moveNumber(i)} ${ply.san}`),
          h('span', { class: 'm-tip' }, `${tip}Eval ${evalText(rev.evalAfter)}.`)
        ));
      }
    }
    stage.summaryHost.replaceChildren(...kids);
  }

  function renderStage() {
    if (!game || !stage || destroyed) return;
    cursor = Math.max(0, Math.min(game.plies.length, cursor));
    renderBoard();
    renderNote();
    renderMoves();
    renderSummary();
    stage.trackEl.firstChild.style.width = `${pct(cursor, game.plies.length)}%`;
    stage.prevBtn.disabled = cursor === 0;
    stage.startBtn.disabled = cursor === 0;
    stage.nextBtn.disabled = cursor >= game.plies.length;
    stage.endBtn.disabled = cursor >= game.plies.length;
    const rev = cursor > 0 ? game.revs[cursor - 1] : null;
    const canShowBest = Boolean(rev && !rev.isBest && rev.best && rev.best.uci);
    stage.bestBtn.style.display = canShowBest ? '' : 'none';
    stage.bestBtn.textContent = showBest ? 'Show played move' : `Show better move (${rev ? rev.best.san : ''})`;
    if (game.status === 'done') {
      stage.statusEl.textContent = `${game.done} moves checked`;
    } else {
      stage.statusEl.textContent = `Analysing ${game.done}/${game.total}...`;
    }
  }

  function jump(c) {
    cursor = c;
    showBest = false;
    renderStage();
  }

  function toggleBest() {
    showBest = !showBest;
    renderStage();
  }

  // Left/right arrow keys step through the game, like in the line readers.
  function onKey(e) {
    if (!game || !stage || destroyed) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      jump(cursor + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      jump(cursor - 1);
    }
  }
  window.addEventListener('keydown', onKey);

  // ── analyse a pasted link or game ─────────────────────────────
  async function analyse() {
    const text = inputEl.value.trim();
    if (!text) {
      toast(sfMode ? 'Upload an image of moves, or type the moves first.' : 'Paste a chess.com link or the moves first.');
      return;
    }
    const gen = ++generation;
    const myColor = colorSel.value;
    setError(null);
    let movesText = text;
    let meta = null;
    let warning = null;
    analyseBtn.disabled = true;

    if (parseChessComUrl(text)) {
      resultHost.replaceChildren(
        h('div', { class: 'card stack-s' },
          h('div', { class: 'kicker' }, 'GETTING THE GAME'),
          h('p', { class: 'tiny muted' }, 'Asking chess.com for the moves...')
        )
      );
      try {
        const g = await api.post('/api/review/fetch', { url: text });
        if (gen !== generation || destroyed) return;
        meta = g;
        movesText = (g.moves || []).join(' ');
      } catch (e) {
        if (gen !== generation || destroyed) return;
        analyseBtn.disabled = false;
        resultHost.replaceChildren();
        setError(e.message || 'Could not get the game from chess.com.');
        return;
      }
    }

    const parsed = parseMoves(movesText, { fuzzy: sfMode });
    if (!parsed.moves.length) {
      analyseBtn.disabled = false;
      resultHost.replaceChildren();
      setError(parsed.error || 'No moves found.');
      return;
    }
    if (parsed.error) warning = `Stopped reading there: ${parsed.error} Analysing the moves before it.`;

    let states;
    let moveObjs;
    try {
      ({ states, moveObjs } = buildStates(parsed.moves));
    } catch (e) {
      analyseBtn.disabled = false;
      resultHost.replaceChildren();
      setError(e.message);
      return;
    }

    const myIdxs = [];
    for (let i = 0; i < parsed.moves.length; i++) {
      if (parsed.moves[i].color === myColor) myIdxs.push(i);
    }
    if (!myIdxs.length) {
      analyseBtn.disabled = false;
      resultHost.replaceChildren();
      setError(`There are no ${myColor === 'w' ? 'White' : 'Black'} moves in that game.`);
      return;
    }

    const allIdxs = parsed.moves.map((_, i) => i);
    // Your moves first, then the opponent's, so your verdicts appear sooner.
    const order = [...myIdxs, ...allIdxs.filter((i) => !myIdxs.includes(i))];

    game = {
      plies: parsed.moves,
      states,
      moveObjs,
      revs: new Array(parsed.moves.length).fill(null),
      meta,
      warning,
      myColor,
      status: 'analysing',
      done: 0,
      total: parsed.moves.length
    };
    cursor = 0;
    showBest = false;
    board.setOrientation(myColor);
    buildStage();
    renderStage();

    for (const i of order) {
      if (gen !== generation || destroyed || game.plies !== parsed.moves) return;
      let rev = null;
      try {
        rev = await askReview(game.plies[i].fenBefore, game.plies[i].uci);
      } catch {
        rev = null;
      }
      if (gen !== generation || destroyed || game.plies !== parsed.moves) return;
      if (rev && rev.engine !== 'stockfish' && !fallbackWarned) {
        fallbackWarned = true;
        game.warning = [game.warning, 'Stockfish could not load in this browser. The built-in JavaScript engine checked the moves instead.'].filter(Boolean).join(' ');
      }
      game.revs[i] = rev;
      game.done++;
      if (game.done >= game.total) game.status = 'done';
      renderStage();
    }
    analyseBtn.disabled = false;
  }

  inputEl.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') analyse();
  });

  const el = h('div', { class: 'stack' },
    opts && opts.lead ? opts.lead : null,
    h('div', { class: 'card stack-s' },
      h('div', { class: 'kicker' }, sfMode ? 'MOVES TO REVIEW' : 'REVIEW A GAME'),
      h('p', { class: 'tiny muted' }, sfMode
        ? 'Check the moves read from the image (or type them yourself). Pick the side you played, then Stockfish checks every move and says where it went wrong and what was better.'
        : 'Paste a chess.com game link, or paste the moves (PGN or "1. e4 c5 2. Nf3 ..."). Pick the side you played. The coach looks at every move, yours and the opponent\u2019s, and says where it went wrong and what was better.'),
      inputEl,
      h('div', { class: 'field' }, h('label', {}, 'I played'), colorSel),
      h('div', { class: 'row' }, analyseBtn),
      h('p', { class: 'tiny muted' }, sfMode
        ? 'Engine: Stockfish 19 (WASM) in a Web Worker. It runs in your browser and each position takes about a third of a second.'
        : 'Engine: Stockfish 19 (WASM) in a Web Worker. It runs in your browser and each position takes about a third of a second. If it cannot load, the app\u2019s own JavaScript engine checks the moves instead.'),
      errorEl
    ),
    resultHost
  );

  if (opts && typeof opts.onReady === 'function') {
    opts.onReady({
      setText(text) { inputEl.value = text; },
      getText() { return inputEl.value; },
      analyse
    });
  }

  return {
    el,
    cleanup() {
      destroyed = true;
      generation++;
      window.removeEventListener('keydown', onKey);
      board.drag = null;
    }
  };
}
