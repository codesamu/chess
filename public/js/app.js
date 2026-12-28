import { api, onUnauth } from './api.js';
import { h, icon, errorBox, toast } from './ui.js';
import { setSoundEnabled } from './sound.js';
import authView from './views/auth.js';
import todayView from './views/today.js';
import openingsView from './views/openings.js';
import countersView from './views/counters.js';
import trapsView from './views/traps.js';
import gamesView from './views/games.js';
import playView from './views/play.js';
import reviewView from './views/review.js';
import scanView from './views/scan.js';
import sandboxView from './views/sandbox.js';
import notateView from './views/notate.js';
import clockView from './views/clock.js';
import planView from './views/plan.js';
import progressView from './views/progress.js';

// Grouped navigation, no numbered steps. Each group is a small label + its links.
const NAV = [
  {
    group: 'Learn',
    items: [
      { id: 'today', label: 'Home', icon: 'home', sub: 'Openings, counters and real games.' },
      { id: 'openings', label: 'Openings', icon: 'book', sub: 'Read the modern main lines.' },
      { id: 'counters', label: 'Counters', icon: 'shield', sub: 'How to meet the openings you face.' },
      { id: 'traps', label: 'Traps', icon: 'target', sub: 'Opening traps to learn and drill.' },
      { id: 'games', label: 'Real games', icon: 'games', sub: 'Annotated games and the plans behind them.' }
    ]
  },
  {
    group: 'Play',
    items: [
      { id: 'play', label: 'Play the bot', icon: 'bot', sub: 'Practise against a built-in engine.' },
      { id: 'review', label: 'Review', icon: 'target', sub: 'Check your own games move by move.' },
      { id: 'scan', label: 'Scan moves', icon: 'scan', sub: 'Upload an image of moves, OCR reads it, review with Stockfish.' },
      { id: 'sandbox', label: 'Sandbox', icon: 'sandbox', sub: 'Move any piece and see the best moves.' },
      { id: 'notate', label: 'Notate', icon: 'notate', sub: 'Write down a real game without hints, then review it.' },
      { id: 'clock', label: 'Clock', icon: 'clock', sub: 'A big-button clock for a real board.' }
    ]
  },
  {
    group: 'Track',
    items: [
      { id: 'plan', label: 'Study plan', icon: 'list', sub: '500 to 1200, in four phases.' },
      { id: 'progress', label: 'Progress', icon: 'chart', sub: 'What you have studied and played.' }
    ]
  }
];

const NAV_ITEMS = NAV.flatMap((g) => g.items);

const VIEWS = {
  today: todayView,
  openings: openingsView,
  counters: countersView,
  traps: trapsView,
  games: gamesView,
  play: playView,
  review: reviewView,
  scan: scanView,
  sandbox: sandboxView,
  notate: notateView,
  clock: clockView,
  plan: planView,
  progress: progressView
};

export const app = { bootstrap: null, settings: null, levels: [] };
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
  app.levels = b.levels || [];
  setSoundEnabled(app.settings.sound !== false);
  updateSoundBtn();
}

let soundBtnEl = null;
function updateSoundBtn() {
  if (soundBtnEl) soundBtnEl.textContent = app.settings && app.settings.sound === false ? 'Sound off' : 'Sound on';
}

async function toggleSound() {
  const next = !(app.settings && app.settings.sound !== false);
  setSoundEnabled(next);
  updateSoundBtn();
  try {
    const res = await api.post('/api/settings', { sound: next });
    if (res && res.settings) app.settings = res.settings;
  } catch {
    toast('Could not save the sound setting.');
  }
  setSoundEnabled(app.settings.sound !== false);
  updateSoundBtn();
}

function setActive(id) {
  document.body.classList.toggle('route-clock', id === 'clock');
  document.querySelectorAll('.nav-item').forEach((a) => a.classList.toggle('active', a.dataset.nav === id));
  const item = NAV_ITEMS.find((n) => n.id === id) || NAV_ITEMS[0];
  const t = document.getElementById('view-title');
  const s = document.getElementById('view-sub');
  if (t) t.textContent = item.label;
  if (s) s.textContent = item.sub || '';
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
          h('div', { class: 'brand-mark', html: icon('book', 22) }),
          h('div', {},
            h('div', { class: 'brand-title' }, 'CHESS'),
            h('div', { class: 'brand-goal' }, 'Learn · Play · Improve')
          )
        ),
        h('nav', { class: 'nav', 'aria-label': 'Sections' },
          ...NAV.map((group) =>
            h('div', { class: 'nav-group' },
              h('div', { class: 'nav-group-label' }, group.group),
              ...group.items.map((item) =>
                h('a', { class: 'nav-item', href: `#/${item.id}`, dataset: { nav: item.id } },
                  h('span', { class: 'nav-icon', html: icon(item.icon, 17) }),
                  h('span', {}, item.label)
                )
              )
            )
          )
        ),
        h('div', { class: 'side-foot' },
          h('div', { class: 'row' },
            soundBtnEl = h('button', { class: 'btn small ghost', type: 'button', onclick: toggleSound }, 'Sound on'),
            h('button', { class: 'btn small ghost', type: 'button', onclick: logout }, h('span', { html: icon('logout', 14) }), 'Log out')
          )
        )
      ),
      h('main', { class: 'main' },
        h('header', { class: 'topbar' },
          h('h1', { class: 'topbar-title', id: 'view-title' }, 'Home'),
          h('p', { class: 'topbar-sub', id: 'view-sub' }, '')
        ),
        h('div', { class: 'view', id: 'view' })
      )
    )
  );
}

async function enterApp() {
  await reload();
  buildShell();
  if (!location.hash) location.hash = '#/today';
  await route();
}

async function boot() {
  try { sessionStorage.removeItem('chess.retried'); } catch {}
  try {
    const me = await api.get('/api/me');
    if (!me.authed) {
      document.body.classList.remove('route-clock');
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

// Register the offline cache only after the app has rendered, so a broken or
// stale service worker can never stop the first paint.
boot().then(() => {
  try {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
    }
  } catch {} // old Safari in private mode can throw here
});
