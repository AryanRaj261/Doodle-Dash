'use strict';

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  TURN_SECONDS: Number(process.env.TURN_SECONDS) || 80,
  BREAK_SECONDS: Number(process.env.BREAK_SECONDS) || 6,
  CHOOSE_SECONDS: Number(process.env.CHOOSE_SECONDS) || 10,
  RECONNECT_SECONDS: process.env.RECONNECT_SECONDS !== undefined
    ? Math.max(0, Number(process.env.RECONNECT_SECONDS) || 0)
    : 20,

  WORD_CHOICES: 3,
  WORD_CHOICES_MIN: 2,
  WORD_CHOICES_MAX: 5,
  DEFAULT_MAX_HINTS: 3,
  HINTS_MAX: 5,
  WORD_MODES: ['normal', 'hidden'],
  DEFAULT_ROUNDS: 3,
  ROUNDS_MIN: 1,
  ROUNDS_MAX: 10,
  DRAW_TIME_MIN: 30,
  DRAW_TIME_MAX: 180,

  CUSTOM_WORDS_MAX: 300,
  CUSTOM_WORD_LEN: 30,
  CUSTOM_INPUT_MAX: 6000,
  LETTER_RE: /[\p{L}\p{N}]/u,
  CUSTOM_WORD_RE: /^[\p{L}\p{N}](?:[\p{L}\p{N} '\-]*[\p{L}\p{N}])?$/u,

  MIN_PLAYERS: 2,
  MAX_PLAYERS: 8,
  MAX_ROOMS: Number(process.env.MAX_ROOMS) || 200,
  MAX_PER_IP: Number(process.env.MAX_PER_IP) || 30,
  TRUST_PROXY: process.env.TRUST_PROXY !== undefined ? Math.max(0, Number(process.env.TRUST_PROXY) || 0) : 1,
  ALLOWED_ORIGIN: (process.env.ALLOWED_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean),
  IDLE_ROOM_MS: Number(process.env.IDLE_ROOM_MS) || 2 * 60 * 60 * 1000,
  ROOM_CREATE_LIMIT: Number(process.env.ROOM_CREATE_LIMIT) || 10,
  ROOM_CREATE_WINDOW_MS: 60000,
  CLIENT_ERROR_LIMIT: 10,
  CLIENT_ERROR_WINDOW_MS: 60000,

  NAME_MAX: 16,
  MSG_MAX: 100,
  CODE_LEN: 5,
  CODE_ALPHABET: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',

  MAX_SEGMENTS_PER_BATCH: 64,
  MAX_SEGMENTS_PER_TURN: 40000,
  MAX_FILLS_PER_TURN: 150,
  MAX_REDO_STEPS: 50,
  MIN_BRUSH: 1,
  MAX_BRUSH: 60,

  CHAT_RATE_LIMIT: 5,
  CHAT_RATE_WINDOW_MS: 3000,
  DRAW_BATCH_LIMIT: 40,
  DRAW_SEG_LIMIT: 400,
  DRAW_RATE_WINDOW_MS: 1000,
  DRAW_ACTION_LIMIT: 10,
  DRAW_ACTION_WINDOW_MS: 2000,
  REACT_RATE_LIMIT: 6,
  REACT_RATE_WINDOW_MS: 3000,
  TYPING_THROTTLE_MS: 1500,

  REACTIONS: ['👍', '😂', '😮', '🔥', '❤️', '👏', '🤔', '🎨'],
  AVATARS: ['cat', 'pug', 'frog', 'dino', 'panda', 'duck', 'octo', 'alien', 'bot', 'banana', 'avo', 'fox']
};
