# 🎨 Doodle Dash: Draw & Guess

A real-time multiplayer draw-and-guess game. It uses **Node.js**, **Express** and **Socket.IO**. The front end is a single HTML page with plain JavaScript and Canvas, so there is no build step. Rooms live in memory, and there is no database or login.

## Features

- **Rooms & Discovery:**
  - Enter a name, pick from **12 funny 3D claymation cartoon characters** (with live character preview & random picker), then hit **▶ Play!** (Quick Play into an open public room), **Create Private Room**, or **join with a 5-character code**.
  - **Copy invite link** copies a URL that pre-fills the room code.
  - Optional **Public Rooms browser** on the home screen so players can join open rooms with one click (rooms stay private by default).
  - **Auto-reconnect:** refreshing the page or briefly losing Wi-Fi holds your seat for 20 seconds and automatically restores your score, role and canvas.
- **Gameplay:**
  - Each room holds 2 to 8 players. Players take turns drawing, with a 6-second break between turns.
  - At the start of each turn, the drawer **picks 1 of 3 words** within 10 seconds. If they don't pick in time, the server picks one for them. Only the drawer sees the word; everyone else sees blanks.
  - **280 built-in words across 7 themed packs:** All, Animals, Food & Drinks, Nature & Weather, Places, Everyday Objects, Fantasy & Sci-Fi, and Actions & Sports.
  - **Letter hints:** up to 3 letters (about a third of the word) are revealed during the turn. At least half of the letters always stay hidden.
  - **Room settings:** the host configures rounds (1–10), draw time (30–180s), **word choices (2–5)**, **max hints (Off / 1–5)**, **word mode (Normal or Hidden)**, word pack, public/private visibility, and up to 300 **custom words** (with an option to use custom words only). Custom words stay hidden from non-hosts.
  - **Chat, scoring & ratings:** correct guesses are hidden from others; the first guesser gets an **⚡ First!** callout. The guesser earns **50 points plus the seconds left**, and the drawer earns **25 points** per correct guess. Off-by-one guesses get a private "close!" hint. Multi-word hints show skribbl-style per-word letter counts (e.g. `3, 5`), and guessers can rate drawings with **👍 / 👎**.
- **Drawing tools:**
  - **24-colour 2-row palette** (12 bright + 12 dark shades) + active colour preview + custom colour picker, **5 brush sizes**, **smooth quadratic stroke rendering**, **live brush cursor preview**, **fill bucket** (flood fill), **eraser**, **undo**, **redo**, **clear**, and **📸 Save PNG** download.
  - Mouse, pen and touch all work through Pointer Events. Coordinates are scaled (0–1), so drawings stay in sync on every screen size. Late joiners receive the existing drawing.
  - Drawer keyboard shortcuts: `B` (brush), `F` (fill), `E` (eraser), `1`–`5` or `[` / `]` (brush size), `Ctrl/⌘ + Z` (undo), `Ctrl/⌘ + Y` or `Ctrl/⌘ + Shift + Z` (redo).
- **Moderation & Observability:**
  - **Word filter** (`src/utils/wordFilter.js`) blocks inappropriate player names (and custom words) and masks profanity in chat, including leetspeak and stretched-letter obfuscation.
  - **Host kick & Vote-kick:** the host can kick players directly (`✕`), and with 3+ players anyone can start a majority **vote-kick** (`⚑`).
  - **Structured error logging** (`src/utils/logger.js`): logs JSON errors with stack traces to `stderr` and `logs/error.log`, catches Express/Socket.IO/process errors, and accepts rate-limited browser error reports at `POST /api/client-error`.
- **Interactive polish:**
  - **Live emoji reactions** (`👍 😂 😮 🔥 ❤️ 👏 🤔 🎨`) float across the canvas with the sender's name.
  - **Synthesised Web Audio sound effects** (with a mute toggle in the top bar) — no external audio files needed.
  - **Dark / light mode** toggle persisted in `localStorage`.
  - **Confetti bursts**, animated score pop-ups, a **3-place winner podium**, a clickable **Match Gallery** of every drawing from the game at game over, and live **"guessing… / typing…"** indicators.
  - Responsive layout that stacks panels cleanly on narrow screens.

### Server rules and security

- The server controls turns, the timer, the word and the scores. Clients only send intents.
- Only the current drawer can draw, fill, undo, redo or clear. Other players' drawing events are ignored.
- All input is validated:
  - Names are capped at 16 characters and messages at 100. Control characters and bidi characters are stripped. Avatars and reactions are allowlisted.
  - Stroke coordinates are clamped, colours must be `#rrggbb`, and brush sizes are limited. Stroke batches, total strokes, flood fills and redo depth per turn are capped.
  - Chat/guesses (5 per 3s), drawing batches (40 batches / 400 segments per second), undo/redo/clear actions (10 per 2s), emoji reactions, typing indicators, concurrent connections per IP, and total active rooms are all rate-limited/capped, and Socket.IO messages have a size limit.
  - Security headers (`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) are set on responses.
- User text is only rendered with `textContent`. It is never inserted as HTML.
- The drawer and players who already guessed can't send messages that contain the word. This check ignores case, spaces and punctuation.
- Disconnects are handled:
  - Unexpected disconnects hold the player's seat for a short grace window (`RECONNECT_SECONDS`, default 20s) so refreshes and hiccups don't lose progress; explicit **Leave** removes immediately.
  - If the drawer leaves, the turn ends (or skips if still choosing).
  - If the host leaves, another online player becomes host.
  - If fewer than 2 players remain, the room goes back to the lobby.
  - Empty rooms are deleted, and `SIGINT`/`SIGTERM` trigger a clean shutdown.

## Project structure

```
server.js                     Express + Socket.IO entry point
src/
  config/
    constants.js              Timers, limits, avatars, reactions
    words.js                  280 words across 7 themed packs
  utils/
    logger.js                 Structured JSON logger + logs/error.log writer
    text.js                   Sanitisation, guess matching, hints, custom words
    validation.js             Stroke/fill validation, room codes, tokens, safe wrapper
    wordFilter.js             Profanity filter for names, chat and custom words
  services/
    rateLimiter.js            Chat, draw, action, reaction, typing & IP limits
    roomStore.js              In-memory rooms map, word pool, public room listing
  game/
    engine.js                 Turns, rounds, timer, hints, scoring, reconnect & eviction
  sockets/
    handlers.js               Socket.IO event handlers
public/
  index.html                  HTML shell (no build step; native CSS + ES Modules)
  css/
    theme.css                 Theme tokens, dark mode, base controls, responsive grid
    home.css                  Home screen, avatar picker, public rooms list
    board.css                 Topbar, canvas, overlay, settings, tools, podium, gallery
    panels.css                Players list, chat panel, reactions, floaters, toast
  js/
    main.js                   Client entry point & socket wiring
    constants.js              Palette, sizes, avatars, reactions, category labels
    state.js                  Shared client store & session persistence
    ui/
      toast.js                Toast notifications
    components/
      theme.js                Dark / light mode toggle
      sound.js                Web Audio sound effects & mute toggle
      confetti.js             Confetti particle system
      home.js                 Create/join forms, avatar picker, public rooms browser
      canvas.js               Drawing, smooth curves, flood fill, undo/redo, cursor, save PNG
      players.js              Leaderboard, score pop-ups, typing/offline badges, host kick
      chat.js                 Chat feed & typing indicator emitter
      settings.js             Host room settings form & player summary
      overlay.js              Word choice, lobby/break/game-over screens, podium, gallery
      reactions.js            Emoji reaction bar & floating animations
test/two-clients.test.js      Automated multi-client integration test (68 checks)
Dockerfile                    Production container image
package.json
```

## Run locally

Requires **Node.js 18+**.

```bash
npm install
npm start
# open http://localhost:3000
```

To try the multiplayer flow, open a second browser window (or a private window) and join with the room code or invite link.

Options:

| Variable            | Default | Description                                |
| ------------------- | ------- | ------------------------------------------ |
| `PORT`              | `3000`  | HTTP port                                  |
| `TURN_SECONDS`      | `80`    | Default draw time (handy for testing)      |
| `CHOOSE_SECONDS`    | `10`    | Time the drawer has to pick a word         |
| `BREAK_SECONDS`     | `6`     | Break between turns                        |
| `RECONNECT_SECONDS` | `20`    | Grace period to reclaim a seat on drop     |
| `MAX_ROOMS`         | `200`   | Maximum concurrent in-memory rooms         |
| `MAX_PER_IP`        | `30`    | Maximum concurrent connections per IP      |
| `TRUST_PROXY`       | `1`     | Reverse-proxy hops for real client IPs     |
| `ALLOWED_ORIGIN`    | *(any)* | Optional comma-separated Socket.IO origins |
| `ROOM_CREATE_LIMIT` | `10`    | Max rooms created per IP per minute        |
| `IDLE_ROOM_MS`      | `7200000` | Expire idle lobby/over rooms (2 hours)   |
| `BLOCKED_WORDS`     | *(none)*| Extra comma-separated words to block       |
| `LOG_DIR`           | `logs/` | Directory for `error.log` (5 MB rotation)  |
| `DISABLE_FILE_LOG`  | `0`     | File logging auto-disables in `production` |

See [.env.example](.env.example) for a complete template. A GitHub Actions CI workflow (`.github/workflows/ci.yml`) runs syntax, HTML-safety, and integration tests on every push and PR.

### Tests

```bash
npm test
```

The test starts the server and connects several Socket.IO clients. It covers creating and joining rooms, avatars, public room discovery, validation, room settings, word category packs and custom words, choosing a word (including the automatic pick), letter hints, drawing permissions, stroke sync, flood fill, undo and redo, emoji reactions, typing indicators, late-join replay, guessing/scoring rules, spoiler blocking, graceful reconnect, host kick, turn end on timeout and when everyone has guessed, drawer disconnects, deleting empty rooms and the 8-player limit.

## Deploy

The app is a single long-running Node process that uses WebSockets and keeps state in memory. Deploy it to a host that runs a **persistent Node server**. Two notes:

- **Use one instance.** Rooms live in memory, so don't scale to several instances. That would need sticky sessions and a shared adapter such as Redis.
- **Avoid serverless function platforms.** Vercel Functions and AWS Lambda don't keep a Socket.IO server and its in-memory state alive between requests.

The server listens on `process.env.PORT` and has a health check at `/health`.

### Render (free tier works — `render.yaml` included)

1. Push this folder to a GitHub repo.
2. In Render, choose **New → Blueprint** (uses `render.yaml` automatically) or **New → Web Service**.
3. If configuring manually: Build command `npm ci --omit=dev`, Start command `npm start`, Health check `/health`, env `NODE_ENV=production` and `TRUST_PROXY=1`.
4. Deploy, then share the `https://…onrender.com` URL.

### Railway

1. Choose **New Project → Deploy from GitHub repo**.
2. Railway detects Node and runs `npm start`.
3. Under **Settings → Networking**, click **Generate Domain**.

### Fly.io

```bash
fly launch          # accept the detected Node app, internal port 3000 (or set PORT)
fly scale count 1   # keep a single instance (in-memory rooms)
fly deploy
```

### Docker

```bash
docker build -t doodle-dash .
docker run -p 3000:3000 doodle-dash
```

### Any VPS (Ubuntu, etc.)

```bash
git clone <your-repo> doodle-dash && cd doodle-dash
npm install --omit=dev
PORT=3000 node server.js        # or use pm2: pm2 start server.js --name doodle-dash
```

Put Nginx (or Caddy) in front with WebSocket upgrade headers:

```nginx
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
}
```

> Note: The clipboard API needs HTTPS (or `localhost`). On plain HTTP, the invite button falls back to a copy prompt.

## Scaling beyond one server (optional)

For games among friends, a single Node process with in-memory rooms easily handles hundreds of concurrent players with zero external infrastructure.

If you later grow to multiple Node instances behind a load balancer:

1. **Shared room state in Redis:** replace the in-memory `rooms` Map in `src/services/roomStore.js` with Redis hashes/keys (with TTLs so abandoned rooms self-expire) and Redis lists for turn strokes.
2. **Cross-instance broadcasts:** attach `@socket.io/redis-adapter` (or `@socket.io/redis-streams-adapter`) to `io` in `server.js` so `io.to(roomCode).emit(...)` reaches sockets connected to other instances.
3. **Sticky sessions:** configure your load balancer (Nginx `ip_hash` / cookie affinity, AWS ALB stickiness, or Fly/Cloudflare routing) so Socket.IO's HTTP polling handshake and WebSocket upgrade land on the same server.
4. **Distributed turn & hint timers:** instead of per-process `setTimeout` handles, store `turnEndsAt` / `choiceEndsAt` / `hintSchedule` in Redis and either:
   - elect a single room-owner instance with a short Redis lease (`SET lock:room:CODE <instanceId> NX PX 15000`), or
   - run a shared worker / Redis delayed queue (e.g. BullMQ) that fires turn-end and hint-reveal transitions idempotently using a `turnId` guard.
