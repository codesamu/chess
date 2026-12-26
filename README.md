# CHESS — 500 to 1200

A personal chess learning platform: single user, local-first, no accounts, no subscription.
Built for one job — go from 500 Elo on chess.com to 1200 — with the London System as the opening
and tactics as the daily habit.

Old chess book / newspaper look: warm paper, dark ink, one red ink accent, serif type throughout. Zero npm dependencies, no build step.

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
| Today | Goal 500 → 1200, streak, today's counts, next three plan items |
| Tactics | Interactive puzzle trainer, 12 puzzles across 7 themes (mates, back-rank, fork, pin, skewer, smothered mate, deflection). Missed puzzles return in 10 minutes, solved ones move to review |
| Openings | Two courses with setup, core ideas, annotated lines (step-through viewer, keyboard arrows) and a drill mode that replays the line from memory. **London System** for White: 4 lines. **Caro-Kann Defence** for Black: 3 lines (Classical 3...dxe4 4...Bf5, Advance 3.e5, Exchange 3.exd5) — read and drill with Black, board flipped. Plus 4 other openings as one-card summaries (Italian, Queen's Gambit, Sicilian, Ruy Lopez) |
| Play bot | A real built-in opponent, 6 levels from Rookie (600) to Coach (1600). Drag pieces onto a dot or click-to-move (chess.com style), promotion picker, take-back, hint, flip, resign. After each of your moves the coach says Best move / Excellent / Good / Inaccuracy / Mistake / Blunder and names the better move when there was one |
| Review | Paste a chess.com game link (`…/analysis/game/live/<id>/analysis`) or a PGN / move list, pick the side you played, and the coach checks every move you made. Shows verdict counts, a "where it went wrong" list of inaccuracies, mistakes and blunders with the better move, a step-through board with the verdict per move, and a "show better move" highlight |
| Clock | Chess clock for a real board: presets 1+0 to 30+0, custom minutes + increment, tap-to-switch, increment, flag detection, pause, keyboard (Space, P, R) |
| Plan | The 500 → 1200 study plan in 4 phases with tickable checklist, weekly routine, rules, free resources |
| Progress | Totals, 5-week activity grid, puzzle accuracy and per-theme bars, recent bot games, JSON backup |

## How the bot works

`public/js/chess/engine.js` is the whole rulebook: FEN, move generation (castling, en passant,
promotion), legal-move filtering, SAN and UCI, checkmate/stalemate/draw detection. It is pure
and runs in the browser, in a Web Worker and under `node:test`.

`public/js/chess/bot.js` is the opponent: negamax with alpha-beta pruning, quiescence search
for captures, MVV-LVA move ordering, iterative deepening under a time cap, and a material +
piece-square evaluation with bishop-pair and pawn-structure terms. Weak levels add score
noise and a blunder chance; every level still takes a mate in 1. It runs in a Web Worker so
the page never freezes.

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

## Data

Everything lives in `./data` (git-ignored):

- `db.json` — settings, puzzle schedule, opening drill progress, plan ticks, games, rating history, daily activity
- `auth.json` — the passphrase hash
- `secret` — the session-cookie HMAC key

`Progress → Download backup` (or `GET /api/export`) downloads a copy. Delete `data/auth.json`
to reset a forgotten passphrase — progress survives.

Seed content is plain JSON in `content/` and can be edited freely (restart the server after):

- `openings.json` — London System course (UCI moves + a note per move) and other openings
- `tactics.json` — themes and puzzles (FEN, UCI solution, goal, explanation)
- `plan.json` — phases, checklist items, routine, rules, resources

`test/content.test.js` plays every line and every solution through the engine: moves must be
legal, mate puzzles must end in checkmate, material puzzles must win at least 2 pawns.

## Tests

```bash
npm test
```

Engine perft (start position, kiwipete, en passant/promotion), SAN/apply/undo, bot mate-in-1
and legality, coach verdicts, TCN decoding and PGN/SAN parsing, content validation, and the
pure progress rules (Elo, puzzle schedule, streak, queue, summary).

## Notes and limits

- Single user by design: no roles, no sharing, no online play. Play people on chess.com or
  lichess, and keep this app for learning and practice.
- There is no rating number on screen, by choice: the coach verdicts, activity grid, puzzle
  accuracy and game results are the progress. The server still keeps an internal Elo estimate
  in `/api/bootstrap` and `/api/progress` (rating history is recorded), but no view shows it.
- Passphrase rate limiting is in memory (8 failures / IP / 10 min). Put it behind the tunnel or
  a reverse proxy if you expose it.
- Design (since 2026-12-26): old chess book / newspaper. Paper `#F4ECDD`, ink `#1A1611`,
  red ink `#8F1D14`; Playfair Display headlines and EB Garamond body, self-hosted woff2
  (both SIL OFL, latin subsets in `public/fonts/`). Hairline rules, double rules on the
  masthead, the top bar and the front-page card, square corners. The board is the
  chess.com-style exception and did not change: green/cream squares (`#EBECD0` / `#739552`),
  yellow last-move and selection, SVG pieces from the **cburnett** set by Colin Burnett
  (CC BY-SA 3.0, `public/pieces/cburnett/`, taken from lichess). No image files, no rounded
  corners.

## Deploy

Live since 2026-12-26 on CT 112 `chess` (`http://192.168.1.112:4750`), a Debian 13 LXC on the
Proxmox box running a `git clone` of this repo at `/opt/chess` under systemd unit
`chess.service` (1 core, 512 M, 4 G, port 4750). Update:

```bash
pct exec 112 -- bash -c "git -C /opt/chess pull && systemctl restart chess"
```

Public route (Cloudflare Tunnel, added in the dashboard): `chess.samudev.xyz` →
`http://192.168.1.112:4750`, type HTTP. See `PLAN.md` for the full steps and gotchas.
