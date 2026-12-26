// Player bars above and below the board: the player's name, then the pieces
// that player captured and the points they lead by, like chess.com.

import { h } from './ui.js';
import { materialInfo } from './chess/engine.js';
import { mateIn } from './chess/coach.js';

const CODE = { 1: 'P', 2: 'N', 3: 'B', 4: 'R', 5: 'Q' };
const NAME = { 1: 'pawn', 2: 'knight', 3: 'bishop', 4: 'rook', 5: 'queen' };

const MATE_CP = 99000;
const BAR_CLAMP = 1000; // 10 pawns of lead fill the whole bar

// Vertical evaluation bar left of the board, chess.com style. cpWhite is the
// evaluation in centipawns from White's point of view; White's part grows up
// from the bottom, Black's down from the top.
export function evalBar() {
  const fillEl = h('span', { class: 'eval-fill' });
  const trackEl = h('span', { class: 'eval-track' }, fillEl);
  const scoreEl = h('span', { class: 'eval-score' });
  const el = h('div', { class: 'eval-bar', role: 'img' }, trackEl, scoreEl);
  return {
    el,
    set(cpWhite) {
      const cp = Number.isFinite(cpWhite) ? cpWhite : 0;
      let pct;
      let text;
      if (cp >= MATE_CP) {
        pct = 100;
        text = `M${Math.abs(mateIn(cp)) || 1}`;
      } else if (cp <= -MATE_CP) {
        pct = 0;
        text = `-M${Math.abs(mateIn(cp)) || 1}`;
      } else {
        const clamped = Math.max(-BAR_CLAMP, Math.min(BAR_CLAMP, cp));
        pct = 50 + (clamped / BAR_CLAMP) * 50;
        const v = Math.round(cp / 10) / 10;
        text = (v > 0 ? '+' : '') + v.toFixed(1);
      }
      fillEl.style.height = `${pct}%`;
      scoreEl.textContent = text;
      const mate = Math.abs(mateIn(cp));
      const who = cp >= MATE_CP ? `White has mate in ${mate}`
        : cp <= -MATE_CP ? `Black has mate in ${mate}`
          : cp > 0 ? `White is ahead by ${text.slice(1)}`
            : cp < 0 ? `Black is ahead by ${text.slice(1)}`
              : 'Equal position';
      el.setAttribute('aria-label', `Evaluation: ${who}`);
    }
  };
}

export function playerBar() {
  const nameEl = h('span', { class: 'player-name' });
  const subEl = h('span', { class: 'player-sub' });
  const piecesEl = h('span', { class: 'mat-pieces' });
  const pointsEl = h('span', { class: 'mat-points' });
  let piecesKey = '';
  const el = h('div', { class: 'player-bar' },
    h('div', { class: 'player-head' }, nameEl, subEl),
    h('div', { class: 'player-mat' }, piecesEl, pointsEl)
  );
  return {
    el,
    set({ state, color, name = '', sub = '' }) {
      nameEl.textContent = name;
      subEl.textContent = sub;
      subEl.hidden = !sub;
      const info = materialInfo(state);
      const them = color === 'w' ? 'b' : 'w';
      const list = info.captured[color];
      // Only rebuild the captured-piece icons when the list changed; replacing
      // them on every render re-created the images and flickered.
      const key = `${them}:${list.join(',')}`;
      if (key !== piecesKey) {
        piecesKey = key;
        piecesEl.replaceChildren(...list.map((t) => h('img', {
          class: 'mat-piece',
          src: `/pieces/cburnett/${them}${CODE[t]}.svg`,
          alt: '',
          draggable: 'false',
          'aria-hidden': 'true'
        })));
      }
      if (list.length) {
        const counts = {};
        for (const t of list) counts[NAME[t]] = (counts[NAME[t]] || 0) + 1;
        piecesEl.setAttribute('aria-label',
          'Captured: ' + Object.entries(counts).map(([n, c]) => `${c} ${n}${c > 1 ? 's' : ''}`).join(', '));
      } else {
        piecesEl.removeAttribute('aria-label');
      }
      const pts = info.advantage[color];
      pointsEl.textContent = pts ? `+${pts}` : '';
      pointsEl.hidden = !pts;
    }
  };
}
