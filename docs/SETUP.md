# 🚀 Local Setup Guide

## Prerequisites

- **Node.js 18+** (Node 22+ or 26 LTS recommended)
- **npm** (bundled with Node.js)
- Any modern desktop or mobile browser (Chrome, Safari, Firefox, Edge)

No frontend build step, bundler, or database is required.

## 1. Install Dependencies

```bash
git clone https://github.com/AryanRaj261/Doodle-Dash.git
cd Doodle-Dash
npm install
```

## 2. Start the Server

```bash
npm start
```

The server listens on `http://localhost:3000` by default (reads `process.env.PORT`).

## 3. Test Multiplayer Locally

1. Open `http://localhost:3000` in one browser tab and click **Create Private Room** (or **▶ Play!**).
2. Click **📋 Copy invite link** and open it in a second browser window (or private/incognito tab) to join as a second player.
3. Click **Start game** in the host tab to play a full round.

## 4. Environment Variables (Optional)

Copy `.env.example` to `.env` (or pass variables inline) to customize timings and limits locally:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP / WebSocket listening port |
| `TURN_SECONDS` | `80` | Default draw duration (seconds) |
| `CHOOSE_SECONDS` | `10` | Word-choice countdown before auto-pick |
| `BREAK_SECONDS` | `6` | Intermission between turns |
| `RECONNECT_SECONDS` | `20` | Grace window to reclaim a seat after reload/drop |
| `MAX_ROOMS` | `200` | Maximum concurrent active rooms in memory |
| `MAX_PER_IP` | `30` | Max concurrent socket connections per client IP |
| `TRUST_PROXY` | `1` | Reverse-proxy hop count for real client IPs |
| `ALLOWED_ORIGIN` | *(any)* | Optional comma-separated Socket.IO CORS allowlist |
| `ROOM_CREATE_LIMIT` | `10` | Max new rooms created per IP per minute |
| `IDLE_ROOM_MS` | `7200000` | Auto-expire idle rooms (2 hours) |
| `BLOCKED_WORDS` | *(none)* | Extra comma-separated words added to profanity filter |
| `LOG_DIR` | `logs/` | Directory for JSON error logs (5 MB rotation) |
| `DISABLE_FILE_LOG` | `0` | Set to `1` to disable disk logs (auto-disabled in `production` and on Vercel) |

Example with fast turn timers for local testing:

```bash
TURN_SECONDS=20 CHOOSE_SECONDS=5 BREAK_SECONDS=3 npm start
```

## 5. Run the Automated Test Suite

```bash
npm test
```

Runs `test/two-clients.test.js` (85 end-to-end Socket.IO integration checks) on an ephemeral port.
