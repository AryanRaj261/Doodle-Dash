import { $, store, canDraw, saveSession, clearSession, loadSession } from './state.js';
import { toast } from './ui/toast.js';
import { initTheme } from './components/theme.js?v=2';
import { createSound } from './components/sound.js';
import { createConfetti } from './components/confetti.js?v=2';
import { createHome } from './components/home.js?v=5';
import { createCanvas } from './components/canvas.js?v=5';
import { createPlayers } from './components/players.js?v=3';
import { createChat } from './components/chat.js?v=2';
import { createSettings } from './components/settings.js';
import { createOverlay } from './components/overlay.js?v=4';
import { createReactions } from './components/reactions.js?v=2';

// Initialize Vercel Web Analytics queue without inline script (keeps strict CSP script-src 'self').
window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };

const socket = window.io({
  autoConnect: true,
  transports: ['websocket']
});

// Forward uncaught client errors to server error log (capped per page load).
let clientErrorsSent = 0;
function reportClientError(message, source, line) {
  if (clientErrorsSent >= 5 || !message) return;
  clientErrorsSent++;
  try {
    fetch('/api/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: String(message).slice(0, 300), source: String(source || '').slice(0, 200), line: Number(line) || undefined }),
      keepalive: true
    }).catch(() => {});
  } catch (e) {}
}
window.addEventListener('error', e => reportClientError(e.message, e.filename, e.lineno));
window.addEventListener('unhandledrejection', e => reportClientError(e.reason && e.reason.message ? e.reason.message : String(e.reason), 'promise'));

const homeEl = $('home');
const gameEl = $('game');
const roomCodeEl = $('roomCode');
const roundInfoEl = $('roundInfo');
const wordLabel = $('wordLabel');
const wordText = $('wordText');
const wordLen = $('wordLen');
const timerEl = $('timer');
const timerText = $('timerText');
const rateBar = $('rateBar');
const rateUpBtn = $('rateUpBtn');
const rateDownBtn = $('rateDownBtn');
const rateUpCount = $('rateUpCount');
const rateDownCount = $('rateDownCount');

const Sound = createSound();
initTheme(Sound);
const Confetti = createConfetti();
const canvasUI = createCanvas(socket);
const playersUI = createPlayers(socket);
const chatUI = createChat(socket);
const settingsUI = createSettings(socket);
const overlayUI = createOverlay(socket, settingsUI, canvasUI.downloadCanvas);
const reactionsUI = createReactions(socket, Sound);
const homeUI = createHome(socket, onJoined);

function onJoined(res) {
  if (!res || res.error) {
    homeUI.showHomeError((res && res.error) || 'Something went wrong.');
    return;
  }
  if (res.token) saveSession(res.code, res.token);
  store.inRoom = true;
  homeUI.showHomeError('');
  chatUI.clear();
  store.matchGallery.length = 0;
  homeEl.classList.add('hidden');
  gameEl.classList.remove('hidden');
  history.replaceState(null, '', '?room=' + encodeURIComponent(res.code));
  chatUI.focus();
}

function leaveToHome(msg, clearUrl) {
  store.inRoom = false;
  store.state = null;
  store.lastTick = -1;
  store.matchGallery.length = 0;
  store.prevScores.clear();
  store.typingUntil.clear();
  canvasUI.reset();
  reactionsUI.clear();
  gameEl.classList.add('hidden');
  homeEl.classList.remove('hidden');
  if (clearUrl) {
    homeUI.setCode('');
    history.replaceState(null, '', location.pathname);
  }
  homeUI.showHomeError(msg);
  homeUI.loadPublicRooms();
}

$('leaveBtn').addEventListener('click', () => {
  clearSession();
  socket.emit('leaveRoom');
  leaveToHome('', true);
});

// Invite link copy
function fallbackCopy(text, done) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) {}
  document.body.removeChild(ta);
  if (ok) done();
  else window.prompt('Copy this invite link:', text);
}

$('copyBtn').addEventListener('click', () => {
  if (!store.state) return;
  const link = location.origin + location.pathname + '?room=' + encodeURIComponent(store.state.code);
  const done = () => toast('Invite link copied! 🎉');
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(link).then(done, () => fallbackCopy(link, done));
  } else {
    fallbackCopy(link, done);
  }
});

function sendRating(vote) {
  if (!store.state || store.state.phase !== 'drawing' || canDraw() || store.state.yourVote) return;
  socket.emit('rateDrawing', vote, res => {
    if (res && res.error) toast(res.error);
    else Sound.play('pop');
  });
}
if (rateUpBtn) rateUpBtn.addEventListener('click', () => sendRating('up'));
if (rateDownBtn) rateDownBtn.addEventListener('click', () => sendRating('down'));

function renderRating(state) {
  if (!rateBar) return;
  const show = state.phase === 'drawing' && !canDraw();
  rateBar.classList.toggle('hidden', !show);
  if (!show) return;
  const r = state.rating || { up: 0, down: 0 };
  rateUpCount.textContent = r.up;
  rateDownCount.textContent = r.down;
  const voted = state.yourVote;
  rateUpBtn.disabled = !!voted;
  rateDownBtn.disabled = !!voted;
  rateUpBtn.classList.toggle('voted', voted === 'up');
  rateDownBtn.classList.toggle('voted', voted === 'down');
}

function renderWord(state) {
  wordText.classList.remove('blanks');
  wordText.textContent = '';
  wordLen.textContent = '';
  if (state.phase === 'choosing') {
    const drawer = state.players.find(p => p.id === state.drawerId);
    wordLabel.textContent = '';
    wordText.textContent = state.drawerId === state.you
      ? 'Pick a word to draw!'
      : (drawer ? drawer.name : 'The drawer') + ' is choosing…';
  } else if (state.phase === 'drawing') {
    if (state.word) {
      wordLabel.textContent = state.drawerId === state.you ? 'Draw this:' : 'You got it:';
      wordText.textContent = state.word;
    } else if (state.wordMode === 'hidden' || !state.hint) {
      wordLabel.textContent = 'Hidden word mode:';
      wordText.textContent = '???';
      wordText.classList.add('blanks');
    } else {
      wordLabel.textContent = 'Guess:';
      const chars = Array.from(state.hint);
      chars.forEach((c, i) => {
        if (i > 0) wordText.appendChild(document.createTextNode(' '));
        if (c === ' ') { wordText.appendChild(document.createTextNode('\u00a0')); return; }
        if (c !== '_' && /[\p{L}\p{N}]/u.test(c)) {
          const s = document.createElement('span');
          s.className = 'rev';
          s.textContent = c;
          wordText.appendChild(s);
        } else {
          wordText.appendChild(document.createTextNode(c));
        }
      });
      wordText.classList.add('blanks');
      // Skribbl-style per-word letter counts (e.g. "3, 5" for "ice cream")
      const wordCounts = state.hint.split(' ').map(w => Array.from(w).filter(c => c === '_' || /[\p{L}\p{N}]/u.test(c)).length).filter(Boolean);
      const pill = document.createElement('span');
      pill.className = 'wlen-pill';
      pill.textContent = wordCounts.join(', ');
      wordLen.appendChild(pill);
    }
  } else if (state.phase === 'break' && state.word) {
    wordLabel.textContent = 'The word was';
    wordText.textContent = state.word;
  } else if (state.phase === 'over') {
    wordLabel.textContent = '';
    wordText.textContent = 'Game over!';
  } else {
    wordLabel.textContent = '';
    wordText.textContent = 'Waiting to start…';
  }
}

let lastTimerLabel = '';
let lastTimerPct = '';
let lastTimerUrgent = false;

function updateTimer() {
  if (!store.inRoom) return;
  const state = store.state;
  if (!state || !['choosing', 'drawing', 'break'].includes(state.phase)) {
    if (lastTimerLabel !== '–') {
      lastTimerLabel = '–';
      timerText.textContent = '–';
    }
    if (lastTimerPct !== '100%') {
      lastTimerPct = '100%';
      timerEl.style.setProperty('--p', '100%');
    }
    if (lastTimerUrgent) {
      lastTimerUrgent = false;
      timerEl.classList.remove('urgent');
    }
    return;
  }
  const left = Math.max(0, Math.ceil((store.timerEnd - performance.now()) / 1000));
  const label = String(left);
  if (label !== lastTimerLabel) {
    lastTimerLabel = label;
    timerText.textContent = label;
  }
  if (state.phase === 'drawing' && left <= 10 && left > 0 && left !== store.lastTick) Sound.play('tick');
  store.lastTick = left;
  const total = state.phase === 'drawing'
    ? state.turnSeconds
    : state.phase === 'choosing' ? state.chooseSeconds : state.breakSeconds;
  const pct = Math.min(100, Math.round((left / total) * 100)) + '%';
  if (pct !== lastTimerPct) {
    lastTimerPct = pct;
    timerEl.style.setProperty('--p', pct);
  }
  const urgent = state.phase === 'drawing' && left <= 10;
  if (urgent !== lastTimerUrgent) {
    lastTimerUrgent = urgent;
    timerEl.classList.toggle('urgent', urgent);
  }
}
setInterval(updateTimer, 250);

function render() {
  const state = store.state;
  if (!state) return;
  roomCodeEl.textContent = state.code;
  roundInfoEl.textContent = ['choosing', 'drawing', 'break'].includes(state.phase)
    ? 'Round ' + state.round + '/' + state.rounds : '';
  canvasUI.syncToolbar(state);
  chatUI.updatePlaceholder(state);
  playersUI.render();
  renderWord(state);
  renderRating(state);
  overlayUI.render();
  updateTimer();
}

function transitionFx(prev, s) {
  const changed = !prev || prev.phase !== s.phase || prev.drawerId !== s.drawerId;
  if (changed) {
    if (s.phase === 'choosing' && s.drawerId === s.you) {
      Sound.play('yourTurn');
      toast('Your turn to draw! ✏️');
    } else if (s.phase === 'drawing') {
      Sound.play('start');
    } else if (s.phase === 'break') {
      Sound.play(s.endReason === 'time' ? 'timeUp' : 'reveal');
      if (s.endReason === 'all' && s.drawerId === s.you) Confetti.burst(90, 0.5, 0.5);
    } else if (s.phase === 'over') {
      Sound.play('fanfare');
      const top = Math.max(...s.players.map(p => p.score));
      const me = s.players.find(p => p.id === s.you);
      if (me && me.score === top) {
        Confetti.burst(160, 0.3, 0.5);
        setTimeout(() => Confetti.burst(160, 0.7, 0.5), 350);
      } else {
        Confetti.burst(60);
      }
    }
  }
  if (prev && prev.phase === 'drawing' && s.phase === 'drawing' && prev.hint && s.hint && prev.hint !== s.hint) {
    Sound.play('hint');
    wordText.classList.remove('pop');
    void wordText.offsetWidth;
    wordText.classList.add('pop');
  }
}

// Socket listeners
socket.on('state', s => {
  if (!store.inRoom) return;
  const prev = store.state;
  if (prev && prev.code !== s.code) {
    store.prevScores.clear();
    store.matchGallery.length = 0;
  }
  if (prev && (prev.phase === 'lobby' || prev.phase === 'over') && s.phase === 'choosing') {
    store.matchGallery.length = 0;
  }
  if (prev && prev.phase === 'drawing' && s.phase === 'break' && s.word) {
    const dr = prev.players.find(p => p.id === prev.drawerId);
    const url = canvasUI.snapshot();
    if (url) {
      store.matchGallery.push({ word: s.word, drawer: dr ? dr.name : 'Player', url });
      if (store.matchGallery.length > 24) store.matchGallery.shift();
    }
  }
  store.state = s;
  store.timerEnd = performance.now() + s.timeLeft;
  render();
  transitionFx(prev, s);
});

socket.on('strokes', list => canvasUI.replayStrokes(list));
socket.on('draw', list => canvasUI.drawBatch(list));
socket.on('history', h => { if (h && canDraw()) canvasUI.updateHistoryButtons(!!h.canUndo, !!h.canRedo); });
socket.on('clear', () => canvasUI.clearCanvas());

socket.on('kicked', info => {
  clearSession();
  leaveToHome((info && info.reason) || 'You were removed from the room.', true);
});

socket.on('chat', m => {
  if (!store.inRoom || !m) return;
  chatUI.addMessage(m);
  if (m.type === 'correct' && m.self) { Sound.play('correct'); Confetti.burst(110, 0.5, 0.45); }
  else if (m.type === 'correct') Sound.play('otherCorrect');
  else if (m.type === 'join') Sound.play('join');
  else if (m.type === 'leave') Sound.play('leave');
  else if (m.type === 'close') Sound.play('close');
  else if (m.type === 'warn') Sound.play('warn');
  else if (m.type === 'msg') Sound.play('msg');
});

socket.on('reaction', r => { if (store.inRoom) reactionsUI.showReaction(r); });

socket.on('typing', t => {
  if (!store.inRoom || !store.state || !t) return;
  store.typingUntil.set(t.id, Date.now() + 2500);
  playersUI.updateTyping();
  setTimeout(() => { if (store.state) playersUI.updateTyping(); }, 2600);
});

socket.on('disconnect', () => {
  if (store.inRoom) toast('Connection lost — trying to reconnect…');
});

socket.on('connect', () => {
  const saved = store.session || loadSession();
  const shouldRejoin = saved && (store.inRoom || !homeUI.presetCode || homeUI.presetCode === saved.code);
  if (shouldRejoin) {
    socket.emit('rejoinRoom', { code: saved.code, token: saved.token }, res => {
      if (res && res.ok) {
        if (!store.inRoom) onJoined(res);
        toast('Reconnected to room ' + res.code + '! 🎉');
      } else {
        clearSession();
        if (store.inRoom) {
          homeUI.setCode(saved.code);
          leaveToHome('Session expired. Press Join to enter the room again.');
        } else {
          homeUI.loadPublicRooms();
        }
      }
    });
  } else {
    homeUI.loadPublicRooms();
  }
});
