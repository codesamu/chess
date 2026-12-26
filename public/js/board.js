// The interactive board used by play, openings and tactics.
// It does not own the position: the host view owns the state and re-renders
// the board after it applies a move in onMove(move).
//
// A move is made either by clicking (piece, then target square) or by dragging
// the piece onto a target square, like chess.com. Pointer events cover mouse,
// pen and touch; the dragged piece is a floating copy that follows the pointer.
//
// The 64 squares are built once and updated in place. Replacing the squares
// (and their piece <img> elements) on every render made the board flicker and
// sometimes go blank for a moment on Safari when a piece was picked up or a
// move was played, because the new images had to be painted again.

import { legalMoves, pieceColor, pieceType, squareName, findKing, inCheck, cloneState } from './chess/engine.js';
import { playSfx, soundFor } from './sound.js';

// SVG piece images (cburnett set, CC BY-SA 3.0) instead of Unicode glyphs: glyphs
// come from whatever symbol font the device has, and on some devices they are tiny,
// hollow or missing, so a piece can be almost invisible.
const PIECE_CODE = { 1: 'P', 2: 'N', 3: 'B', 4: 'R', 5: 'Q', 6: 'K' };
const PIECE_NAME = { 1: 'pawn', 2: 'knight', 3: 'bishop', 4: 'rook', 5: 'queen', 6: 'king' };
const pieceSrc = (color, type) => `/pieces/cburnett/${color}${PIECE_CODE[type]}.svg`;
const DRAG_START_PX = 5;

// Warm the browser's image cache for every piece so a piece that slides to a
// new square is already decoded.
if (typeof Image !== 'undefined') {
  for (const c of ['w', 'b']) {
    for (let t = 1; t <= 6; t++) {
      const im = new Image();
      im.src = pieceSrc(c, t);
    }
  }
}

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
    this.cells = null; // 64 square elements, built once by buildCells()
    this.promoEl = null;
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
    playSfx(soundFor(this.state, candidates[0]));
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
      // Clone the piece already on the board (decoded) instead of a new <img>,
      // so the dragged piece shows at once without a blank frame.
      const cell = this.cells ? this.cells[d.from] : null;
      let img;
      if (cell) {
        img = cell.img.cloneNode(false);
        img.style.display = '';
        img.removeAttribute('hidden');
      } else {
        img = document.createElement('img');
        img.src = pieceSrc(pieceColor(d.piece), pieceType(d.piece));
      }
      img.className = 'drag-piece';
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
    if (other && (this.freeMove || pieceColor(other) === this.state.turn)) {
      this.selected = to;
      this.targets = this.legalFrom(to);
      this.render();
      return;
    }
    if (to >= 0) playSfx('illegal');
    this.render();
  }

  flashBad() {
    this.el.classList.remove('bad');
    void this.el.offsetWidth;
    this.el.classList.add('bad');
  }

  // Create the 64 square buttons once. Each holds its piece image, the two
  // corner labels and the verdict badge; render() only flips their state.
  buildCells() {
    this.cells = [];
    this.el.replaceChildren();
    for (let sq = 0; sq < 64; sq++) {
      const img = h('img', { class: 'piece', alt: '', draggable: 'false', 'aria-hidden': 'true' });
      img.style.display = 'none';
      const cf = h('span', { class: 'cf' });
      cf.style.display = 'none';
      const cr = h('span', { class: 'cr' });
      cr.style.display = 'none';
      const badge = h('span', { class: 'sq-badge' });
      badge.style.display = 'none';
      const btn = h('button', {
        type: 'button', class: 'sq', dataset: { sq: String(sq) }, 'aria-label': `Square ${squareName(sq)}`
      }, img, cf, cr, badge);
      this.cells.push({ btn, img, cf, cr, badge, src: null });
      this.el.append(btn);
    }
  }

  render() {
    if (!this.state) return;
    if (!this.cells) this.buildCells();
    const { board, turn } = this.state;
    const checkSq = inCheck(this.state, turn) ? findKing(board, turn) : -1;
    const flip = this.orientation !== 'w';
    const b = this.badge;

    for (let sq = 0; sq < 64; sq++) {
      const cell = this.cells[sq];
      const pos = flip ? 63 - sq : sq;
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
      const target = this.targets.find((t) => t.to === sq);
      if (target) classes.push(piece || target.ep ? 'capture' : 'target');
      cell.btn.className = classes.join(' ');
      cell.btn.style.order = String(pos);

      const name = squareName(sq);
      const label = piece ? `${pieceColor(piece) === 'w' ? 'White' : 'Black'} piece on ${name}` : `Square ${name}`;
      cell.btn.setAttribute('aria-label', b && b.sq === sq && b.label ? `${label}, ${b.label}` : label);

      if (piece) {
        const src = pieceSrc(pieceColor(piece), pieceType(piece));
        if (cell.src !== src) {
          cell.img.src = src;
          cell.src = src;
        }
        if (cell.img.style.display === 'none') cell.img.style.display = '';
      } else if (cell.img.style.display !== 'none') {
        cell.img.style.display = 'none';
      }

      const showFile = row === 7;
      if ((cell.cf.style.display === 'none') === showFile) cell.cf.style.display = showFile ? '' : 'none';
      if (showFile && cell.cf.textContent !== name[0]) cell.cf.textContent = name[0];
      const showRank = col === 0;
      if ((cell.cr.style.display === 'none') === showRank) cell.cr.style.display = showRank ? '' : 'none';
      if (showRank && cell.cr.textContent !== name[1]) cell.cr.textContent = name[1];

      if (b && b.sq === sq) {
        cell.badge.className = `sq-badge ${b.type}${String(b.text).length > 1 ? ' wide' : ''}`;
        if (cell.badge.textContent !== String(b.text)) cell.badge.textContent = b.text;
        if (cell.badge.style.display === 'none') cell.badge.style.display = '';
      } else if (cell.badge.style.display !== 'none') {
        cell.badge.style.display = 'none';
        cell.badge.textContent = '';
      }
    }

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
      const overlay = h('div', { class: 'board-promo' }, row);
      if (this.promoEl) this.promoEl.replaceWith(overlay);
      else this.el.append(overlay);
      this.promoEl = overlay;
    } else if (this.promoEl) {
      this.promoEl.remove();
      this.promoEl = null;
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
