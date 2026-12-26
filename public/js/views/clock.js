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

// Mobile-first chess clock: two big tap zones stacked like a real clock.
// The player who has just moved taps their own (highlighted) clock: their
// clock stops, gets the increment, and the opponent's clock starts running.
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

  function other(color) {
    return color === 'w' ? 'b' : 'w';
  }

  function fresh() {
    return whiteMs === baseMs && blackMs === baseMs && !running && !flagged;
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

  // ── faces (built once, text updated in paint) ───────────────
  function makeFace(color) {
    const tag = h('span', { class: 'clock-tag' });
    const time = h('div', { class: 'clock-time' }, fmt(baseMs));
    const foot = h('div', { class: 'clock-foot' });
    const el = h('button', { type: 'button', class: `clock-face ${color === 'w' ? 'white' : 'black'}`, onclick: () => press(color) },
      h('div', { class: 'clock-name' },
        h('span', { class: 'clock-name-text' }, color === 'w' ? 'White' : 'Black'),
        tag
      ),
      time,
      foot
    );
    return { el, tag, time, foot, color, lastTime: '', lastTag: '', lastFoot: '', lastClass: '' };
  }
  const whiteFace = makeFace('w');
  const blackFace = makeFace('b');
  const faces = { w: whiteFace, b: blackFace };

  const faceHint = (color) => {
    const f = faces[color];
    const show = flagged === color ? 0 : remaining(color);
    const isActive = (running || !fresh()) && active === color && !flagged;
    const cls = `clock-face ${color === 'w' ? 'white' : 'black'}${isActive ? ' active' : ''}${show < LOW_MS && show > 0 && !flagged ? ' low' : ''}${flagged === color ? ' flagged' : ''}`;
    if (f.el.className !== cls) f.el.className = cls;
    const t = fmt(show);
    if (f.lastTime !== t) {
      f.time.textContent = t;
      f.lastTime = t;
    }
    const tagText = flagged === color ? 'Time up' : isActive ? (running ? 'To move' : 'Paused') : '';
    if (f.lastTag !== tagText) {
      f.tag.textContent = tagText;
      f.tag.classList.toggle('on', Boolean(tagText));
      f.lastTag = tagText;
    }
    const footText = `${Math.round(baseMs / 60000)} min + ${incMs / 1000} sec`;
    if (f.lastFoot !== footText) {
      f.foot.textContent = footText;
      f.lastFoot = footText;
    }
    const label = `${color === 'w' ? 'White' : 'Black'} clock, ${fmt(show)}${isActive ? ', to move' : ''}`;
    f.el.setAttribute('aria-label', label);
  };

  const statusEl = h('div', { class: 'clock-status' });
  const presetsEl = h('div', { class: 'clock-presets' });
  const minInput = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: '1', max: '180', step: '1', value: String(saved.min), 'aria-label': 'Minutes' });
  const incInput = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: '0', max: '60', step: '1', value: String(saved.inc), 'aria-label': 'Increment in seconds' });
  const startBtn = h('button', { class: 'btn primary clock-start', type: 'button', onclick: toggleStart }, 'Start');
  const resetBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => reset() }, h('span', { html: icon('refresh', 15) }), 'Reset');
  const soundBtn = h('button', { class: 'btn ghost', type: 'button', onclick: toggleSound }, 'Sound on');

  function paint() {
    faceHint('w');
    faceHint('b');
    startBtn.textContent = running ? 'Pause' : flagged ? 'New game' : fresh() ? 'Start' : 'Resume';
    if (flagged) {
      statusEl.textContent = `${flagged === 'w' ? 'White' : 'Black'} ran out of time \u2014 ${other(flagged) === 'w' ? 'White' : 'Black'} wins.`;
    } else if (running) {
      const w = active === 'w' ? 'White' : 'Black';
      statusEl.textContent = `${w} to move \u2014 tap the highlighted clock after the move.`;
    } else if (!fresh()) {
      statusEl.textContent = 'Paused. Press Resume to continue.';
    } else {
      statusEl.textContent = 'Tap Start or a clock to begin. Tap the highlighted clock after each move.';
    }
  }

  function loop() {
    if (!running) return;
    // Time is always read from Date.now(), never counted in ticks, so a slow or
    // throttled timer (phone in low power mode) still counts down correctly.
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
    if (flagged) reset();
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

  // Tap the running player's clock after they have moved: their clock stops
  // and gets the increment, the opponent's clock starts.
  function press(color) {
    if (flagged) return;
    if (!running) {
      if (!fresh()) return; // paused mid-game: use Resume
      active = color;
      start();
      return;
    }
    if (color !== active) return;
    settle();
    if (active === 'w') whiteMs += incMs;
    else blackMs += incMs;
    active = other(active);
    lastStamp = Date.now();
    paint();
  }

  function reset() {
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
    reset();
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
      else press(active);
    } else if (e.key === 'p' || e.key === 'P') {
      toggleStart();
    } else if (e.key === 'r' || e.key === 'R') {
      reset();
    }
  }
  window.addEventListener('keydown', onKey);
  // Catch up at once when the tab or phone screen wakes up again.
  function onVisible() {
    if (!document.hidden && running) loop();
  }
  document.addEventListener('visibilitychange', onVisible);

  function close() {
    if (history.length > 1) history.back();
    else location.hash = '#/today';
  }

  renderPresets();
  paint();

  const el = h('div', { class: 'clock-stage' },
    h('div', { class: 'clock-top' },
      h('span', { class: 'kicker' }, 'Clock'),
      h('button', { class: 'btn small ghost', type: 'button', onclick: close },
        h('span', { html: icon('back', 14) }), 'Back')
    ),
    h('div', { class: 'clock-setup' },
      presetsEl,
      h('div', { class: 'clock-custom' },
        h('label', {}, 'Min', minInput),
        h('label', {}, 'Inc', incInput),
        h('button', { class: 'btn small ghost', type: 'button', onclick: applyCustom }, 'Set')
      )
    ),
    blackFace.el,
    h('div', { class: 'clock-mid' },
      statusEl,
      h('div', { class: 'clock-controls' }, startBtn, resetBtn, soundBtn)
    ),
    whiteFace.el
  );

  return {
    el,
    cleanup() {
      stopTicker();
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVisible);
    }
  };
}
