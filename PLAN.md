# Plan — CHESS (500 → 1200)

## What v1 is (built now)

| Piece | Where |
| --- | --- |
| Chess rules (FEN, legal moves, checkmate, SAN/UCI) | `public/js/chess/engine.js` — perft-tested |
| Free bot, 6 levels 600–1600, runs in a Web Worker | `public/js/chess/bot.js`, `bot-worker.js`, `bot-client.js` |
| Play view: click-to-move board, promotion, take-back, hint, resign, result saved | `public/js/views/play.js` |
| London System course: 4 annotated lines + drill mode | `content/openings.json`, `views/openings.js` |
| Other openings overview (Italian, QG, Sicilian, Caro-Kann, Ruy Lopez) | `content/openings.json` |
| Tactics trainer: 12 puzzles, 7 themes, spaced review | `content/tactics.json`, `views/tactics.js` |
| Chess clock for a real board (tap-to-switch, increment, presets, flag) | `views/clock.js` |
| 500→1200 study plan with tickable checklist | `content/plan.json`, `views/plan.js` |
| Progress page: rating estimate, activity grid, stats, export | `views/progress.js`, `server/progress.js` |
| Server: Node 20 `node:http`, one passphrase, JSON store, zero deps | `server/*.js` |
| PWA: manifest, service worker, icons, self-hosted fonts | `public/` |

## Why this shape

- **Copy Zhixing.** Same zero-dependency Node server, same single-passphrase auth, same
  `data/` JSON store, same PWA shell. Self-hosting is then a known routine.
- **A system, not a tree of theory.** At 500–1200 the London is one setup and four replies;
  the rest of the points come from not hanging pieces. The plan says this out loud.
- **The bot is the subscription replacement.** An own engine in a worker costs nothing to run
  and can be tuned by level instead of by price.
- **Content is data, verified by tests.** Every opening move and puzzle solution is replayed
  by the engine in `npm test`, so a typo cannot ship as a lesson.

## Next (v2)

1. ~~**Self-host**~~ — done 2026-12-26: CT 112 `chess` at `http://192.168.1.112:4750`, unit
   `chess.service`. Tunnel route `chess.samudev.xyz` is added by the user in the Cloudflare
   dashboard.
2. **More puzzles** — aim 40–60, add mate-in-2 packs, "hanging piece" and "double attack"
   themes, and a "puzzle of the day" on Today.
3. **More London depth** — a line against the ...Qb6 reply (the one tricky move), plus an
   "anti-London" line so you recognise the plan when you face it as Black.
4. **Endgame basics** — K+Q vs K and K+R vs K drills against the bot (the plan asks for them;
   the app should teach them).
5. **Game review** — store bot games (already saved) and step through them with a "blunder
   marker" from a quick depth-2 scan.

## Backlog

- Import PGN from chess.com / lichess and show the first blunder.
- Analyse mode: play both sides, engine evaluation bar.
- Opening drill for the other openings once the London course is solid.
- Optional spaced-repetition of plan items and opening notes.
- Sound toggle per view (clock has one; board move sounds would be nice).

## Self-host steps (same as Zhixing)

Target: a Proxmox container (CT 111, IP `192.168.1.111`), port **4750**.

```bash
# 1. On the Proxmox host (root@192.168.1.100)
pct create 111 local:vztmpl/debian-13-standard_13.x_amd64.tar.zst \
  --hostname chess --cores 1 --memory 512 --rootfs 4 \
  --net0 name=eth0,bridge=vmbr0,ip=192.168.1.111/24,gw=192.168.1.1 \
  --nameserver 192.168.1.105 --unprivileged 1 --features nesting=1 --onboot 1
pct start 111
pct exec 111 -- bash -c "apt update && apt install -y nodejs git"
pct exec 111 -- git clone https://github.com/codesamu/chess.git /opt/chess

# 2. systemd unit /etc/systemd/system/chess.service
#    [Service] Environment=HOST=0.0.0.0 PORT=4750
#    ExecStart=/usr/bin/node server/index.js   WorkingDirectory=/opt/chess
#    Restart=always
pct exec 111 -- systemctl enable --now chess

# 3. Cloudflare Tunnel route (like zhixing.samudev.xyz)
#    chess.samudev.xyz  ->  http://192.168.1.111:4750   (type HTTP, NOT https)

# 4. Update
pct exec 111 -- bash -c "git -C /opt/chess pull && systemctl restart chess"
```

Gotchas carried over from Zhixing:

- Set `HOST=0.0.0.0` in the unit or nothing on the LAN reaches it.
- The tunnel route must be `http://`, never `https://` (the app has no TLS listener → 502).
- The PWA install needs a secure context: install from `https://chess.samudev.xyz`, not LAN IP.
- `data/` is git-ignored, so a pull never touches progress. Back up `data/db.json` (or use the
  Progress page backup button).
- Bump `CACHE` in `public/sw.js` whenever the shell changes.
- No local console on the Proxmox box: never run `apt upgrade` remotely
  (`Homelab Issue - Host Access`).
