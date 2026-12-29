# 🏗️ Architecture: Turns, Scoring & Limits

Doodle Dash is a **server-authoritative** multiplayer game: clients only send player intents (guesses, strokes, word choices, reactions), while the server owns room state, turns, timers, word selection, hints, and scores in memory.

## High-Level Layout

- **Entrypoint (`server.js`):** Express HTTP server + Socket.IO server sharing a single Node `http.Server`, security headers (CSP, `X-Frame-Options`, `X-Content-Type-Options`, HSTS), ETag/`Cache-Control` static asset serving, and idle-room sweeper.
- **Game Engine (`src/game/engine.js`):** Phase state machine, turn rotation, letter hints, scoring, match summary & superlative awards, graceful reconnects, and player eviction.
- **Socket Handlers (`src/sockets/handlers.js`):** Input validation, word filtering, rate limiting, stroke/undo/redo/fill relaying, guessing logic, drawing ratings, host kick & vote-kick.
- **Room Store (`src/services/roomStore.js`):** In-memory `Map<code, room>`, 5-character room code generator, word pool shuffling, and public room listing.
- **Frontend (`public/`):** Plain HTML + native CSS + browser ES Modules (`public/js/main.js` + modular UI components), zero build step, GPU-accelerated HTML5 Canvas with `requestAnimationFrame` stroke batching and `Int32Array` scanline flood fill.

---

## Room & Turn Lifecycle

Each room moves through 5 server-controlled phases:

```
lobby ──▶ choosing (10s) ──▶ drawing (30–180s) ──▶ break (6s) ──┐
  ▲             ▲                                                │
  │             └────────────── next drawer / next round ────────┘
  │                                        │
  └── < 2 players remain                   ▼ (after final round)
                                         over (podium + awards + Play again)
```

1. **`lobby`:** Host configures rounds (`1–10`), draw time (`30–180s`), word choices (`2–5`), max hints (`0–5`), word mode (`normal` / `hidden`), word pack (`all` + 7 themed packs, 280 words), public visibility, and up to `300` custom words. Requires at least **2 online players** to start.
2. **`choosing`:** Active drawer receives `wordCount` secret word options for `CHOOSE_SECONDS` (`10s`). If they don't pick in time, the server auto-picks randomly.
3. **`drawing`:**
   - Drawer sees the secret word; guessers see blanks + per-word letter counts (or `???` in Hidden mode).
   - Progressive letter hints unlock between ~40% and ~85% of the turn (capped at `maxHints` and at most half the letters so the word is never fully revealed).
   - Turn ends early as soon as **all guessers** solve the word, when the timer expires, or if the drawer leaves.
4. **`break`:** Reveals the word, turn score gains, and 👍/👎 drawing ratings for `BREAK_SECONDS` (`6s`), then advances to the next player or round.
5. **`over`:** Computes per-player match stats and up to 4 superlative **Match Awards**, displays the 3-place animated podium, full standings, and Match Gallery. Host can tweak settings or click **▶ Play again**.

---

## Scoring & Match Awards

- **Correct guesser:** `50 + secondsLeft` points (faster guesses score more).
- **First guesser:** Receives an **⚡ First!** callout in chat.
- **Drawer:** `+25` points for every player who guesses their drawing.
- **Close guess:** Off-by-one Levenshtein distance (for words ≥ 4 chars) triggers a private `"very close!"` hint.
- **Spoiler guard:** Messages from the drawer or players who already guessed are checked against the secret word (case-, space-, and punctuation-insensitive) and blocked if they leak it.
- **Match Awards (`buildMatchSummary`):**
  - **⚡ Speed Demon:** Fastest correct guess time (seconds).
  - **🧠 Mind Reader:** Most correct guesses.
  - **🎨 Crowd Favorite:** Most 👍 drawing likes.
  - **🖌️ Master Artist:** Most correct guesses earned while drawing.

---

## Disconnects & Moderation

- **Graceful reconnect:** Unexpected disconnects mark a player `offline` for `RECONNECT_SECONDS` (`20s`). Reloading with the tab's `sessionStorage` token restores the exact seat, score, role, and canvas strokes.
- **Explicit leave:** Clicking **Leave** removes the player immediately.
- **Host transfer:** If the host leaves, the next online player automatically becomes host.
- **Empty rooms:** Deleted immediately once all players leave/evict. Idle lobby/over rooms are swept after `IDLE_ROOM_MS` (2h).
- **Moderation:** Host can kick directly (`✕`); with 3+ online players, anyone can initiate a majority **vote-kick** (`⚑`). Profanity filtering blocks inappropriate names/custom words and masks profanity in chat.

---

## Limits & Rate Limits

| Resource / Action | Limit |
| --- | --- |
| Players per room | `2` min to start, `8` max |
| Display name length | `16` chars max (control/bidi chars stripped) |
| Chat message length | `100` chars max |
| Custom words | Up to `300` words (`30` chars each, `6000` char input) |
| Socket.IO payload size | `64 KB` max |
| Stroke segments per batch | `64` max |
| Stroke segments per turn | `40,000` max |
| Flood fills per turn | `150` max |
| Undo / redo stack depth | `50` steps |
| Chat / guess rate limit | `5` messages per `3s` |
| Drawing rate limit | `40` batches & `400` segments per `1s` |
| Undo / redo / clear rate limit | `10` actions per `2s` |
| Emoji reaction rate limit | `6` reactions per `3s` |
| Typing indicator throttle | `1` emit per `1.5s` |
| Room creation rate limit | `10` rooms per IP per `60s` |
| Concurrent connections per IP | `30` max (`MAX_PER_IP`) |
| Active rooms per server | `200` max (`MAX_ROOMS`) |
