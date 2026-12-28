# CHESS — 500 to 1200

A personal chess learning platform: single user, local-first, no accounts, no subscription.
Built for one job — go from 500 Elo on chess.com to 1200 — by reading modern openings, learning
how to counter them, and seeing the ideas in annotated real games.

Modern dark look: near-black surfaces, one green accent that matches the board, Bricolage
Grotesque headlines and Instrument Sans body. Zero npm dependencies, no build step.

Runs on your own machine at `http://127.0.0.1:4750`.

## Run it

```bash
npm start          # http://127.0.0.1:4750
npm run dev        # same, restarts on file changes
PORT=5000 npm start
```

First visit asks you to create a passphrase (6+ characters, stored as a scrypt hash in
`data/auth.json`). Every later visit asks for it. One user, one passphrase.

Seed it non-interactively:

```bash
APP_PASSWORD='your passphrase' npm start
```

Install it as an app: Chrome/Edge → the install icon in the address bar; Safari on iOS →
Share → Add to Home Screen. A service worker caches the shell so it opens offline (progress
still needs the server, since that is where your data lives).

## What is in it

| Section | What it does |
| --- | --- |
| Today | Home page: three entry cards (openings, counters, real games), your study counts, next three plan items |
| Openings | Modern opening guides with setup, core ideas, annotated lines (step-through viewer, keyboard arrows) and a drill mode that replays the line from memory. **London System** and **Italian Game** and **Queen's Gambit** for White; **Caro-Kann Defence** and **Sicilian Defence** for Black. Plus quick one-card summaries for the French, Scandinavian and Ruy Lopez. Mark a guide as read |
| Counters | How to meet the openings you face: counter the London System, Caro-Kann, Italian, Sicilian and Queen's Gambit. Each guide has a plan, annotated lines and a drill, plus links to real games |
| Traps | Opening traps to learn and drill: Legal's Mate, the Alien Gambit (fork and queen-pin lines), Fried Liver Attack, Scholar's Mate, the Blackburne Shilling Gambit and the Tennison Gambit (ICBM trap). Each trap has a guide, annotated lines, a drill and a linked real game |
| Real games | Ten annotated games: Morphy's Opera Game (1858), Legal's Mate (1750), Réti–Tartakower (1910), Deep Blue–Kasparov (1997, game 6), Miles–Minasian (2001), Polerio–Domenico (1610, Fried Liver), Witty Alien–Divya Deshmukh (2024, Alien Gambit), Ganguly–Madaminov (2023, Scholar's mate), Muhlok–Kostić (1912, Blackburne Shilling) and Tennison–NN (1891, Tennison Gambit). Step through the board, read the note on each key move, mark the game as studied |
| Play bot | A real built-in opponent, 6 levels from Rookie (600) to Coach (1600). Drag pieces onto a dot or click-to-move (chess.com style), promotion picker, take-back, hint, flip, resign. After each of your moves the coach says Best move / Excellent / Good / Inaccuracy / Mistake / Blunder and names the better move when there was one |
| Review | Paste a chess.com game link (`…/analysis/game/live/<id>/analysis`) or a PGN / move list, pick the side you played, and the coach checks every move you made. Shows verdict counts (Brilliant, Best, Excellent, Good, Inaccuracy, Mistake, Blunder), a "where it went wrong" list with the better move, a step-through board with a chess.com-style badge on the destination square for every verdict (teal `!!`, green `★`, green `✓`, yellow `?!`, orange `?`, red `??`), and a "show better move" highlight with a `★` on the better square |
| Scan moves | Upload a screenshot or photo of a typed move list (or paste/drop an image). OCR runs in your browser (Tesseract.js, vendored; the image never goes to the server), fills the editable Moves box and repairs common OCR slips (glued moves like `e4e5`, `0-0`, one-letter typos). Then **Review with Stockfish** checks every move with Stockfish 19 and shows the same verdicts, badges, eval bar, "where it went wrong" list and better-move tips as Review |
| Notate | A free board like Sandbox, for writing down a game played on a real board: move either side's pieces in the order they were played, with Undo, Reset, Flip and the move list. No engine hints are shown while you write (no eval bar, no best moves, no mate hints). After the game, **Review with Stockfish** sends the recorded moves to the shared Stockfish review stage |
| Clock | Mobile-first chess clock for a real board: two big tap zones stacked like a real clock (tap your highlighted clock after you move: your clock stops, gets the increment, opponent starts), presets 1+0 to 30+0, custom minutes + increment, flag detection, pause, keyboard (Space, P, R) |
| Plan | The 500 → 1200 study plan in 4 phases with tickable checklist, weekly routine, rules, free resources |
| Progress | Totals (streak, guides read, lines drilled, real games studied, bot games), 5-week activity grid, study-by-guide bars, recent bot games, JSON backup |

## How the bot works

`public/js/chess/engine.js` is the whole rulebook: FEN, move generation (castling, en passant,
promotion), legal-move filtering, SAN and UCI, checkmate/stalemate/draw detection. It is pure
and runs in the browser, in a Web Worker and under `node:test`.

`public/js/chess/bot.js` is the opponent: negamax with alpha-beta pruning, quiescence search
for captures (and every evasion when in check, so checkmate on the last ply is seen), MVV-LVA
move ordering, iterative deepening under a time cap, and a material + piece-square evaluation
with bishop-pair and pawn-structure terms. Weak levels add score noise and a blunder chance;
every level still takes a mate in 1. It runs in a Web Worker so the page never freezes. The
Sandbox searches its top three moves with iterative deepening up to depth 5 under a 2 s cap;
an `Engine` select there can switch to the frozen original depth-3 engine
(`public/js/chess/bot-legacy.js`) to compare.

`public/js/chess/coach.js` is the move reviewer. It runs a fixed-depth, full-window search
from the position before your move, finds the best move and the move you played, and scores
the loss in centipawns: Best move (played the top move), Excellent (< 20), Good (< 50),
Inaccuracy (< 100), Mistake (< 250), Blunder (≥ 250). It gives a tip when a better move
existed (`Better was Nf3.`) or a mate was missed (`You had a forced mate: ...`).

The Review view runs the same reviewer over a whole game for your side. A chess.com link is
fetched by `POST /api/review/fetch`: the server reads chess.com's callback JSON and decodes its
TCN move list (`public/js/chess/tcn.js`); PGN / SAN / UCI text is parsed by
`public/js/chess/pgn.js` (headers, comments, variations and NAGs skipped, illegal move stops
with a clear error).

Scan moves (`public/js/views/scan.js`) adds OCR in the browser: Tesseract.js 5.1.1 with the
English LSTM model is vendored in `public/vendor/tesseract/` (Apache-2.0, licences beside it;
not precached by the service worker — about 6 MB downloads on first scan). The image is
greyscaled, contrast-stretched, inverted when it has light text on a dark background and fed to
the worker; `tidyOcrText()` and `parseMoves(text, { fuzzy: true })` then clean the text and
repair typical OCR slips (a lost space such as `e4e5`, `0-0`, or a SAN token one edit away from
exactly one legal move). The shared review stage checks the moves with Stockfish 19
(`public/js/chess/sf-review.js`, MultiPV 4, 300 ms per position) and falls back to the JS coach
if Stockfish cannot load. Handwriting is not read reliably; the text stays editable before the
review starts.

## Data

Everything lives in `./data` (git-ignored):

- `db.json` — settings, reading progress, opening drill progress, plan ticks, games, rating history, daily activity
- `auth.json` — the passphrase hash
- `secret` — the session-cookie HMAC key

`Progress → Download backup` (or `GET /api/export`) downloads a copy. Delete `data/auth.json`
to reset a forgotten passphrase — progress survives.

Seed content is plain JSON in `content/` and can be edited freely (restart the server after):

- `openings.json` — London System and Caro-Kann courses (UCI moves + a note per move) and quick other openings
- `library.json` — modern opening guides, counter guides and annotated real games (all UCI moves + notes)
- `traps.json` — opening traps (guide + annotated lines, all UCI moves + notes)
- `tactics.json` — old puzzle data, kept for the progress API; no view shows puzzles now
- `plan.json` — phases, checklist items, routine, rules, resources

`test/content.test.js` plays every opening line, every counter line and every real game through
the engine: moves must be legal, lines must have a note on every move, and the classic games
must end in checkmate.

## Tests

```bash
npm test
```

Engine perft (start position, kiwipete, en passant/promotion), SAN/apply/undo, bot mate-in-1
and legality, coach verdicts, TCN decoding and PGN/SAN parsing (including OCR text repair),
content validation, and the
pure progress rules (Elo, puzzle schedule, streak, queue, summary). Content tests cover the
modern opening/counter library and the real games.

## Notes and limits

- Single user by design: no roles, no sharing, no online play. Play people on chess.com or
  lichess, and keep this app for learning and practice.
- There is no rating number on screen, by choice: the guide progress, activity grid and game
  results are the progress. The server still keeps an internal Elo estimate in `/api/bootstrap`
  and `/api/progress` (rating history is recorded), but no view shows it.
- Puzzles are no longer in the UI (user request: learn openings and real games instead). The old
  `/api/puzzles` routes and `content/tactics.json` still exist for the data and tests.
- Passphrase rate limiting is in memory (8 failures / IP / 10 min). Put it behind the tunnel or
  a reverse proxy if you expose it.
- Scan moves OCR is for typed moves (screenshots, PGN viewers, score sheets typed on a phone).
  Handwriting is not read reliably. The first scan in a browser downloads the OCR engine and
  English model (about 6 MB, cached afterwards); the image never leaves the device.
- Notate shows no evaluation while you record a game, by design: write down the moves from
  your real board first, then press **Review with Stockfish** to see where it went wrong.
- Design (since 2026-12-26, second pass): modern dark study app. Near-black `#0B0D11`, panel
  `#141821`, ink `#F1EFE7`, green accent `#8FC152`; Bricolage Grotesque headlines and Instrument
  Sans body, self-hosted woff2 (SIL OFL, latin subsets in `public/fonts/`). Grouped sidebar
  navigation (Learn / Play / Track) with icons and no numbered steps, rounded cards, 64 px
  left-hand board. The board is the chess.com-style exception and did not change: green/cream
  squares (`#EBECD0` / `#739552`), yellow last-move and selection, SVG pieces from the
  **cburnett** set by Colin Burnett (CC BY-SA 3.0, `public/pieces/cburnett/`, taken from
  lichess).

## Deploy

Live since 2026-12-26 on CT 112 `chess` (`http://192.168.1.112:4750`), a Debian 13 LXC on the
Proxmox box running a `git clone` of this repo at `/opt/chess` under systemd unit
`chess.service` (1 core, 512 M, 4 G, port 4750). Update:

```bash
pct exec 112 -- bash -c "git -C /opt/chess pull && systemctl restart chess"
```

Public route (Cloudflare Tunnel, added in the dashboard): `chess.samudev.xyz` →
`http://192.168.1.112:4750`, type HTTP. See `PLAN.md` for the full steps and gotchas.
