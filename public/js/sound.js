// Synthesised chess sounds (Web Audio): no audio files, no dependency.
// The set follows chess.com's: move, capture, castle, check, promote, illegal
// and the game-end stings. Sounds are short filtered noise + sine blips.

import { cloneState, applyMove, inCheck, pieceColor } from './chess/engine.js';

let ctx = null;
let enabled = true;

export function setSoundEnabled(on) { enabled = on !== false; }
export function soundEnabled() { return enabled; }

function audio() {
  if (!enabled) return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

// Safari/iOS only allows audio after a user gesture: create/resume the context
// on the first pointer or key press anywhere in the page.
function unlock() { audio(); }
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('touchend', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
}

// A wooden knock: a short filtered noise click plus a falling sine body.
function knock(ac, t, { freq = 190, to = 110, dur = 0.09, gain = 0.4, noise = 0.5, center = 900 } = {}) {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.02);

  if (!noise) return;
  const len = Math.max(1, Math.floor(ac.sampleRate * 0.05));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = center;
  bp.Q.value = 0.8;
  const ng = ac.createGain();
  ng.gain.setValueAtTime(gain * noise, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  src.connect(bp);
  bp.connect(ng);
  ng.connect(ac.destination);
  src.start(t);
  src.stop(t + 0.06);
}

function tone(ac, t, freq, dur, { type = 'sine', gain = 0.25, to = null } = {}) {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export function playSfx(kind) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  switch (kind) {
    case 'capture':
      knock(ac, t, { freq: 140, to: 70, dur: 0.12, gain: 0.5, center: 650 });
      knock(ac, t + 0.045, { freq: 120, to: 65, dur: 0.1, gain: 0.32, center: 520 });
      break;
    case 'castle':
      knock(ac, t, {});
      knock(ac, t + 0.09, { freq: 170, to: 100 });
      break;
    case 'check':
      knock(ac, t, {});
      tone(ac, t + 0.09, 988, 0.09, { gain: 0.18 });
      tone(ac, t + 0.18, 1319, 0.13, { gain: 0.18 });
      break;
    case 'promote':
      [523, 659, 784, 1047].forEach((f, i) => tone(ac, t + i * 0.055, f, 0.1, { gain: 0.16 }));
      break;
    case 'illegal':
      tone(ac, t, 150, 0.13, { type: 'square', gain: 0.09 });
      tone(ac, t + 0.07, 120, 0.13, { type: 'square', gain: 0.09 });
      break;
    case 'win':
      [523, 659, 784, 1047].forEach((f, i) => tone(ac, t + i * 0.11, f, i === 3 ? 0.35 : 0.14, { gain: 0.18 }));
      break;
    case 'lose':
      [392, 330, 262].forEach((f, i) => tone(ac, t + i * 0.15, f, 0.2, { gain: 0.16 }));
      break;
    case 'draw':
      tone(ac, t, 440, 0.14, { gain: 0.16 });
      tone(ac, t + 0.16, 440, 0.2, { gain: 0.16 });
      break;
    case 'move':
    default:
      knock(ac, t, {});
      break;
  }
}

// Pick the sound for a move, given the position before it. In the sandbox a
// piece of the side not to move can move, so flip the turn first when needed.
export function soundFor(state, move) {
  try {
    const st = cloneState(state);
    const c = pieceColor(move.piece);
    if (st.turn !== c) {
      st.turn = c;
      st.ep = -1;
    }
    applyMove(st, move);
    if (inCheck(st, st.turn)) return 'check';
  } catch {}
  if (move.castle) return 'castle';
  if (move.promo) return 'promote';
  if (move.captured) return 'capture';
  return 'move';
}
