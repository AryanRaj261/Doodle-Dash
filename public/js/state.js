import { AVATAR_IDS, AVATAR_COLORS } from './constants.js';

export const $ = id => document.getElementById(id);

export const store = {
  state: null,
  inRoom: false,
  timerEnd: 0,
  lastTick: -1,
  selectedAvatar: AVATAR_IDS[0],
  session: null,
  prevScores: new Map(),
  typingUntil: new Map(),
  matchGallery: []
};

export function fillAvatarEl(el, avatarId, name) {
  el.textContent = '';
  if (typeof avatarId === 'string' && AVATAR_IDS.includes(avatarId)) {
    const img = document.createElement('img');
    img.className = 'avatar-img';
    img.src = '/avatars/' + avatarId + '.jpg';
    img.alt = name ? name + ' avatar' : avatarId;
    img.decoding = 'async';
    img.draggable = false;
    el.appendChild(img);
    el.classList.add('has-img');
  } else {
    el.classList.remove('has-img');
    el.textContent = Array.from(name || '?')[0] || '?';
  }
}

export function canDraw() {
  return !!(store.state && store.state.phase === 'drawing' && store.state.drawerId === store.state.you);
}

export function avatarColor(name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export function saveSession(code, token) {
  store.session = { code, token };
  try { sessionStorage.setItem('dd-session', JSON.stringify(store.session)); } catch (e) {}
}

export function clearSession() {
  store.session = null;
  try { sessionStorage.removeItem('dd-session'); } catch (e) {}
}

export function loadSession() {
  try {
    const raw = sessionStorage.getItem('dd-session');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.code && parsed.token) return parsed;
  } catch (e) {}
  return null;
}
