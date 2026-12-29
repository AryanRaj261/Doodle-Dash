'use strict';

const {
  CHAT_RATE_LIMIT,
  CHAT_RATE_WINDOW_MS,
  DRAW_BATCH_LIMIT,
  DRAW_SEG_LIMIT,
  DRAW_RATE_WINDOW_MS,
  DRAW_ACTION_LIMIT,
  DRAW_ACTION_WINDOW_MS,
  REACT_RATE_LIMIT,
  REACT_RATE_WINDOW_MS,
  TYPING_THROTTLE_MS,
  ROOM_CREATE_LIMIT,
  ROOM_CREATE_WINDOW_MS,
  CLIENT_ERROR_LIMIT,
  CLIENT_ERROR_WINDOW_MS,
  TRUST_PROXY,
  MAX_PER_IP
} = require('../config/constants');

const ipConnections = new Map();
const roomCreateHits = new Map();
const clientErrHits = new Map();

// Extract the client IP safely behind `TRUST_PROXY` reverse-proxy hops.
// Taking the hop from the right prevents clients from spoofing X-Forwarded-For.
function getClientIp(socket, trustHops = TRUST_PROXY) {
  const rawAddr = (socket && socket.handshake && socket.handshake.address) || 'unknown';
  if (!trustHops || !socket || !socket.handshake || !socket.handshake.headers) return rawAddr;
  const xff = socket.handshake.headers['x-forwarded-for'];
  if (typeof xff !== 'string' || !xff.trim()) return rawAddr;
  const parts = xff.split(',').map(s => s.trim()).filter(Boolean);
  if (!parts.length) return rawAddr;
  return parts[Math.max(0, parts.length - trustHops)];
}

function trackIpConnect(ip) {
  const count = (ipConnections.get(ip) || 0) + 1;
  if (count > MAX_PER_IP) return false;
  ipConnections.set(ip, count);
  return true;
}

function trackIpDisconnect(ip) {
  const n = (ipConnections.get(ip) || 1) - 1;
  if (n <= 0) ipConnections.delete(ip);
  else ipConnections.set(ip, n);
}

function windowLimited(map, key, limit, windowMs) {
  const now = Date.now();
  const hits = (map.get(key) || []).filter(t => now - t < windowMs);
  if (hits.length >= limit) {
    map.set(key, hits);
    return true;
  }
  hits.push(now);
  map.set(key, hits);
  return false;
}

function roomCreateRateLimited(ip) {
  return windowLimited(roomCreateHits, ip, ROOM_CREATE_LIMIT, ROOM_CREATE_WINDOW_MS);
}

function clientErrorRateLimited(ip) {
  return windowLimited(clientErrHits, ip, CLIENT_ERROR_LIMIT, CLIENT_ERROR_WINDOW_MS);
}

function pruneRateLimiters() {
  const now = Date.now();
  for (const [k, hits] of roomCreateHits) {
    const fresh = hits.filter(t => now - t < ROOM_CREATE_WINDOW_MS);
    if (fresh.length) roomCreateHits.set(k, fresh);
    else roomCreateHits.delete(k);
  }
  for (const [k, hits] of clientErrHits) {
    const fresh = hits.filter(t => now - t < CLIENT_ERROR_WINDOW_MS);
    if (fresh.length) clientErrHits.set(k, fresh);
    else clientErrHits.delete(k);
  }
}

function chatRateLimited(player) {
  const now = Date.now();
  player.chatTimes = player.chatTimes.filter(t => now - t < CHAT_RATE_WINDOW_MS);
  if (player.chatTimes.length >= CHAT_RATE_LIMIT) return true;
  player.chatTimes.push(now);
  return false;
}

function drawRateLimited(player, segCount) {
  const now = Date.now();
  player.drawEvents = (player.drawEvents || []).filter(e => now - e.t < DRAW_RATE_WINDOW_MS);
  let totalSegs = 0;
  for (const e of player.drawEvents) totalSegs += e.n;
  if (player.drawEvents.length >= DRAW_BATCH_LIMIT || totalSegs + segCount > DRAW_SEG_LIMIT) return true;
  player.drawEvents.push({ t: now, n: segCount });
  return false;
}

function drawActionRateLimited(player) {
  const now = Date.now();
  player.drawActionTimes = (player.drawActionTimes || []).filter(t => now - t < DRAW_ACTION_WINDOW_MS);
  if (player.drawActionTimes.length >= DRAW_ACTION_LIMIT) return true;
  player.drawActionTimes.push(now);
  return false;
}

function reactRateLimited(player) {
  const now = Date.now();
  player.reactTimes = (player.reactTimes || []).filter(t => now - t < REACT_RATE_WINDOW_MS);
  if (player.reactTimes.length >= REACT_RATE_LIMIT) return true;
  player.reactTimes.push(now);
  return false;
}

function typingThrottled(player) {
  const now = Date.now();
  if (now - (player.lastTyping || 0) < TYPING_THROTTLE_MS) return true;
  player.lastTyping = now;
  return false;
}

module.exports = {
  getClientIp,
  trackIpConnect,
  trackIpDisconnect,
  roomCreateRateLimited,
  clientErrorRateLimited,
  pruneRateLimiters,
  chatRateLimited,
  drawRateLimited,
  drawActionRateLimited,
  reactRateLimited,
  typingThrottled
};
