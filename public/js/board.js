// The interactive board used by play, openings and tactics.
// It does not own the position: the host view owns the state and re-renders
// the board after it applies a move in onMove(move).
//
// A move is made either by clicking (piece, then target square) or by dragging
// the piece onto a target square, like chess.com. Pointer events cover mouse,
// pen and touch; the dragged piece is a floating copy that follows the pointer.

import { legalMoves, pieceColor, pieceType, squareName, findKing, inCheck, cloneState } from './chess/engine.js';

// SVG piece images (cburnett set, CC BY-SA 3.0) instead of Unicode glyphs: glyphs
// come from whatever symbol font the device has, and on some devices they are tiny,
// hollow or missing, so a piece can be almost invisible.
const PIECE_CODE = { 1: 'P', 2: 'N', 3: 'B', 4: 'R', 5: 'Q', 6: 'K' };
const PIECE_NAME = { 1: 'pawn', 2: 'knight', 3: 'bishop', 4: 'rook', 5: 'queen', 6: 'king' };
const pieceSrc = (color, type) => `/pieces/cburnett/${color}${PIECE_CODE[type]}.svg`;
const DRAG_START_PX = 5;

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
    this.badge = null; // { sq, type, text, label } — verdict mark on a square (review)
    this.interactive = true;
    this.freeMove = false; // sandbox: any piece of either colour can be moved
    this.promo = null;
    this.drag = null;
    this.dragOrigin = null;
    this.justDragged = false;
    this.el = document.createElement('div');
    this.el.className = 'board';
    this.el.setAttribute('role', 'grid');
    this.el.setAttribute('aria-label', 'Chess board');
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerUp = this.onPointerUp.bind(this);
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

  // extra: { lastMove, hint: move, badge: {sq, type, text, label}, interactive }
  setState(state, extra = {}) {
    const changed = this.state !== state;
    this.state = state;
    if (changed) {
      this.selected = null;
      this.targets = [];
    }
    if (extra.lastMove !== undefined) this.lastMove = extra.lastMove;
    if (extra.hint !== undefined) this.hint = extra.hint;
    if (extra.badge !== undefined) this.badge = extra.badge;
    if (extra.interactive !== undefined) this.interactive = extra.interactive;
    if (extra.freeMove !== undefined) this.freeMove = extra.freeMove;
    this.render();
  }

  onClick(e) {
    if (this.justDragged) return;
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

  // Legal moves from sq for the piece on it. In freeMove mode a piece of the
  // side not to move is evaluated as if it were that side's turn.
  legalFrom(sq) {
    const st = this.state;
    const piece = st.board[sq];
    if (!piece) return [];
    const c = pieceColor(piece);
    if (c === st.turn) return legalMoves(st).filter((m) => m.from === sq);
    if (!this.freeMove) return [];
    const alt = cloneState(st);
    alt.turn = c;
    alt.ep = -1;
    return legalMoves(alt).filter((m) => m.from === sq);
  }

  clickSquare(sq) {
    const { board, turn } = this.state;
    if (this.selected !== null && this.targets.length) {
      const target = this.targets.find((t) => t.to === sq);
      if (target) {
        this.applyTarget(sq);
        return;
      }
    }
    const piece = board[sq];
    if (piece && (this.freeMove || pieceColor(piece) === turn)) {
      if (this.selected === sq) {
        this.clearSelection();
        return;
      }
      this.selected = sq;
      this.targets = this.legalFrom(sq);
      this.render();
      return;
    }
    if (this.selected !== null) this.clearSelection();
  }

  // Play the move onto sq, or open the promotion picker when there is a choice.
  // Shared by click-to-move and drag-and-drop.
  applyTarget(sq) {
    const candidates = this.targets.filter((t) => t.to === sq);
    if (!candidates.length) return;
    this.selected = null;
    this.targets = [];
    if (candidates.length > 1 && candidates[0].promo) {
      this.promo = { candidates, color: pieceColor(candidates[0].piece) };
      this.render();
      return;
    }
    this.render();
    this.onMove(candidates[0]);
  }

  // ── drag and drop ─────────────────────────────────────────────
  onPointerDown(e) {
    if (!this.interactive || !this.state || this.promo || e.button > 0) return;
    const sqEl = e.target.closest('.sq');
    if (!sqEl || sqEl.dataset.sq === undefined) return;
    const sq = Number(sqEl.dataset.sq);
    const piece = this.state.board[sq];
    if (!piece || (!this.freeMove && pieceColor(piece) !== this.state.turn)) return;
    const rect = sqEl.getBoundingClientRect();
    this.drag = {
      from: sq,
      piece,
      startX: e.clientX,
      startY: e.clientY,
      size: rect.width,
      active: false,
      el: null
    };
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  onPointerMove(e) {
    const d = this.drag;
    if (!d) return;
    if (!d.active) {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < DRAG_START_PX) return;
      d.active = true;
      this.dragOrigin = d.from;
      this.selected = d.from;
      this.targets = this.legalFrom(d.from);
      this.render();
      const img = document.createElement('img');
      img.className = 'drag-piece';
      img.src = pieceSrc(pieceColor(d.piece), pieceType(d.piece));
      img.alt = '';
      img.draggable = false;
      img.style.width = `${d.size}px`;
      img.style.height = `${d.size}px`;
      document.body.append(img);
      d.el = img;
    }
    if (e.cancelable) e.preventDefault();
    d.el.style.transform = `translate(${e.clientX - d.size / 2}px, ${e.clientY - d.size / 2}px)`;
  }

  onPointerUp(e) {
    const d = this.drag;
    if (!d) return;
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.drag = null;
    if (!d.active) return; // a plain click: onClick handles it
    // The click that follows this pointerup belongs to the drag, not to a square.
    this.justDragged = true;
    setTimeout(() => { this.justDragged = false; }, 0);
    if (d.el) d.el.remove();
    this.dragOrigin = null;

    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const sqEl = hit && hit.closest ? hit.closest('.sq') : null;
    const to = sqEl && sqEl.dataset.sq !== undefined ? Number(sqEl.dataset.sq) : -1;

    if (to === d.from) {
      // Dropped where it started: keep the piece selected, ready for a click target.
      this.render();
      return;
    }
    if (to >= 0 && this.targets.some((t) => t.to === to)) {
      this.applyTarget(to);
      return;
    }
    // Dropped on another own piece: select that piece. Anything else snaps back.
    const other = to >= 0 ? this.state.board[to] : 0;
    if (other && pieceColor(other) === this.state.turn) {
      this.selected = to;
      this.targets = this.legalFrom(to);
    }
    this.render();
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
      if (this.dragOrigin === sq) classes.push('drag-origin');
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
      const b = this.badge;
      if (b && b.sq === sq) {
        kids.push(h('span', { class: `sq-badge ${b.type}${String(b.text).length > 1 ? ' wide' : ''}` }, b.text));
      }
      const label = piece ? `${pieceColor(piece) === 'w' ? 'White' : 'Black'} piece on ${name}` : `Square ${name}`;
      const btn = h('button', {
        type: 'button',
        class: classes.join(' '),
        dataset: { sq: String(sq) },
        'aria-label': b && b.sq === sq && b.label ? `${label}, ${b.label}` : label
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
