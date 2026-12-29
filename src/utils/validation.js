'use strict';

const crypto = require('crypto');
const {
  AVATARS,
  CODE_LEN,
  CODE_ALPHABET,
  NAME_MAX,
  MIN_BRUSH,
  MAX_BRUSH
} = require('../config/constants');

function validAvatar(value, fallbackName) {
  if (typeof value === 'string' && AVATARS.includes(value)) return value;
  let h = 0;
  for (const ch of String(fallbackName || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return AVATARS[h % AVATARS.length];
}

function generateCode(rooms) {
  for (let attempt = 0; attempt < 1000; attempt++) {
    let code = '';
    for (let i = 0; i < CODE_LEN; i++) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  throw new Error('Could not generate room code');
}

function generateToken() {
  return crypto.randomBytes(16).toString('hex');
}

function uniqueName(room, name) {
  const taken = new Set([...room.players.values()].map(p => p.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let i = 2; i < 100; i++) {
    const suffix = ' ' + i;
    const candidate = Array.from(name).slice(0, NAME_MAX - suffix.length).join('') + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return name;
}

function clamp01(n) {
  return Math.min(1, Math.max(0, n));
}

function validSegment(s) {
  if (!s || typeof s !== 'object') return null;
  const r = n => Math.round(clamp01(n) * 10000) / 10000;
  const { c } = s;
  if (typeof c !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(c)) return null;
  const i = Number.isInteger(s.i) && s.i >= 0 && s.i < 2 ** 31 ? s.i : 0;
  if (s.t === 'f') {
    const { x, y } = s;
    if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) return null;
    return { t: 'f', x: r(x), y: r(y), c: c.toLowerCase(), i };
  }
  const { x0, y0, x1, y1, w } = s;
  for (const n of [x0, y0, x1, y1, w]) {
    if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  }
  return {
    x0: r(x0), y0: r(y0), x1: r(x1), y1: r(y1),
    c: c.toLowerCase(),
    w: Math.round(Math.min(MAX_BRUSH, Math.max(MIN_BRUSH, w))),
    i
  };
}

const logger = require('./logger');

function safe(fn, eventName) {
  return (...args) => {
    try {
      fn(...args);
    } catch (err) {
      logger.error('Unhandled handler error', { event: eventName || 'unknown', err });
    }
  };
}

module.exports = {
  validAvatar,
  generateCode,
  generateToken,
  uniqueName,
  clamp01,
  validSegment,
  safe
};
