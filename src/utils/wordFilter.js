'use strict';

// Built-in profanity / slur list for names and chat.
// Extra words can be added at runtime via BLOCKED_WORDS="word1,word2".
const DEFAULT_BLOCKED = [
  'fuck', 'fucker', 'fucking', 'shit', 'shitty', 'bullshit', 'bitch', 'asshole',
  'bastard', 'dick', 'cock', 'pussy', 'cunt', 'whore', 'slut', 'dumbass',
  'jackass', 'motherfucker', 'nigger', 'nigga', 'faggot', 'fag', 'retard',
  'retarded', 'kike', 'spic', 'chink', 'wetback', 'tranny', 'porn', 'rape',
  'rapist', 'nazi', 'hitler', 'kill yourself', 'kys'
];

const EXTRA_BLOCKED = (process.env.BLOCKED_WORDS || '')
  .split(',')
  .map(s => s.trim().toLowerCase())
  .filter(w => w.length >= 2);

const BLOCKED_WORDS = Array.from(new Set([...DEFAULT_BLOCKED, ...EXTRA_BLOCKED]));

const LEET_MAP = {
  '@': 'a', '4': 'a',
  '3': 'e',
  '1': 'i', '!': 'i', '|': 'i',
  '0': 'o',
  '$': 's', '5': 's',
  '7': 't', '+': 't'
};

// Normalise a single token: fold accents, map common leetspeak, strip non-letters.
function normaliseToken(token) {
  const trimmed = String(token).replace(/^[.,;:?'"()[\]{}!]+|[.,;:?'"()[\]{}!]+$/g, '');
  const folded = trimmed
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '');
  let mapped = '';
  for (const ch of folded) {
    mapped += LEET_MAP[ch] || ch;
  }
  return mapped.replace(/[^a-z]/g, '');
}

// Collapse 3+ repeated letters ("fuuuuck" -> "fuck", "shiiit" -> "shit").
// Also provide a 2-to-1 collapsed form ("fuuck" -> "fuk", matched against collapsed blocked words).
function squeeze(word, maxRun) {
  const re = new RegExp(`([a-z])\\1{${maxRun},}`, 'g');
  return word.replace(re, (_, ch) => ch.repeat(maxRun));
}

const SINGLE_BLOCKED = new Set();
const SINGLE_BLOCKED_SQUEEZED = new Set();
const PHRASE_BLOCKED = [];

for (const w of BLOCKED_WORDS) {
  if (w.includes(' ')) {
    PHRASE_BLOCKED.push(w.split(/\s+/).map(normaliseToken).filter(Boolean));
  } else {
    const n = normaliseToken(w);
    if (!n) continue;
    SINGLE_BLOCKED.add(n);
    // Only add 1-run squeezed form for 4+ letter words to avoid short false positives.
    if (n.length >= 4) SINGLE_BLOCKED_SQUEEZED.add(squeeze(n, 1));
  }
}

function isBlockedToken(rawToken) {
  const n = normaliseToken(rawToken);
  if (!n) return false;
  if (SINGLE_BLOCKED.has(n)) return true;
  if (SINGLE_BLOCKED.has(squeeze(n, 2))) return true;
  if (n.length >= 4 && SINGLE_BLOCKED_SQUEEZED.has(squeeze(n, 1))) return true;
  return false;
}

function containsProfanity(text) {
  if (typeof text !== 'string' || !text.trim()) return false;
  const tokens = text.split(/[\s_.\-/]+/).filter(Boolean);
  for (const tok of tokens) {
    if (isBlockedToken(tok)) return true;
  }
  const normTokens = tokens.map(normaliseToken).filter(Boolean);
  for (const phrase of PHRASE_BLOCKED) {
    for (let i = 0; i <= normTokens.length - phrase.length; i++) {
      let match = true;
      for (let j = 0; j < phrase.length; j++) {
        if (normTokens[i + j] !== phrase[j]) { match = false; break; }
      }
      if (match) return true;
    }
  }
  return false;
}

function censorText(text) {
  if (typeof text !== 'string' || !text) return '';
  // Mask individual blocked tokens while preserving surrounding spacing and punctuation.
  let out = text.replace(/[^\s]+/g, chunk => {
    const stripped = chunk.replace(/^[.,;:?'"()[\]{}!]+|[.,;:?'"()[\]{}!]+$/g, '');
    if (stripped && isBlockedToken(stripped)) {
      return chunk.replace(stripped, '*'.repeat(Math.max(3, stripped.length)));
    }
    return chunk.replace(/[a-zA-Z0-9@$!|+]+/g, sub => {
      const inner = sub.replace(/^!+|!+$/g, '');
      if (inner && isBlockedToken(inner)) {
        return sub.replace(inner, '*'.repeat(Math.max(3, inner.length)));
      }
      return sub;
    });
  });

  // Mask blocked multi-word phrases (e.g. "kill yourself")
  for (const phrase of PHRASE_BLOCKED) {
    const pattern = new RegExp(`\\b${phrase.join('\\s+')}\\b`, 'gi');
    out = out.replace(pattern, m => m.replace(/[^\s]/g, '*'));
  }
  return out;
}

module.exports = { containsProfanity, censorText, BLOCKED_WORDS };
