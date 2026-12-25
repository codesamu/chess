// The interactive board used by play, openings and tactics.
// It does not own the position: the host view owns the state and re-renders
// the board after it applies a move in onMove(move).

import { legalMoves, pieceColor, pieceType, squareName, findKing, inCheck } from './chess/engine.js';

// SVG piece images (cburnett set, CC BY-SA 3.0) instead of Unicode glyphs: glyphs
// come from whatever symbol font the device has, and on some devices they are tiny,
// hollow or missing, so a piece can be almost invisible.
const PIECE_CODE = { 1: 'P', 2: 'N', 3: 'B', 4: 'R', 5: 'Q', 6: 'K' };
const PIECE_NAME = { 1: 'pawn', 2: 'knight', 3: 'bishop', 4: 'rook', 5: 'queen', 6: 'king' };
const pieceSrc = (color, type) => `/pieces/cburnett/${color}${PIECE_CODE[type]}.svg`;

export class Board {
  constructor(host, { onMove, orientation = 'w' } = {}) {
    this.host = host;
    this.onMove = onMove || (() => {});
    this.orientation = orientation;
    this.state = null;
    this.selected = null;
    this.targets = [];
    this.lastMove = null;
    this.hint = null;
    this.interactive = true;
    this.promo = null;
    this.el = document.createElement('div');
    this.el.className = 'board';
    this.el.setAttribute('role', 'grid');
    this.el.setAttribute('aria-label', 'Chess board');
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.host.append(this.el);
  }

  setOrientation(o) {
    this.orientation = o === 'b' ? 'b' : 'w';
    this.render();
  }

  clearSelection() {
    this.selected = null;
    this.targets = [];
    this.render();
  }

  // extra: { lastMove, hint: move, interactive, checkSq }
  setState(state, extra = {}) {
    const changed = this.state !== state;
    this.state = state;
    if (changed) {
      this.selected = null;
      this.targets = [];
    }
    if (extra.lastMove !== undefined) this.lastMove = extra.lastMove;
    if (extra.hint !== undefined) this.hint = extra.hint;
    if (extra.interactive !== undefined) this.interactive = extra.interactive;
    this.render();
  }

  onClick(e) {
    const promoBtn = e.target.closest('[data-promo]');
    if (promoBtn && this.promo) {
      const type = Number(promoBtn.dataset.promo);
      const move = this.promo.candidates.find((m) => m.promo === type);
      this.promo = null;
      if (move) this.onMove(move);
      return;
    }
    if (!this.interactive || !this.state || this.promo) return;
    const sqEl = e.target.closest('.sq');
    if (!sqEl || sqEl.dataset.sq === undefined) return;
    this.clickSquare(Number(sqEl.dataset.sq));
  }

  clickSquare(sq) {
    const { board, turn } = this.state;
    if (this.selected !== null && this.targets.length) {
      const target = this.targets.find((t) => t.to === sq);
      if (target) {
        const candidates = this.targets.filter((t) => t.to === sq);
        this.selected = null;
        this.targets = [];
        if (candidates.length > 1 && candidates[0].promo) {
          this.promo = { candidates, color: pieceColor(candidates[0].piece) };
          this.render();
          return;
        }
        this.render();
        this.onMove(candidates[0]);
        return;
      }
    }
    const piece = board[sq];
    if (piece && pieceColor(piece) === turn) {
      if (this.selected === sq) {
        this.clearSelection();
        return;
      }
      this.selected = sq;
      this.targets = legalMoves(this.state).filter((m) => m.from === sq);
      this.render();
      return;
    }
    if (this.selected !== null) this.clearSelection();
  }

  flashBad() {
    this.el.classList.remove('bad');
    void this.el.offsetWidth;
    this.el.classList.add('bad');
  }

  render() {
    if (!this.state) return;
    const { board, turn } = this.state;
    const checkSq = inCheck(this.state, turn) ? findKing(board, turn) : -1;
    const frag = document.createDocumentFragment();
    const order = [];
    for (let i = 0; i < 64; i++) order.push(this.orientation === 'w' ? i : 63 - i);

    order.forEach((sq, pos) => {
      const row = Math.floor(pos / 8);
      const col = pos % 8;
      const r = sq >> 3;
      const f = sq & 7;
      const piece = board[sq];
      const classes = ['sq', (r + f) % 2 === 0 ? 'light' : 'dark'];
      if (!this.interactive) classes.push('static');
      if (this.selected === sq) classes.push('selected');
      if (this.lastMove && (this.lastMove.from === sq || this.lastMove.to === sq)) classes.push('last');
      if (this.hint && (this.hint.from === sq || this.hint.to === sq)) classes.push('hint');
      if (sq === checkSq) classes.push('check');
      if (this.targets.some((t) => t.to === sq)) {
        classes.push(piece || this.targets.find((t) => t.to === sq).ep ? 'capture' : 'target');
      }
      const kids = [];
      if (piece) {
        kids.push(h('img', {
          class: 'piece',
          src: pieceSrc(pieceColor(piece), pieceType(piece)),
          alt: '',
          draggable: 'false',
          'aria-hidden': 'true'
        }));
      }
      const name = squareName(sq);
      if (row === 7) kids.push(h('span', { class: 'cf' }, name[0]));
      if (col === 0) kids.push(h('span', { class: 'cr' }, name[1]));
      const btn = h('button', {
        type: 'button',
        class: classes.join(' '),
        dataset: { sq: String(sq) },
        'aria-label': piece ? `${pieceColor(piece) === 'w' ? 'White' : 'Black'} piece on ${name}` : `Square ${name}`
      }, ...kids);
      frag.append(btn);
    });

    this.el.replaceChildren(frag);
    if (this.promo) {
      const row = h('div', { class: 'promo-row' },
        ...[5, 4, 3, 2].map((t) =>
          h('button', {
            type: 'button',
            class: 'promo-btn',
            dataset: { promo: String(t) },
            'aria-label': `Promote to ${PIECE_NAME[t]}`
          }, h('img', {
            class: 'piece',
            src: pieceSrc(this.promo.color, t),
            alt: '',
            draggable: 'false'
          }))
        )
      );
      this.el.append(h('div', { class: 'board-promo' }, row));
    }
  }
}

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
