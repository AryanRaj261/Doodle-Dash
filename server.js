'use strict';

const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const { PORT, AVATARS, CHOOSE_SECONDS, TRUST_PROXY, ALLOWED_ORIGIN, IDLE_ROOM_MS } = require('./src/config/constants');
const { WORDS, WORD_PACKS, CATEGORIES } = require('./src/config/words');
const { cleanText, parseCustomWords, makeHint } = require('./src/utils/text');
const { containsProfanity, censorText } = require('./src/utils/wordFilter');
const logger = require('./src/utils/logger');
const {
  getClientIp,
  roomCreateRateLimited,
  clientErrorRateLimited,
  pruneRateLimiters
} = require('./src/services/rateLimiter');
const {
  rooms,
  listPublicRooms,
  sweepIdleRooms,
  clearTimer,
  clearPlayerTimers
} = require('./src/services/roomStore');
const { createEngine } = require('./src/game/engine');
const { registerSocketHandlers } = require('./src/sockets/handlers');

const app = express();
app.disable('x-powered-by');
if (TRUST_PROXY) app.set('trust proxy', TRUST_PROXY);
app.use(express.json({ limit: '4kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  if (req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' ws: wss:;"
  );
  next();
});
// No build step / content hashes, so always revalidate static assets via ETag (fast 304 when unchanged).
app.use(express.static(path.join(__dirname, 'public'), {
  etag: true,
  setHeaders(res, filePath) {
    if (filePath.includes(`${path.sep}avatars${path.sep}`)) {
      res.setHeader('Cache-Control', 'public, max-age=604800');
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

app.get('/health', (req, res) => {
  res.json({ ok: true, rooms: rooms.size, uptime: Math.round(process.uptime()) });
});
app.get('/api/rooms', (req, res) => res.json({ rooms: listPublicRooms() }));
if (!process.env.VERCEL) {
  app.get('/_vercel/insights/script.js', (req, res) => res.type('application/javascript').send(''));
}

// Lightweight, rate-limited client error reporting endpoint
app.post('/api/client-error', (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (clientErrorRateLimited(ip)) return res.status(429).json({ ok: false });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const message = cleanText(body.message, 300);
  if (!message) return res.status(400).json({ ok: false });
  logger.error('Client error reported', {
    clientMessage: message,
    source: cleanText(body.source, 200) || undefined,
    line: Number.isInteger(body.line) ? body.line : undefined
  });
  res.status(204).end();
});

// Express error handler (catches malformed JSON or route errors)
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON' });
  }
  logger.error('Express request error', { method: req.method, path: req.path, err });
  if (!res.headersSent) res.status(500).json({ error: 'Internal server error' });
});

const server = http.createServer(app);
const ioOptions = {
  maxHttpBufferSize: 64 * 1024,
  pingInterval: 20000,
  pingTimeout: 20000
};
if (ALLOWED_ORIGIN.length) {
  ioOptions.cors = { origin: ALLOWED_ORIGIN, methods: ['GET', 'POST'] };
}
const io = new Server(server, ioOptions);

io.engine.on('connection_error', err => {
  logger.warn('Socket.IO connection error', { code: err.code, message: err.message });
});

const engine = createEngine(io);
registerSocketHandlers(io, engine);

// Periodic cleanup to keep memory bounded on long-running deployments
const sweepTimer = setInterval(() => {
  pruneRateLimiters();
  const expired = sweepIdleRooms(IDLE_ROOM_MS, room => {
    io.to(room.code).emit('kicked', { reason: 'Room closed due to inactivity.' });
    for (const p of room.players.values()) {
      if (!p.socketId) continue;
      const s = io.sockets.sockets.get(p.socketId);
      if (s) {
        s.leave(room.code);
        s.data.roomCode = null;
        s.data.playerId = null;
      }
    }
  });
  if (expired > 0) logger.info('Swept idle rooms', { count: expired });
}, 5 * 60 * 1000);
sweepTimer.unref();

function shutdown(signal) {
  logger.info('Shutting down server', { signal });
  clearInterval(sweepTimer);
  for (const room of rooms.values()) {
    clearTimer(room);
    clearPlayerTimers(room);
  }
  io.close(() => server.close(() => process.exit(0)));
  setTimeout(() => process.exit(0), 2000).unref();
}

if (require.main === module) {
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('uncaughtException', err => {
    logger.error('Uncaught exception', { err });
  });
  process.on('unhandledRejection', err => {
    logger.error('Unhandled promise rejection', { err });
  });
  server.listen(PORT, () => {
    logger.info(`Draw & Guess server listening on http://localhost:${PORT}`, { port: PORT });
  });
}

module.exports = Object.assign(server, {
  default: server,
  server,
  io,
  rooms,
  WORDS,
  WORD_PACKS,
  CATEGORIES,
  AVATARS,
  CHOOSE_SECONDS,
  parseCustomWords,
  makeHint,
  containsProfanity,
  censorText,
  getClientIp,
  roomCreateRateLimited,
  sweepIdleRooms
});
