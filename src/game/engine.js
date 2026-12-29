'use strict';

const {
  BREAK_SECONDS,
  CHOOSE_SECONDS,
  RECONNECT_SECONDS,
  WORD_CHOICES,
  WORD_CHOICES_MIN,
  WORD_CHOICES_MAX,
  HINTS_MAX,
  WORD_MODES,
  ROUNDS_MIN,
  ROUNDS_MAX,
  DRAW_TIME_MIN,
  DRAW_TIME_MAX,
  CUSTOM_WORDS_MAX,
  MIN_PLAYERS,
  MAX_PLAYERS
} = require('../config/constants');
const { CATEGORIES } = require('../config/words');
const { makeHint, letterIndexes } = require('../utils/text');
const { validAvatar, uniqueName, generateToken, safe } = require('../utils/validation');
const { rooms, pickWords, touchRoom, clearTimer, clearPlayerTimers } = require('../services/roomStore');

function createEngine(io) {
  function system(room, text, kind = 'system') {
    io.to(room.code).emit('chat', { type: kind, text });
  }

  function emitHistory(room) {
    if (!room.drawerId) return;
    const drawer = room.players.get(room.drawerId);
    if (!drawer || !drawer.socketId) return;
    io.to(drawer.socketId).emit('history', {
      canUndo: room.strokes.length > 0,
      canRedo: room.redoStack.length > 0
    });
  }

  function emitState(room) {
    const now = Date.now();
    let timeLeft = 0;
    if (room.phase === 'choosing') timeLeft = Math.max(0, room.choiceEndsAt - now);
    if (room.phase === 'drawing') timeLeft = Math.max(0, room.turnEndsAt - now);
    if (room.phase === 'break') timeLeft = Math.max(0, room.breakEndsAt - now);

    const players = room.order.map(id => {
      const p = room.players.get(id);
      return {
        id,
        name: p.name,
        avatar: p.avatar,
        score: p.score,
        guessed: p.guessed,
        offline: !!p.offline,
        isHost: id === room.hostId,
        isDrawer: id === room.drawerId,
        gained: room.turnGains[id] || 0
      };
    });

    const rating = { up: 0, down: 0 };
    for (const v of room.votes.values()) {
      if (v === 'up') rating.up++;
      else if (v === 'down') rating.down++;
    }

    const base = {
      code: room.code,
      phase: room.phase,
      round: room.round,
      rounds: room.settings.rounds,
      turnSeconds: room.settings.drawTime,
      chooseSeconds: CHOOSE_SECONDS,
      breakSeconds: BREAK_SECONDS,
      timeLeft,
      drawerId: room.drawerId,
      endReason: room.phase === 'break' ? room.endReason : null,
      hint: room.word
        ? (room.settings.wordMode === 'hidden' ? null : makeHint(room.word, room.revealed))
        : null,
      wordMode: room.settings.wordMode,
      rating,
      summary: room.phase === 'over' ? room.summary : null,
      players,
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS
    };

    const publicSettings = {
      rounds: room.settings.rounds,
      drawTime: room.settings.drawTime,
      hints: room.settings.hints,
      maxHints: room.settings.maxHints,
      wordCount: room.settings.wordCount,
      wordMode: room.settings.wordMode,
      category: room.settings.category,
      isPublic: room.settings.isPublic,
      customOnly: room.settings.customOnly,
      customCount: room.settings.customWords.length,
      categories: CATEGORIES,
      wordModes: WORD_MODES,
      limits: {
        roundsMin: ROUNDS_MIN,
        roundsMax: ROUNDS_MAX,
        drawTimeMin: DRAW_TIME_MIN,
        drawTimeMax: DRAW_TIME_MAX,
        customWordsMax: CUSTOM_WORDS_MAX,
        wordChoices: room.settings.wordCount || WORD_CHOICES,
        wordChoicesMin: WORD_CHOICES_MIN,
        wordChoicesMax: WORD_CHOICES_MAX,
        hintsMax: HINTS_MAX
      }
    };

    for (const id of room.order) {
      const p = room.players.get(id);
      if (!p.socketId) continue;
      const isDrawer = id === room.drawerId;
      const knows = room.phase === 'break' || isDrawer || p.guessed;
      io.to(p.socketId).emit('state', {
        ...base,
        you: id,
        yourVote: room.votes.get(id) || null,
        word: room.word && knows ? room.word : null,
        choices: room.phase === 'choosing' && isDrawer ? room.choices : null,
        canUndo: isDrawer && room.phase === 'drawing' ? room.strokes.length > 0 : false,
        canRedo: isDrawer && room.phase === 'drawing' ? room.redoStack.length > 0 : false,
        settings: id === room.hostId
          ? { ...publicSettings, customWords: room.settings.customWords }
          : publicSettings
      });
    }
  }

  function addPlayer(room, socket, rawName, rawAvatar) {
    const name = uniqueName(room, rawName);
    const id = socket.id;
    const token = generateToken();
    room.players.set(id, {
      id,
      socketId: socket.id,
      token,
      name,
      avatar: validAvatar(rawAvatar, name),
      score: 0,
      guessed: false,
      offline: false,
      disconnectTimer: null,
      chatTimes: [],
      drawEvents: [],
      drawActionTimes: []
    });
    room.order.push(id);
    if (!room.hostId) room.hostId = id;
    if (['choosing', 'drawing', 'break'].includes(room.phase)) room.queue.push(id);
    socket.join(room.code);
    socket.data.roomCode = room.code;
    socket.data.playerId = id;
    return { id, name, token };
  }

  function announceJoin(room, socket, name) {
    socket.emit('strokes', room.strokes);
    system(room, `${name} joined the room`, 'join');
    emitState(room);
  }

  function getStats(room, id) {
    let st = room.stats.get(id);
    if (!st) {
      st = { guesses: 0, firstGuesses: 0, fastestMs: null, likes: 0, drawerGuesses: 0 };
      room.stats.set(id, st);
    }
    return st;
  }

  function buildMatchSummary(room) {
    const ranking = [...room.players.values()].sort((a, b) => b.score - a.score);
    const players = ranking.map(p => {
      const st = getStats(room, p.id);
      return {
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        score: p.score,
        guesses: st.guesses,
        firstGuesses: st.firstGuesses,
        likes: st.likes,
        drawerGuesses: st.drawerGuesses,
        fastestSec: st.fastestMs != null ? Math.max(0.1, Math.round(st.fastestMs / 100) / 10) : null
      };
    });

    const awards = [];
    const pickTop = (list, key, asc) => {
      const eligible = list.filter(p => p[key] != null && p[key] > 0);
      if (!eligible.length) return null;
      eligible.sort((a, b) => asc ? a[key] - b[key] : b[key] - a[key]);
      return eligible[0];
    };

    const fastest = pickTop(players, 'fastestSec', true);
    if (fastest) {
      awards.push({
        icon: '⚡',
        title: 'Speed Demon',
        winner: fastest.name,
        avatar: fastest.avatar,
        detail: `Guessed in ${fastest.fastestSec}s`
      });
    }

    const bestGuesser = pickTop(players, 'guesses', false);
    if (bestGuesser) {
      awards.push({
        icon: '🧠',
        title: 'Mind Reader',
        winner: bestGuesser.name,
        avatar: bestGuesser.avatar,
        detail: `${bestGuesser.guesses} correct guess${bestGuesser.guesses === 1 ? '' : 'es'}`
      });
    }

    const mostLiked = pickTop(players, 'likes', false);
    if (mostLiked) {
      awards.push({
        icon: '🎨',
        title: 'Crowd Favorite',
        winner: mostLiked.name,
        avatar: mostLiked.avatar,
        detail: `${mostLiked.likes} 👍 like${mostLiked.likes === 1 ? '' : 's'}`
      });
    }

    const bestArtist = pickTop(players, 'drawerGuesses', false);
    if (bestArtist) {
      awards.push({
        icon: '🖌️',
        title: 'Master Artist',
        winner: bestArtist.name,
        avatar: bestArtist.avatar,
        detail: `${bestArtist.drawerGuesses} guess${bestArtist.drawerGuesses === 1 ? '' : 'es'} inspired`
      });
    }

    return {
      totalTurns: room.matchTurns,
      totalGuesses: room.matchGuesses,
      awards: awards.slice(0, 4),
      players
    };
  }

  function startGame(room) {
    clearTimer(room);
    for (const p of room.players.values()) {
      p.score = 0;
      p.guessed = false;
    }
    room.round = 0;
    room.queue = [];
    room.turnGains = {};
    room.stats.clear();
    room.matchTurns = 0;
    room.matchGuesses = 0;
    room.summary = null;
    system(room, 'The game is starting! Get your pencils ready ✏️');
    nextTurn(room);
  }

  function nextTurn(room) {
    clearTimer(room);
    if (rooms.get(room.code) !== room) return;
    if (room.players.size < MIN_PLAYERS) return toLobby(room);
    const onlineIds = room.order.filter(id => {
      const p = room.players.get(id);
      return p && !p.offline;
    });
    if (onlineIds.length === 0) return toLobby(room);
    // If someone is mid-reload during the grace window and fewer than MIN_PLAYERS are online,
    // wait briefly instead of burning rounds with a solo player.
    if (onlineIds.length < MIN_PLAYERS) {
      room.timer = setTimeout(safe(() => nextTurn(room), 'nextTurnWait'), 1000);
      return;
    }
    while (room.queue.length) {
      const id = room.queue.shift();
      const p = room.players.get(id);
      if (p && !p.offline) return startTurn(room, id);
    }
    room.round += 1;
    if (room.round > room.settings.rounds) return endGame(room);
    room.queue = onlineIds;
    system(room, `Round ${room.round} of ${room.settings.rounds}`);
    return nextTurn(room);
  }

  function startTurn(room, drawerId) {
    const drawer = room.players.get(drawerId);
    if (!drawer) return nextTurn(room);
    touchRoom(room);
    room.phase = 'choosing';
    room.drawerId = drawerId;
    room.word = null;
    room.revealed = new Set();
    room.choices = pickWords(room, room.settings.wordCount || WORD_CHOICES);
    room.strokes = [];
    room.redoStack = [];
    room.fills = 0;
    room.firstGuessed = false;
    room.votes.clear();
    room.turnGains = {};
    for (const p of room.players.values()) p.guessed = false;
    room.choiceEndsAt = Date.now() + CHOOSE_SECONDS * 1000;
    room.timer = setTimeout(safe(() => {
      if (rooms.get(room.code) !== room || !room.choices || !room.choices.length) return;
      chooseWord(room, Math.floor(Math.random() * room.choices.length));
    }, 'chooseTimeout'), CHOOSE_SECONDS * 1000);

    io.to(room.code).emit('clear');
    system(room, `${drawer.name} is choosing a word…`, 'drawer');
    emitState(room);
  }

  function chooseWord(room, index) {
    if (room.phase !== 'choosing' || !room.choices) return;
    if (!Number.isInteger(index) || index < 0 || index >= room.choices.length) return;
    clearTimer(room);
    room.word = room.choices[index];
    room.choices = null;
    startDrawing(room);
  }

  function startDrawing(room) {
    const drawer = room.players.get(room.drawerId);
    if (!drawer) return nextTurn(room);
    touchRoom(room);
    const drawTime = room.settings.drawTime;
    room.phase = 'drawing';
    room.matchTurns += 1;
    room.revealed = new Set();
    room.firstGuessed = false;
    room.turnStartedAt = Date.now();
    room.turnEndsAt = room.turnStartedAt + drawTime * 1000;
    room.timer = setTimeout(safe(() => endTurn(room, 'time'), 'turnTimeout'), drawTime * 1000);

    if (room.settings.hints && room.settings.maxHints > 0 && room.settings.wordMode !== 'hidden') {
      const letters = letterIndexes(room.word).length;
      const cap = Math.min(room.settings.maxHints, Math.floor(letters / 2));
      const count = letters < 3 ? 0 : Math.max(0, Math.min(cap, Math.max(1, Math.floor(letters / 3))));
      for (let i = 1; i <= count; i++) {
        // Reveal letters as time runs low (~40% to ~85% of the turn elapsed).
        const at = drawTime * 1000 * (0.40 + (0.45 * i) / (count + 1));
        room.hintTimers.push(setTimeout(safe(() => revealHint(room), 'hintTimer'), at));
      }
    }

    system(room, `${drawer.name} is drawing now!`, 'drawer');
    emitState(room);
  }

  function revealHint(room) {
    if (room.phase !== 'drawing' || !room.word) return;
    const hidden = letterIndexes(room.word).filter(i => !room.revealed.has(i));
    if (hidden.length <= 1) return;
    room.revealed.add(hidden[Math.floor(Math.random() * hidden.length)]);
    system(room, 'Hint: a letter was revealed 💡');
    emitState(room);
  }

  function endTurn(room, reason) {
    if (room.phase !== 'drawing') return;
    clearTimer(room);
    room.phase = 'break';
    room.endReason = reason || null;
    if (reason === 'time') system(room, "Time's up!");
    else if (reason === 'all') system(room, 'Everyone guessed it! 🎉');
    system(room, `The word was "${room.word}"`, 'reveal');
    room.breakEndsAt = Date.now() + BREAK_SECONDS * 1000;
    room.timer = setTimeout(safe(() => {
      if (rooms.get(room.code) !== room) return;
      room.word = null;
      room.drawerId = null;
      room.revealed = new Set();
      nextTurn(room);
    }, 'breakTimeout'), BREAK_SECONDS * 1000);
    emitState(room);
  }

  function endGame(room) {
    clearTimer(room);
    touchRoom(room);
    room.phase = 'over';
    room.drawerId = null;
    room.word = null;
    room.choices = null;
    room.queue = [];
    room.summary = buildMatchSummary(room);
    const ranking = [...room.players.values()].sort((a, b) => b.score - a.score);
    if (ranking.length) {
      const top = ranking[0].score;
      const winners = ranking.filter(p => p.score === top).map(p => p.name);
      system(room, `Game over! 🏆 ${winners.join(' & ')} won with ${top} points`, 'reveal');
    }
    emitState(room);
  }

  function toLobby(room) {
    clearTimer(room);
    room.phase = 'lobby';
    room.drawerId = null;
    room.word = null;
    room.choices = null;
    room.queue = [];
    room.round = 0;
    room.strokes = [];
    room.redoStack = [];
    room.fills = 0;
    room.turnGains = {};
    for (const p of room.players.values()) p.guessed = false;
    io.to(room.code).emit('clear');
    system(room, `Not enough players. Waiting for at least ${MIN_PLAYERS}…`);
    emitState(room);
  }

  function allGuessed(room) {
    const guessers = [...room.players.values()].filter(p => p.id !== room.drawerId);
    return guessers.length > 0 && guessers.every(p => p.guessed);
  }

  function evictPlayer(room, playerId, reason = 'left') {
    if (rooms.get(room.code) !== room) return;
    const player = room.players.get(playerId);
    if (!player) return;
    if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
    player.disconnectTimer = null;

    room.players.delete(playerId);
    room.order = room.order.filter(id => id !== playerId);
    room.queue = room.queue.filter(id => id !== playerId);
    delete room.turnGains[playerId];
    room.votes.delete(playerId);
    room.kickVotes.delete(playerId);
    for (const voters of room.kickVotes.values()) voters.delete(playerId);

    if (room.players.size === 0) {
      clearTimer(room);
      clearPlayerTimers(room);
      rooms.delete(room.code);
      return;
    }

    if (room.hostId === playerId) {
      const nextHost = room.order.find(id => !room.players.get(id).offline) || room.order[0];
      room.hostId = nextHost;
    }
    const leaveMsg = reason === 'kicked'
      ? `${player.name} was kicked by the host`
      : reason === 'votekicked'
        ? `${player.name} was vote-kicked from the room`
        : `${player.name} left the room`;
    system(room, leaveMsg, 'leave');

    if (['choosing', 'drawing', 'break'].includes(room.phase)) {
      if (room.players.size < MIN_PLAYERS) return toLobby(room);
      if (room.phase === 'choosing' && room.drawerId === playerId) {
        system(room, 'The drawer left before choosing a word. Skipping their turn.');
        room.drawerId = null;
        room.choices = null;
        return nextTurn(room);
      }
      if (room.phase === 'drawing' && room.drawerId === playerId) {
        system(room, 'The drawer left, so this turn is over.');
        room.drawerId = null;
        return endTurn(room, 'drawer-left');
      }
      if (room.phase === 'drawing' && allGuessed(room)) return endTurn(room, 'all');
    }
    emitState(room);
  }

  function handleDisconnect(socket, immediate) {
    const code = socket.data.roomCode;
    const pid = socket.data.playerId;
    socket.data.roomCode = null;
    socket.data.playerId = null;
    if (!code || !pid) return;
    const room = rooms.get(code);
    if (!room) return;
    const player = room.players.get(pid);
    if (!player || player.socketId !== socket.id) return;

    socket.leave(code);
    player.socketId = null;

    if (immediate || RECONNECT_SECONDS <= 0) {
      return evictPlayer(room, pid, 'left');
    }

    player.offline = true;
    if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
    player.disconnectTimer = setTimeout(safe(() => {
      evictPlayer(room, pid, 'left');
    }, 'disconnectTimeout'), RECONNECT_SECONDS * 1000);
    emitState(room);
  }

    return {
    system,
    emitHistory,
    emitState,
    getStats,
    addPlayer,
    announceJoin,
    startGame,
    chooseWord,
    endTurn,
    allGuessed,
    evictPlayer,
    handleDisconnect
  };
}

module.exports = { createEngine };
