import { api, onUnauth } from './api.js';
import { h, icon, errorBox } from './ui.js';
import authView from './views/auth.js';
import todayView from './views/today.js';
import tacticsView from './views/tactics.js';
import openingsView from './views/openings.js';
import playView from './views/play.js';
import clockView from './views/clock.js';
import planView from './views/plan.js';
import progressView from './views/progress.js';

const NAV = [
  { id: 'today', label: 'Today', kicker: '01' },
  { id: 'tactics', label: 'Tactics', kicker: '02' },
  { id: 'openings', label: 'Openings', kicker: '03' },
  { id: 'play', label: 'Play bot', kicker: '04' },
  { id: 'clock', label: 'Clock', kicker: '05' },
  { id: 'plan', label: 'Plan', kicker: '06' },
  { id: 'progress', label: 'Progress', kicker: '07' }
];

const VIEWS = {
  today: todayView,
  tactics: tacticsView,
  openings: openingsView,
  play: playView,
  clock: clockView,
  plan: planView,
  progress: progressView
};

export const app = { bootstrap: null, settings: null, rating: null, levels: [] };
let currentCleanup = null;

export function navigate(path) {
  const next = `#/${path}`;
  if (location.hash === next) route();
  else location.hash = next;
}

async function reload() {
  const b = await api.get('/api/bootstrap');
  app.bootstrap = b;
  app.settings = b.settings;
  app.rating = b.rating;
  app.levels = b.levels || [];
  paintSide();
}

function paintSide() {
  const num = document.getElementById('side-rating');
  const fill = document.getElementById('side-goal-fill');
  const note = document.getElementById('side-goal-note');
  if (!num || !fill || !note || !app.rating) return;
  const r = app.rating;
  num.textContent = String(r.value);
  num.classList.toggle('up', r.value >= r.goal);
  const p = Math.max(0, Math.min(100, Math.round(((r.value - r.start) / (r.goal - r.start)) * 100)));
  fill.style.width = `${p}%`;
  note.textContent = r.value >= r.goal ? 'Goal reached — keep climbing.' : `Goal ${r.goal} · ${r.goal - r.value} to go`;
}

function setActive(id) {
  document.querySelectorAll('.nav-item').forEach((a) => a.classList.toggle('active', a.dataset.nav === id));
  const item = NAV.find((n) => n.id === id) || NAV[0];
  const t = document.getElementById('view-title');
  const k = document.getElementById('view-kicker');
  if (t) t.textContent = item.label;
  if (k) k.textContent = item.kicker;
}

async function route() {
  if (!app.bootstrap) return;
  const hash = location.hash.replace(/^#\/?/, '') || 'today';
  const [id, ...rest] = hash.split('/');
  const viewId = VIEWS[id] ? id : 'today';
  const view = VIEWS[viewId];
  if (typeof currentCleanup === 'function') currentCleanup();
  currentCleanup = null;
  const main = document.getElementById('view');
  if (!main) return;
  setActive(viewId);
  main.replaceChildren(h('div', { class: 'loading' }, 'Loading...'));
  const ctx = { app, navigate, reload, params: rest };
  try {
    const res = await view(ctx);
    if (res && res.el) {
      main.replaceChildren(res.el);
      currentCleanup = res.cleanup || null;
    } else {
      main.replaceChildren(res);
    }
  } catch (err) {
    if (err.message !== 'unauthorized') main.replaceChildren(errorBox(err));
  }
  window.scrollTo(0, 0);
}

async function logout() {
  try {
    await api.post('/api/auth/logout');
  } catch {}
  app.bootstrap = null;
  location.hash = '';
  boot();
}

function buildShell() {
  const root = document.getElementById('app');
  root.replaceChildren(
    h('div', { class: 'app' },
      h('aside', { class: 'sidebar' },
        h('a', { class: 'brand', href: '#/today' },
          h('div', { class: 'brand-mark' }, '\u265E'),
          h('div', {},
            h('div', { class: 'brand-title' }, 'CHESS'),
            h('div', { class: 'brand-goal' }, '500 \u2192 1200')
          )
        ),
        h('nav', { class: 'nav', 'aria-label': 'Sections' },
          ...NAV.map((item) =>
            h('a', { class: 'nav-item', href: `#/${item.id}`, dataset: { nav: item.id } },
              h('span', { class: 'nav-kicker' }, item.kicker),
              h('span', {}, item.label)
            )
          )
        ),
        h('div', { class: 'side-foot' },
          h('div', { class: 'side-rating' },
            h('div', { class: 'kicker' }, 'EST. RATING'),
            h('div', { class: 'side-rating-num', id: 'side-rating' }, '...'),
            h('div', { class: 'goal-track' }, h('span', { id: 'side-goal-fill', style: { width: '0%' } })),
            h('div', { class: 'tiny muted', id: 'side-goal-note', style: { marginTop: '6px' } }, 'Goal 1200')
          ),
          h('button', { class: 'btn small ghost', type: 'button', onclick: logout }, h('span', { html: icon('logout', 14) }), 'Log out')
        )
      ),
      h('main', { class: 'main' },
        h('header', { class: 'topbar' },
          h('span', { class: 'topbar-kicker', id: 'view-kicker' }, '01'),
          h('h1', { class: 'topbar-title', id: 'view-title' }, 'Today')
        ),
        h('div', { class: 'view', id: 'view' })
      )
    )
  );
  paintSide();
}

async function enterApp() {
  await reload();
  buildShell();
  if (!location.hash) location.hash = '#/today';
  await route();
}

async function boot() {
  try {
    const me = await api.get('/api/me');
    if (!me.authed) {
      document.getElementById('app').replaceChildren(authView({ hasPassword: me.hasPassword, onDone: enterApp }));
      return;
    }
    await enterApp();
  } catch (err) {
    document.getElementById('app').replaceChildren(h('div', { class: 'auth-wrap' }, errorBox(err)));
  }
}

onUnauth(() => {
  if (!document.querySelector('.auth-card')) boot();
});

window.addEventListener('hashchange', route);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

boot();
