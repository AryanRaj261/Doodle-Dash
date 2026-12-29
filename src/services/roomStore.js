'use strict';

const {
  DEFAULT_ROUNDS,
  TURN_SECONDS,
  MAX_PLAYERS,
  WORD_CHOICES,
  DEFAULT_MAX_HINTS,
  IDLE_ROOM_MS
} = require('../config/constants');
const { WORD_PACKS, WORDS } = require('../config/words');
const { generateCode } = require('../utils/validation');

/** @type {Map<string, any>} */
const rooms = new Map();

function createRoom() {
  const room = {
    code: generateCode(rooms),
    players: new Map(),
    order: [],
    hostId: null,
    phase: 'lobby', // lobby | choosing | drawing | break | over
    round: 0,
    queue: [],
    drawerId: null,
    word: null,
    choices: null,
    revealed: new Set(),
    choiceEndsAt: 0,
    turnEndsAt: 0,
    breakEndsAt: 0,
    timer: null,
    hintTimers: [],
    settings: {
      rounds: DEFAULT_ROUNDS,
      drawTime: TURN_SECONDS,
      hints: true,
      maxHints: DEFAULT_MAX_HINTS,
      wordCount: WORD_CHOICES,
      wordMode: 'normal',
      category: 'all',
      isPublic: false,
      customOnly: false,
      customWords: []
    },
    strokes: [],
    redoStack: [],
    fills: 0,
    firstGuessed: false,
    votes: new Map(),      // voterId -> 'up' | 'down' for current drawing
    kickVotes: new Map(),  // targetId -> Set(voterId)
    stats: new Map(),      // playerId -> { guesses, firstGuesses, fastestMs, likes, drawerGuesses }
    matchTurns: 0,
    matchGuesses: 0,
    summary: null,
    endReason: null,
    usedWords: new Set(),
    turnGains: {},
    lastActivity: Date.now()
  };
  rooms.set(room.code, room);
  return room;
}

function wordPool(room) {
  const custom = room.settings.customWords;
  const needed = room.settings.wordCount || WORD_CHOICES;
  if (room.settings.customOnly && custom.length >= needed) return custom;
  const base = room.settings.category !== 'all' && WORD_PACKS[room.settings.category]
    ? WORD_PACKS[room.settings.category]
    : WORDS;
  return Array.from(new Set(base.concat(custom)));
}

function pickWords(room, n) {
  const pool = wordPool(room);
  let fresh = pool.filter(w => !room.usedWords.has(w));
  if (fresh.length < n) {
    room.usedWords.clear();
    fresh = pool.slice();
  }
  for (let i = fresh.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
  }
  const picked = fresh.slice(0, n);
  picked.forEach(w => room.usedWords.add(w));
  return picked;
}

function clearTimer(room) {
  if (room.timer) clearTimeout(room.timer);
  room.timer = null;
  for (const t of room.hintTimers) clearTimeout(t);
  room.hintTimers = [];
}

function clearPlayerTimers(room) {
  for (const p of room.players.values()) {
    if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
    p.disconnectTimer = null;
  }
}

function getCtx(socket) {
  const code = socket.data.roomCode;
  const pid = socket.data.playerId;
  if (!code || !pid) return null;
  const room = rooms.get(code);
  if (!room) return null;
  const player = room.players.get(pid);
  if (!player || player.socketId !== socket.id) return null;
  return { room, player };
}

function listPublicRooms() {
  const out = [];
  for (const room of rooms.values()) {
    if (!room.settings.isPublic) continue;
    const online = [...room.players.values()].filter(p => !p.offline).length;
    if (online === 0 || room.players.size >= MAX_PLAYERS) continue;
    const host = room.players.get(room.hostId);
    out.push({
      code: room.code,
      host: host ? host.name : 'Host',
      count: room.players.size,
      maxPlayers: MAX_PLAYERS,
      phase: room.phase,
      category: room.settings.category,
      rounds: room.settings.rounds,
      drawTime: room.settings.drawTime
    });
  }
  out.sort((a, b) => b.count - a.count);
  return out.slice(0, 30);
}

function touchRoom(room) {
  if (room) room.lastActivity = Date.now();
}

function sweepIdleRooms(maxIdleMs = IDLE_ROOM_MS, onExpire) {
  const now = Date.now();
  let removed = 0;
  for (const [code, room] of rooms) {
    if ((room.phase === 'lobby' || room.phase === 'over') && now - (room.lastActivity || 0) > maxIdleMs) {
      clearTimer(room);
      clearPlayerTimers(room);
      rooms.delete(code);
      if (onExpire) onExpire(room);
      removed++;
    }
  }
  return removed;
}

module.exports = {
  rooms,
  createRoom,
  touchRoom,
  sweepIdleRooms,
  wordPool,
  pickWords,
  clearTimer,
  clearPlayerTimers,
  getCtx,
  listPublicRooms
};
