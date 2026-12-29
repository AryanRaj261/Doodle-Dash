'use strict';

const {
  NAME_MAX,
  MSG_MAX,
  MIN_PLAYERS,
  MAX_PLAYERS,
  MAX_ROOMS,
  ROUNDS_MIN,
  ROUNDS_MAX,
  DRAW_TIME_MIN,
  DRAW_TIME_MAX,
  WORD_CHOICES_MIN,
  WORD_CHOICES_MAX,
  HINTS_MAX,
  WORD_MODES,
  MAX_SEGMENTS_PER_BATCH,
  MAX_SEGMENTS_PER_TURN,
  MAX_FILLS_PER_TURN,
  MAX_REDO_STEPS,
  REACTIONS
} = require('../config/constants');
const { CATEGORIES } = require('../config/words');
const { cleanText, norm, isCorrectGuess, leaksWord, levenshtein, parseCustomWords } = require('../utils/text');
const { containsProfanity, censorText } = require('../utils/wordFilter');
const logger = require('../utils/logger');
const { validSegment, safe } = require('../utils/validation');
const {
  getClientIp,
  trackIpConnect,
  trackIpDisconnect,
  roomCreateRateLimited,
  chatRateLimited,
  drawRateLimited,
  drawActionRateLimited,
  reactRateLimited,
  typingThrottled
} = require('../services/rateLimiter');
const { rooms, createRoom, touchRoom, getCtx, listPublicRooms } = require('../services/roomStore');

function registerSocketHandlers(io, engine) {
  io.on('connection', socket => {
    const ip = getClientIp(socket);
    if (!trackIpConnect(ip)) {
      socket.disconnect(true);
      return;
    }
    socket.on('disconnect', () => trackIpDisconnect(ip));

    socket.data.roomCode = null;
    socket.data.playerId = null;

    socket.on('listRooms', safe(cb => {
      if (typeof cb === 'function') cb({ rooms: listPublicRooms() });
    }, 'listRooms'));

    socket.on('createRoom', safe((data, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      if (socket.data.roomCode) return reply({ error: 'You are already in a room.' });
      if (roomCreateRateLimited(ip)) return reply({ error: 'Too many rooms created. Wait a minute and try again.' });
      if (rooms.size >= MAX_ROOMS) return reply({ error: 'Server is busy right now. Try again soon.' });
      const name = cleanText(data && data.name, NAME_MAX);
      if (!name) return reply({ error: 'Please enter a name.' });
      if (containsProfanity(name)) return reply({ error: 'Please choose a different name.' });
      const room = createRoom();
      const { id, name: finalName, token } = engine.addPlayer(room, socket, name, data && data.avatar);
      reply({ ok: true, code: room.code, token, id });
      engine.announceJoin(room, socket, finalName);
    }, 'createRoom'));

    socket.on('joinRoom', safe((data, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      if (socket.data.roomCode) return reply({ error: 'You are already in a room.' });
      const name = cleanText(data && data.name, NAME_MAX);
      if (!name) return reply({ error: 'Please enter a name.' });
      if (containsProfanity(name)) return reply({ error: 'Please choose a different name.' });
      const code = data && typeof data.code === 'string' ? data.code.trim().toUpperCase() : '';
      if (!/^[A-Z0-9]{5}$/.test(code)) return reply({ error: 'Room codes are 5 letters/numbers.' });
      const room = rooms.get(code);
      if (!room) return reply({ error: 'Room not found. Check the code?' });
      if (room.players.size >= MAX_PLAYERS) return reply({ error: `That room is full (${MAX_PLAYERS} players max).` });
      touchRoom(room);
      const { id, name: finalName, token } = engine.addPlayer(room, socket, name, data && data.avatar);
      reply({ ok: true, code: room.code, token, id });
      engine.announceJoin(room, socket, finalName);
    }, 'joinRoom'));

    socket.on('quickPlay', safe((data, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      if (socket.data.roomCode) return reply({ error: 'You are already in a room.' });
      const name = cleanText(data && data.name, NAME_MAX);
      if (!name) return reply({ error: 'Please enter a name.' });
      if (containsProfanity(name)) return reply({ error: 'Please choose a different name.' });
      const open = listPublicRooms();
      let room = open.length ? rooms.get(open[0].code) : null;
      if (!room || room.players.size >= MAX_PLAYERS) {
        if (roomCreateRateLimited(ip)) return reply({ error: 'Too many rooms created. Wait a minute and try again.' });
        if (rooms.size >= MAX_ROOMS) return reply({ error: 'Server is busy right now. Try again soon.' });
        room = createRoom();
        room.settings.isPublic = true;
      } else {
        touchRoom(room);
      }
      const { id, name: finalName, token } = engine.addPlayer(room, socket, name, data && data.avatar);
      reply({ ok: true, code: room.code, token, id });
      engine.announceJoin(room, socket, finalName);
    }, 'quickPlay'));

    socket.on('rejoinRoom', safe((data, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      if (socket.data.roomCode) return reply({ error: 'You are already in a room.' });
      const code = data && typeof data.code === 'string' ? data.code.trim().toUpperCase() : '';
      const token = data && typeof data.token === 'string' ? data.token : '';
      if (!/^[A-Z0-9]{5}$/.test(code) || !/^[a-f0-9]{32}$/.test(token)) {
        return reply({ error: 'Session expired.' });
      }
      const room = rooms.get(code);
      if (!room) return reply({ error: 'Room no longer exists.' });
      const player = [...room.players.values()].find(p => p.token === token);
      if (!player) return reply({ error: 'Session expired.' });

      if (player.disconnectTimer) {
        clearTimeout(player.disconnectTimer);
        player.disconnectTimer = null;
      }
      if (player.socketId && player.socketId !== socket.id) {
        const oldSock = io.sockets.sockets.get(player.socketId);
        if (oldSock) {
          oldSock.leave(code);
          oldSock.data.roomCode = null;
          oldSock.data.playerId = null;
        }
      }

      player.socketId = socket.id;
      player.offline = false;
      socket.join(code);
      socket.data.roomCode = code;
      socket.data.playerId = player.id;
      touchRoom(room);

      reply({ ok: true, code: room.code, token: player.token, id: player.id });
      socket.emit('strokes', room.strokes);
      engine.system(room, `${player.name} reconnected`, 'join');
      engine.emitState(room);
    }, 'rejoinRoom'));

    socket.on('kickPlayer', safe((targetId, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      const ctx = getCtx(socket);
      if (!ctx) return reply({ error: 'Not in a room.' });
      const { room, player } = ctx;
      if (player.id !== room.hostId) return reply({ error: 'Only the host can kick players.' });
      if (typeof targetId !== 'string' || targetId === player.id) return reply({ error: 'Invalid player.' });
      const target = room.players.get(targetId);
      if (!target) return reply({ error: 'Player not found.' });

      if (target.socketId) {
        const ts = io.sockets.sockets.get(target.socketId);
        if (ts) {
          ts.emit('kicked', { reason: 'You were removed by the host.' });
          ts.leave(room.code);
          ts.data.roomCode = null;
          ts.data.playerId = null;
        }
        target.socketId = null;
      }
      engine.evictPlayer(room, targetId, 'kicked');
      logger.info('Player kicked by host', { room: room.code, host: player.name, target: target.name });
      reply({ ok: true, name: target.name });
    }, 'kickPlayer'));

    socket.on('voteKick', safe((targetId, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      const ctx = getCtx(socket);
      if (!ctx) return reply({ error: 'Not in a room.' });
      const { room, player } = ctx;
      if (typeof targetId !== 'string' || targetId === player.id) return reply({ error: 'Invalid player.' });
      const target = room.players.get(targetId);
      if (!target) return reply({ error: 'Player not found.' });
      const onlineCount = [...room.players.values()].filter(p => !p.offline).length;
      if (onlineCount < 3) return reply({ error: 'Need at least 3 players to vote-kick.' });

      let voters = room.kickVotes.get(targetId);
      if (!voters) { voters = new Set(); room.kickVotes.set(targetId, voters); }
      if (voters.has(player.id)) return reply({ error: 'You already voted to kick this player.' });
      voters.add(player.id);
      touchRoom(room);

      const needed = Math.max(2, Math.ceil((onlineCount - 1) / 2));
      engine.system(room, `${player.name} voted to kick ${target.name} (${voters.size}/${needed})`, 'warn');
      if (voters.size >= needed) {
        if (target.socketId) {
          const ts = io.sockets.sockets.get(target.socketId);
          if (ts) {
            ts.emit('kicked', { reason: 'You were vote-kicked from the room.' });
            ts.leave(room.code);
            ts.data.roomCode = null;
            ts.data.playerId = null;
          }
          target.socketId = null;
        }
        engine.evictPlayer(room, targetId, 'votekicked');
        logger.info('Player vote-kicked', { room: room.code, target: target.name, votes: voters.size });
        return reply({ ok: true, kicked: true });
      }
      reply({ ok: true, votes: voters.size, needed });
    }, 'voteKick'));

    socket.on('rateDrawing', safe((vote, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      const ctx = getCtx(socket);
      if (!ctx) return reply({ error: 'Not in a room.' });
      const { room, player } = ctx;
      if (room.phase !== 'drawing') return reply({ error: 'You can only rate while drawing is active.' });
      if (player.id === room.drawerId) return reply({ error: "You can't rate your own drawing." });
      if (vote !== 'up' && vote !== 'down') return reply({ error: 'Invalid rating.' });
      if (room.votes.has(player.id)) return reply({ error: 'You already rated this drawing.' });

      room.votes.set(player.id, vote);
      if (vote === 'up' && room.drawerId) {
        engine.getStats(room, room.drawerId).likes += 1;
      }
      touchRoom(room);
      engine.system(
        room,
        vote === 'up' ? `${player.name} liked the drawing! 👍` : `${player.name} disliked the drawing! 👎`,
        vote === 'up' ? 'join' : 'leave'
      );
      engine.emitState(room);
      reply({ ok: true });
    }, 'rateDrawing'));

    socket.on('startGame', safe(() => {
      const ctx = getCtx(socket);
      if (!ctx) return;
      const { room, player } = ctx;
      if (player.id !== room.hostId) return;
      if (room.phase !== 'lobby' && room.phase !== 'over') return;
      if (room.players.size < MIN_PLAYERS) {
        return socket.emit('chat', { type: 'warn', text: `You need at least ${MIN_PLAYERS} players to start.` });
      }
      const onlineCount = [...room.players.values()].filter(p => !p.offline).length;
      if (onlineCount < MIN_PLAYERS) {
        return socket.emit('chat', { type: 'warn', text: `Wait for at least ${MIN_PLAYERS} online players to start.` });
      }
      touchRoom(room);
      engine.startGame(room);
    }, 'startGame'));

    socket.on('chooseWord', safe(index => {
      const ctx = getCtx(socket);
      if (!ctx) return;
      const { room, player } = ctx;
      if (room.phase !== 'choosing' || player.id !== room.drawerId) return;
      touchRoom(room);
      engine.chooseWord(room, index);
    }, 'chooseWord'));

    socket.on('updateSettings', safe((data, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      const ctx = getCtx(socket);
      if (!ctx) return reply({ error: 'Not in a room.' });
      const { room, player } = ctx;
      if (player.id !== room.hostId) return reply({ error: 'Only the host can change settings.' });
      if (room.phase !== 'lobby' && room.phase !== 'over') return reply({ error: 'Settings are locked during a game.' });
      if (!data || typeof data !== 'object') return reply({ error: 'Invalid settings.' });

      const s = room.settings;
      if (data.rounds !== undefined) {
        const r = Math.round(Number(data.rounds));
        if (Number.isFinite(r)) s.rounds = Math.min(ROUNDS_MAX, Math.max(ROUNDS_MIN, r));
      }
      if (data.drawTime !== undefined) {
        const t = Math.round(Number(data.drawTime) / 10) * 10;
        if (Number.isFinite(t)) s.drawTime = Math.min(DRAW_TIME_MAX, Math.max(DRAW_TIME_MIN, t));
      }
      if (typeof data.hints === 'boolean') {
        s.hints = data.hints;
        if (!data.hints) s.maxHints = 0;
        else if (s.maxHints === 0) s.maxHints = 3;
      }
      if (data.maxHints !== undefined) {
        const h = Math.round(Number(data.maxHints));
        if (Number.isFinite(h)) {
          s.maxHints = Math.min(HINTS_MAX, Math.max(0, h));
          s.hints = s.maxHints > 0;
        }
      }
      if (data.wordCount !== undefined) {
        const wc = Math.round(Number(data.wordCount));
        if (Number.isFinite(wc)) s.wordCount = Math.min(WORD_CHOICES_MAX, Math.max(WORD_CHOICES_MIN, wc));
      }
      if (typeof data.wordMode === 'string' && WORD_MODES.includes(data.wordMode)) {
        s.wordMode = data.wordMode;
      }
      if (typeof data.isPublic === 'boolean') s.isPublic = data.isPublic;
      if (typeof data.category === 'string' && CATEGORIES.includes(data.category)) {
        if (s.category !== data.category) {
          s.category = data.category;
          room.usedWords.clear();
        }
      }
      if (typeof data.customOnly === 'boolean') s.customOnly = data.customOnly;
      if (data.customWords !== undefined) {
        s.customWords = parseCustomWords(data.customWords);
        room.usedWords.clear();
      }
      touchRoom(room);
      engine.emitState(room);
      reply({ ok: true, customCount: s.customWords.length });
    }, 'updateSettings'));

    socket.on('draw', safe(batch => {
      const ctx = getCtx(socket);
      if (!ctx) return;
      const { room, player } = ctx;
      if (room.phase !== 'drawing' || player.id !== room.drawerId) return;
      if (!Array.isArray(batch) || batch.length === 0 || batch.length > MAX_SEGMENTS_PER_BATCH) return;
      const clean = [];
      let fills = 0;
      for (const s of batch) {
        const seg = validSegment(s);
        if (!seg) continue;
        if (seg.t === 'f') {
          if (room.fills + fills >= MAX_FILLS_PER_TURN) continue;
          fills++;
        }
        clean.push(seg);
      }
      if (!clean.length) return;
      if (drawRateLimited(player, clean.length)) return;
      if (room.strokes.length + clean.length > MAX_SEGMENTS_PER_TURN) return;
      const historyChanged = room.strokes.length === 0 || room.redoStack.length > 0;
      room.fills += fills;
      for (const seg of clean) room.strokes.push(seg);
      room.redoStack = [];
      touchRoom(room);
      socket.to(room.code).emit('draw', clean);
      if (historyChanged) engine.emitHistory(room);
    }, 'draw'));

    socket.on('undo', safe(() => {
      const ctx = getCtx(socket);
      if (!ctx) return;
      const { room, player } = ctx;
      if (room.phase !== 'drawing' || player.id !== room.drawerId) return;
      if (drawActionRateLimited(player)) return;
      if (!room.strokes.length) return;
      const lastId = room.strokes[room.strokes.length - 1].i;
      const removed = [];
      while (room.strokes.length && room.strokes[room.strokes.length - 1].i === lastId) {
        const op = room.strokes.pop();
        if (op.t === 'f') room.fills = Math.max(0, room.fills - 1);
        removed.push(op);
      }
      removed.reverse();
      room.redoStack.push(removed);
      if (room.redoStack.length > MAX_REDO_STEPS) room.redoStack.shift();
      io.to(room.code).emit('strokes', room.strokes);
      engine.emitHistory(room);
    }, 'undo'));

    socket.on('redo', safe(() => {
      const ctx = getCtx(socket);
      if (!ctx) return;
      const { room, player } = ctx;
      if (room.phase !== 'drawing' || player.id !== room.drawerId) return;
      if (drawActionRateLimited(player)) return;
      if (!room.redoStack.length) return;
      const ops = room.redoStack.pop();
      if (room.strokes.length + ops.length > MAX_SEGMENTS_PER_TURN) {
        engine.emitHistory(room);
        return;
      }
      for (const op of ops) {
        if (op.t === 'f') {
          if (room.fills >= MAX_FILLS_PER_TURN) continue;
          room.fills++;
        }
        room.strokes.push(op);
      }
      io.to(room.code).emit('strokes', room.strokes);
      engine.emitHistory(room);
    }, 'redo'));

    socket.on('clear', safe(() => {
      const ctx = getCtx(socket);
      if (!ctx) return;
      const { room, player } = ctx;
      if (room.phase !== 'drawing' || player.id !== room.drawerId) return;
      if (drawActionRateLimited(player)) return;
      room.strokes = [];
      room.redoStack = [];
      room.fills = 0;
      touchRoom(room);
      socket.to(room.code).emit('clear');
      engine.emitHistory(room);
    }, 'clear'));

    socket.on('react', safe(emoji => {
      const ctx = getCtx(socket);
      if (!ctx) return;
      const { room, player } = ctx;
      if (typeof emoji !== 'string' || !REACTIONS.includes(emoji)) return;
      if (reactRateLimited(player)) return;
      touchRoom(room);
      io.to(room.code).emit('reaction', { emoji, name: player.name, id: player.id });
    }, 'react'));

    socket.on('typing', safe(() => {
      const ctx = getCtx(socket);
      if (!ctx) return;
      const { room, player } = ctx;
      if (typingThrottled(player)) return;
      socket.to(room.code).emit('typing', { id: player.id });
    }, 'typing'));

    socket.on('chat', safe(text => {
      const ctx = getCtx(socket);
      if (!ctx) return;
      const { room, player } = ctx;
      const msg = cleanText(text, MSG_MAX);
      if (!msg) return;
      touchRoom(room);
      if (chatRateLimited(player)) {
        return socket.emit('chat', { type: 'warn', text: 'Whoa, slow down a little!' });
      }

      if (room.phase === 'drawing' && room.word) {
        const knowsWord = player.id === room.drawerId || player.guessed;
        if (knowsWord) {
          if (leaksWord(msg, room.word)) {
            return socket.emit('chat', { type: 'warn', text: "No spoilers! You can't reveal the word." });
          }
        } else if (isCorrectGuess(msg, room.word)) {
          const secondsLeft = Math.max(0, Math.ceil((room.turnEndsAt - Date.now()) / 1000));
          const elapsedMs = Math.max(100, Date.now() - (room.turnStartedAt || (room.turnEndsAt - room.settings.drawTime * 1000)));
          const gain = 50 + secondsLeft;
          const first = !room.firstGuessed;
          room.firstGuessed = true;
          room.matchGuesses += 1;
          player.score += gain;
          player.guessed = true;
          room.turnGains[player.id] = (room.turnGains[player.id] || 0) + gain;
          const pst = engine.getStats(room, player.id);
          pst.guesses += 1;
          if (first) pst.firstGuesses += 1;
          if (pst.fastestMs === null || elapsedMs < pst.fastestMs) pst.fastestMs = elapsedMs;
          const drawer = room.players.get(room.drawerId);
          if (drawer) {
            drawer.score += 25;
            room.turnGains[drawer.id] = (room.turnGains[drawer.id] || 0) + 25;
            engine.getStats(room, drawer.id).drawerGuesses += 1;
          }
          const tag = first ? ' ⚡ First!' : '';
          socket.emit('chat', { type: 'correct', self: true, first, text: `You guessed it: "${room.word}" (+${gain})${tag}` });
          socket.to(room.code).emit('chat', { type: 'correct', first, text: `${player.name} guessed the word! (+${gain})${tag}` });
          if (engine.allGuessed(room)) return engine.endTurn(room, 'all');
          return engine.emitState(room);
        } else {
          const a = norm(msg);
          const b = norm(room.word);
          if (b.length >= 4 && levenshtein(a, b) === 1) {
            socket.emit('chat', { type: 'close', text: `"${msg}" is very close!` });
          }
        }
      }

      io.to(room.code).emit('chat', { type: 'msg', name: player.name, text: censorText(msg) });
    }, 'chat'));

    socket.on('leaveRoom', safe(() => engine.handleDisconnect(socket, true), 'leaveRoom'));
    socket.on('disconnect', safe(() => engine.handleDisconnect(socket, false), 'disconnect'));
  });
}

module.exports = { registerSocketHandlers };
