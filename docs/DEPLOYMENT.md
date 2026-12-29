# ☁️ Deployment Guide (Render, Cloud Run & Vercel)

Doodle Dash runs a single Node.js HTTP + Socket.IO server with in-memory rooms and serves static assets from `public/`. Because rooms live in memory, **single-instance / warm-instance behavior** is the key consideration across hosts.

---

## 1. Vercel (Currently Deployed)

Doodle Dash is configured for **Vercel Functions with Fluid Compute + WebSockets** via `vercel.json` and `server.js`:

- `server.js` exports the `http.Server` directly (`module.exports = Object.assign(server, ...)`) so Vercel's Express preset runs both HTTP routes and WebSocket upgrades natively.
- `public/js/main.js` sets `transports: ['websocket']` (required on Vercel Functions because Socket.IO's HTTP long-polling fallback does not pin across invocations).
- `vercel.json` enables `"fluid": true`, pins `"regions": ["bom1"]` (Mumbai, for low latency in India — change to `"iad1"`, `"lhr1"`, `"sin1"`, etc. for other regions), and sets immutable caching on `/avatars/*`.
- `src/utils/logger.js` disables local file writes automatically when `VERCEL=1`; JSON logs stream straight to Vercel Runtime Logs.

### Deploying to Vercel
1. Connect the GitHub repository (`AryanRaj261/Doodle-Dash`) in the Vercel dashboard — every push to `main` deploys to production automatically.
2. Enable **Web Analytics** in the Vercel project settings (the CSP-safe `/_vercel/insights/script.js` tag is already included).

### Vercel Trade-offs to Know
- **Connection duration:** Hobby Fluid Compute functions cap individual WebSocket connections at **300 seconds** (Pro: 800s). The client automatically reconnects using its `sessionStorage` token.
- **Multi-instance scaling:** If traffic spikes and Vercel spins up multiple concurrent instances, players landing on different instances will not share in-memory rooms. For guaranteed single-instance rooms or high-concurrency scaling, use **Render**, **Cloud Run (`max-instances=1`)**, or add **Upstash Redis + `@socket.io/redis-adapter`**.

---

## 2. Render (Best Persistent Single-Instance Free/Low-Cost Option)

A ready-to-use `render.yaml` blueprint is included at the repo root.

### Steps
1. Open [render.com](https://render.com) → **New +** → **Blueprint** (or **Web Service**).
2. Select the `AryanRaj261/Doodle-Dash` repository.
3. Render automatically picks up `render.yaml`:
   - **Build command:** `npm ci --omit=dev`
   - **Start command:** `npm start`
   - **Health check path:** `/health`
   - **Env vars:** `NODE_ENV=production`, `TRUST_PROXY=1`
4. Keep **Instances = 1** so all players share the same in-memory room store.

> Note: Render's free tier spins down after ~15 minutes of inactivity (first visitor wakes it up in ~30s). Paid Starter instances stay always-on with zero cold starts.

---

## 3. Google Cloud Run (Containerized with `Dockerfile`)

A production `Dockerfile` (Node 20 Alpine, non-root `node` user, `npm ci --omit=dev`) is included in the repo.

### Deploy via `gcloud`

```bash
gcloud run deploy doodle-dash \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --min-instances 0 \
  --max-instances 1 \
  --timeout 3600 \
  --session-affinity \
  --set-env-vars NODE_ENV=production,TRUST_PROXY=1
```

### Cloud Run Notes
- **`--max-instances 1`:** Keeps all in-memory rooms on a single container instance.
- **`--timeout 3600`:** Allows long-lived WebSocket connections (up to 60 minutes per connection).
- **`--session-affinity`:** Ensures reconnects stick to the same container when scaling above 1 instance.
- **Port:** Cloud Run injects `PORT=8080`; `server.js` reads `process.env.PORT` automatically.
- **Scaling beyond 1 instance:** If you raise `--max-instances`, move room state to Redis (Memorystore / Upstash) and attach `@socket.io/redis-adapter`.
