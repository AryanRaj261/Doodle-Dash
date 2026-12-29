'use strict';

const {
  CUSTOM_WORDS_MAX,
  CUSTOM_WORD_LEN,
  CUSTOM_INPUT_MAX,
  LETTER_RE,
  CUSTOM_WORD_RE
} = require('../config/constants');
const { containsProfanity } = require('./wordFilter');

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  const s = value
    .replace(/[\u0000-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(s).slice(0, max).join('').trim();
}

function norm(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function isCorrectGuess(msg, word) {
  const m = norm(msg);
  const w = norm(word);
  if (!m || !w) return false;
  if (m === w || m.replace(/ /g, '') === w.replace(/ /g, '')) return true;
  return (' ' + m + ' ').includes(' ' + w + ' ');
}

function leaksWord(msg, word) {
  const m = norm(msg).replace(/ /g, '');
  const w = norm(word).replace(/ /g, '');
  return w.length > 0 && m.includes(w);
}

function levenshtein(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

function makeHint(word, revealed) {
  return Array.from(word)
    .map((ch, i) => (LETTER_RE.test(ch) && !(revealed && revealed.has(i)) ? '_' : ch))
    .join('');
}

function letterIndexes(word) {
  const out = [];
  Array.from(word).forEach((ch, i) => { if (LETTER_RE.test(ch)) out.push(i); });
  return out;
}

function parseCustomWords(input) {
  let parts;
  if (Array.isArray(input)) parts = input.slice(0, CUSTOM_WORDS_MAX * 2);
  else if (typeof input === 'string') parts = input.slice(0, CUSTOM_INPUT_MAX).split(/[,\n;]/);
  else return [];
  const seen = new Set();
  const out = [];
  for (const raw of parts) {
    const w = cleanText(raw, CUSTOM_WORD_LEN + 1).toLowerCase();
    if (w.length < 2 || Array.from(w).length > CUSTOM_WORD_LEN || !CUSTOM_WORD_RE.test(w)) continue;
    if (containsProfanity(w)) continue;
    const key = norm(w);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(w);
    if (out.length >= CUSTOM_WORDS_MAX) break;
  }
  return out;
}

module.exports = {
  cleanText,
  norm,
  isCorrectGuess,
  leaksWord,
  levenshtein,
  makeHint,
  letterIndexes,
  parseCustomWords
};
