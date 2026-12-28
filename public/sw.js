const CACHE = 'chess-v33';

const ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/favicon.ico',
  '/icons/icon-32.png',
  '/icons/icon-180.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/fonts/instrument-sans-latin.woff2',
  '/fonts/instrument-sans-italic-latin.woff2',
  '/fonts/bricolage-grotesque-latin.woff2',
  '/pieces/cburnett/wK.svg',
  '/pieces/cburnett/wQ.svg',
  '/pieces/cburnett/wR.svg',
  '/pieces/cburnett/wB.svg',
  '/pieces/cburnett/wN.svg',
  '/pieces/cburnett/wP.svg',
  '/pieces/cburnett/bK.svg',
  '/pieces/cburnett/bQ.svg',
  '/pieces/cburnett/bR.svg',
  '/pieces/cburnett/bB.svg',
  '/pieces/cburnett/bN.svg',
  '/pieces/cburnett/bP.svg',
  '/js/app.js',
  '/js/api.js',
  '/js/ui.js',
  '/js/board.js',
  '/js/sound.js',
  '/js/material.js',
  '/js/lesson.js',
  '/js/chess/engine.js',
  '/js/chess/bot.js',
  '/js/chess/bot-legacy.js',
  '/js/chess/bot-worker.js',
  '/js/chess/bot-client.js',
  '/js/chess/coach.js',
  '/js/chess/rating.js',
  '/js/chess/stockfish.js',
  '/js/chess/sf-review.js',
  '/vendor/stockfish/stockfish-19-lite-single.js',
  '/vendor/stockfish/stockfish-19-lite-single.wasm',
  '/js/chess/tcn.js',
  '/js/chess/pgn.js',
  '/js/views/auth.js',
  '/js/views/today.js',
  '/js/views/openings.js',
  '/js/views/counters.js',
  '/js/views/traps.js',
  '/js/views/games.js',
  '/js/views/play.js',
  '/js/views/review.js',
  '/js/views/scan.js',
  '/js/views/sandbox.js',
  '/js/views/notate.js',
  '/js/views/clock.js',
  '/js/views/plan.js',
  '/js/views/progress.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const isFresh = (url) => url.pathname === '/' || /\.(js|css|html)$/.test(url.pathname);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  e.respondWith(
    caches.match(req).then((hit) => {
      const fromNetwork = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => null);
      if (isFresh(url)) {
        return fromNetwork.then((res) => res || hit || caches.match('/index.html'));
      }
      return hit || fromNetwork.then((res) => res || Response.error());
    })
  );
});
