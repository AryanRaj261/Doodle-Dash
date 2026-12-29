# 🔌 Socket.IO Events & HTTP Endpoints

Clients connect over native WebSockets (`io({ transports: ['websocket'] })`). All user-supplied strings are validated server-side and rendered safely with `textContent` on the client.

## HTTP Endpoints

| Method & Path | Purpose |
| --- | --- |
| `GET /` | Landing page & game UI (`public/index.html`) |
| `GET /privacy.html` | Privacy Policy page |
| `GET /terms.html` | Terms & Conditions + Copyright notice |
| `GET /health` | Health probe returning `{ ok: true, rooms, uptime }` |
| `GET /api/rooms` | JSON list of currently open public rooms (`{ rooms: [...] }`) |
| `POST /api/client-error` | Rate-limited (`10/min/IP`) browser error logger (`{ message, source, line }` → `204`) |

---

## Client → Server Socket.IO Events

### Room & Session Lifecycle

| Event | Payload | Ack Response |
| --- | --- | --- |
| `listRooms` | *(none)* | `{ rooms: PublicRoom[] }` |
| `createRoom` | `{ name, avatar }` | `{ ok: true, code, token, id }` or `{ error }` |
| `joinRoom` | `{ name, code, avatar }` | `{ ok: true, code, token, id }` or `{ error }` |
| `quickPlay` | `{ name, avatar }` | Joins an open public room or creates a new public room → `{ ok: true, code, token, id }` or `{ error }` |
| `rejoinRoom` | `{ code, token }` | Reclaims seat during grace window → `{ ok: true, code, token, id }` or `{ error }` |
| `leaveRoom` | *(none)* | Immediately removes player from room (no ack) |

### Host & Match Controls

| Event | Payload | Ack / Behavior |
| --- | --- | --- |
| `updateSettings` | `{ rounds?, drawTime?, hints?, maxHints?, wordCount?, wordMode?, isPublic?, category?, customOnly?, customWords? }` | Host only, in `lobby` or `over` → `{ ok: true, customCount }` or `{ error }` |
| `startGame` | *(none)* | Host only, requires ≥ 2 online players in `lobby` or `over` |
| `chooseWord` | `index` (`0..wordCount-1`) | Active drawer only during `choosing` phase |
| `kickPlayer` | `targetPlayerId` | Host only → `{ ok: true, name }` or `{ error }` |
| `voteKick` | `targetPlayerId` | Requires ≥ 3 online players → `{ ok: true, kicked? , votes?, needed? }` or `{ error }` |

### Gameplay, Drawing & Social

| Event | Payload | Notes |
| --- | --- | --- |
| `draw` | `Segment[]` | Active drawer only. Brush segment: `{ x0, y0, x1, y1, c, w, i }` (normalized `0..1` coords, `#rrggbb`, width `1..60`, stroke id `i`). Flood fill: `{ t: 'f', x, y, c, i }`. |
| `undo` | *(none)* | Active drawer only; pops last `strokeId` group and broadcasts updated `strokes` |
| `redo` | *(none)* | Active drawer only; restores last undone stroke group and broadcasts `strokes` |
| `clear` | *(none)* | Active drawer only; clears canvas and stroke history |
| `chat` | `string` (max 100 chars) | Checked as guess during `drawing` phase; spoiler-blocked for drawer/already-guessed players; profanity-censored otherwise |
| `typing` | *(none)* | Throttled to 1.5s; broadcasts `{ id }` to other players |
| `react` | `emoji` (allowlisted) | Broadcasts floating reaction `{ emoji, name, id }` to room |
| `rateDrawing` | `'up' \| 'down'` | Guessers only, once per turn during `drawing` → `{ ok: true }` or `{ error }` |

---

## Server → Client Socket.IO Events

| Event | Payload | When Sent |
| --- | --- | --- |
| `state` | Full per-player room snapshot (`code`, `phase`, `round`, `rounds`, `timeLeft`, `drawerId`, `hint`, `word` [only if allowed], `choices` [drawer only], `rating`, `yourVote`, `summary` [in `over`], `players[]`, `settings`, `you`, `canUndo`, `canRedo`) | On join, reconnect, phase transition, hint reveal, correct guess, rating, setting change, or disconnect |
| `strokes` | `Segment[]` | Full canvas history sent on join/reconnect, `undo`, and `redo` |
| `draw` | `Segment[]` | Live stroke/fill batch relayed to everyone except the drawer |
| `clear` | *(none)* | Sent on drawer clear, new turn, or return to lobby |
| `history` | `{ canUndo, canRedo }` | Sent to the active drawer whenever undo/redo availability changes |
| `chat` | `{ type, text, name?, self?, first? }` | `type` is one of `msg`, `system`, `join`, `leave`, `drawer`, `correct`, `close`, `warn`, `reveal` |
| `reaction` | `{ emoji, name, id }` | Floating reaction overlay on the canvas |
| `typing` | `{ id }` | Shows `guessing…` / `typing…` under that player |
| `kicked` | `{ reason }` | Sent to a player removed via host kick, vote-kick, or room inactivity sweep |
