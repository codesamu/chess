import { h, icon, toast } from '../ui.js';

const PRESETS = [
  { label: '1+0', min: 1, inc: 0 },
  { label: '3+2', min: 3, inc: 2 },
  { label: '5+3', min: 5, inc: 3 },
  { label: '10+5', min: 10, inc: 5 },
  { label: '15+10', min: 15, inc: 10 },
  { label: '30+0', min: 30, inc: 0 }
];

const STORE_KEY = 'chess.clock.v1';
const LOW_MS = 20000;

function fmt(ms) {
  const clamped = Math.max(0, ms);
  const totalSec = Math.floor(clamped / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (clamped < LOW_MS) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${m}:${String(s).padStart(2, '0')}.${tenths}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function clockView() {
  let saved = { min: 10, inc: 5 };
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (raw && Number.isFinite(raw.min) && Number.isFinite(raw.inc)) saved = raw;
  } catch {}

  let baseMs = Math.round(saved.min * 60000);
  let incMs = Math.round(saved.inc * 1000);
  let whiteMs = baseMs;
  let blackMs = baseMs;
  let active = 'w';
  let running = false;
  let flagged = null;
  let ticker = null;
  let lastStamp = 0;
  let soundOn = true;

  const whiteFace = h('div', { class: 'clock-face', role: 'button', tabindex: '0' });
  const blackFace = h('div', { class: 'clock-face', role: 'button', tabindex: '0' });
  const statusEl = h('div', { class: 'clock-status' }, 'Tap the other clock after you move. Space does the same.');
  const presetsEl = h('div', { class: 'row' });
  const minInput = h('input', { class: 'input', type: 'number', min: '1', max: '180', step: '1', value: String(saved.min) });
  const incInput = h('input', { class: 'input', type: 'number', min: '0', max: '60', step: '1', value: String(saved.inc) });
  const startBtn = h('button', { class: 'btn primary small', type: 'button', onclick: toggleStart }, 'Start');
  const resetBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: () => reset(true) }, h('span', { html: icon('refresh', 14) }), 'Reset');
  const soundBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: toggleSound }, 'Sound on');

  function beep(times = 1) {
    if (!soundOn) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ac = new AC();
      const now = ac.currentTime;
      for (let i = 0; i < times; i++) {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'square';
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.0001, now + i * 0.22);
        gain.gain.exponentialRampToValueAtTime(0.2, now + i * 0.22 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.22 + 0.16);
        osc.connect(gain).connect(ac.destination);
        osc.start(now + i * 0.22);
        osc.stop(now + i * 0.22 + 0.18);
      }
      setTimeout(() => ac.close().catch(() => {}), 1200);
    } catch {}
  }

  function remaining(color) {
    if (color !== active || !running) return color === 'w' ? whiteMs : blackMs;
    const elapsed = Date.now() - lastStamp;
    return Math.max(0, (color === 'w' ? whiteMs : blackMs) - elapsed);
  }

  function settle() {
    if (!running) return;
    const now = Date.now();
    const elapsed = now - lastStamp;
    if (active === 'w') whiteMs = Math.max(0, whiteMs - elapsed);
    else blackMs = Math.max(0, blackMs - elapsed);
    lastStamp = now;
  }

  function paint() {
    const wShow = flagged === 'w' ? 0 : remaining('w');
    const bShow = flagged === 'b' ? 0 : remaining('b');
    whiteFace.className = `clock-face${active === 'w' && (running || !flagged) ? ' active' : ''}${wShow < LOW_MS && wShow > 0 ? ' low' : ''}${flagged === 'w' ? ' flagged' : ''}`;
    blackFace.className = `clock-face${active === 'b' && (running || !flagged) ? ' active' : ''}${bShow < LOW_MS && bShow > 0 ? ' low' : ''}${flagged === 'b' ? ' flagged' : ''}`;
    whiteFace.replaceChildren(
      h('div', { class: 'clock-name' },
        h('span', { class: 'kicker' }, 'WHITE'),
        h('span', { class: 'tag' }, running && active === 'w' && !flagged ? 'TO MOVE' : '')
      ),
      h('div', { class: 'clock-time' }, fmt(wShow)),
      h('div', { class: 'tiny mono muted' }, `${Math.round(baseMs / 60000)} + ${incMs / 1000} \u00b7 tap to switch`)
    );
    blackFace.replaceChildren(
      h('div', { class: 'clock-name' },
        h('span', { class: 'kicker' }, 'BLACK'),
        h('span', { class: 'tag' }, running && active === 'b' && !flagged ? 'TO MOVE' : '')
      ),
      h('div', { class: 'clock-time' }, fmt(bShow)),
      h('div', { class: 'tiny mono muted' }, `${Math.round(baseMs / 60000)} + ${incMs / 1000} \u00b7 tap to switch`)
    );
    startBtn.textContent = running ? 'Pause' : flagged ? 'New game' : whiteMs === baseMs && blackMs === baseMs ? 'Start' : 'Resume';
    if (flagged) {
      statusEl.textContent = `${flagged === 'w' ? 'White' : 'Black'} ran out of time \u2014 ${flagged === 'w' ? 'Black' : 'White'} wins. Press Reset for a new game.`;
    } else if (running) {
      statusEl.textContent = `${active === 'w' ? 'White' : 'Black'} to move. Tap the other clock after the move (Space).`;
    } else if (whiteMs < baseMs || blackMs < baseMs) {
      statusEl.textContent = 'Paused. Press Start to resume.';
    } else {
      statusEl.textContent = 'Tap the other clock after you move. Space does the same.';
    }
  }

  function loop() {
    if (!running) return;
    const now = Date.now();
    const elapsed = now - lastStamp;
    if (elapsed > 200) lastStamp = now - 200;
    const left = remaining(active);
    if (left <= 0) {
      settle();
      if (active === 'w') whiteMs = 0;
      else blackMs = 0;
      running = false;
      flagged = active;
      stopTicker();
      beep(3);
      paint();
      return;
    }
    paint();
  }

  function startTicker() {
    stopTicker();
    ticker = setInterval(loop, 100);
  }
  function stopTicker() {
    if (ticker) clearInterval(ticker);
    ticker = null;
  }

  function start() {
    if (flagged) reset(false);
    running = true;
    lastStamp = Date.now();
    startTicker();
    paint();
  }

  function toggleStart() {
    if (running) {
      settle();
      running = false;
      stopTicker();
      paint();
    } else {
      start();
    }
  }

  // A player who just moved taps their own clock: their clock gets the
  // increment and the other clock starts running.
  function press(color) {
    if (flagged) return;
    if (!running) {
      if (color === active) {
        start();
      }
      return;
    }
    if (color === active) return;
    settle();
    if (active === 'w') whiteMs += incMs;
    else blackMs += incMs;
    active = color;
    lastStamp = Date.now();
    paint();
  }

  function reset(confirmMsg) {
    if (confirmMsg && (whiteMs < baseMs || blackMs < baseMs) && running) {
      // still reset, no dialog: the button is explicit
    }
    running = false;
    flagged = null;
    stopTicker();
    whiteMs = baseMs;
    blackMs = baseMs;
    active = 'w';
    paint();
  }

  function setPreset(min, inc) {
    baseMs = Math.round(min * 60000);
    incMs = Math.round(inc * 1000);
    saved = { min, inc };
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(saved));
    } catch {}
    minInput.value = String(min);
    incInput.value = String(inc);
    reset(false);
    renderPresets();
  }

  function renderPresets() {
    presetsEl.replaceChildren(
      ...PRESETS.map((p) =>
        h('button', {
          type: 'button',
          class: `chip${p.min === saved.min && p.inc === saved.inc ? ' active' : ''}`,
          onclick: () => setPreset(p.min, p.inc)
        }, p.label)
      )
    );
  }

  function applyCustom() {
    const min = Math.max(1, Math.min(180, Math.floor(Number(minInput.value) || 1)));
    const inc = Math.max(0, Math.min(60, Math.floor(Number(incInput.value) || 0)));
    setPreset(min, inc);
    toast(`Clock set: ${min} + ${inc}`);
  }

  function toggleSound() {
    soundOn = !soundOn;
    soundBtn.textContent = soundOn ? 'Sound on' : 'Sound off';
  }

  function onKey(e) {
    if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (!running) start();
      else press(active === 'w' ? 'b' : 'w');
    } else if (e.key === 'p' || e.key === 'P') {
      toggleStart();
    } else if (e.key === 'r' || e.key === 'R') {
      reset(false);
    }
  }
  window.addEventListener('keydown', onKey);

  whiteFace.addEventListener('click', () => press('w'));
  blackFace.addEventListener('click', () => press('b'));
  whiteFace.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') press('w');
  });
  blackFace.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') press('b');
  });

  renderPresets();
  paint();

  const el = h('div', { class: 'clock-stage stack' },
    h('div', { class: 'row' },
      h('span', { class: 'kicker' }, 'PRESETS'),
      presetsEl
    ),
    blackFace,
    h('div', { class: 'clock-mid' },
      statusEl,
      h('div', { class: 'controls-row' }, startBtn, resetBtn, soundBtn)
    ),
    whiteFace,
    h('div', { class: 'card stack-s' },
      h('div', { class: 'kicker' }, 'CUSTOM TIME'),
      h('div', { class: 'row', style: { alignItems: 'flex-end' } },
        h('div', { class: 'field', style: { width: '130px' } }, h('label', {}, 'Minutes'), minInput),
        h('div', { class: 'field', style: { width: '130px' } }, h('label', {}, 'Increment (s)'), incInput),
        h('button', { class: 'btn small', type: 'button', onclick: applyCustom }, 'Set clock')
      ),
      h('p', { class: 'tiny muted' }, 'For a real board: set the time, press Start, then tap the other player\u2019s clock after each move. The clock of the player who just moved gets the increment. Keys: Space = move made, P = pause, R = reset. The clock lives in this browser only and is not saved to your progress.')
    )
  );

  return {
    el,
    cleanup() {
      stopTicker();
      window.removeEventListener('keydown', onKey);
    }
  };
}
