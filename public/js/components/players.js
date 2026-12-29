import { $, store, avatarColor, fillAvatarEl } from '../state.js';
import { toast } from '../ui/toast.js';

export function createPlayers(socket) {
  const playerList = $('playerList');
  const playerCount = $('playerCount');
  const rows = new Map();

  function createRow(p) {
    const li = document.createElement('li');
    li.dataset.pid = p.id;

    const rank = document.createElement('span');
    rank.className = 'rank';

    const av = document.createElement('span');
    av.className = 'avatar';
    av.style.background = avatarColor(p.name);
    fillAvatarEl(av, p.avatar, p.name);

    const info = document.createElement('div');
    info.className = 'pinfo';
    const nm = document.createElement('div');
    nm.className = 'pname';
    const sc = document.createElement('div');
    sc.className = 'pscore';
    const scPts = document.createElement('span');
    const scGain = document.createElement('span');
    scGain.className = 'gain';
    sc.append(scPts, scGain);

    const off = document.createElement('div');
    off.className = 'offline-tag hidden';
    off.textContent = '⏳ reconnecting…';

    const ty = document.createElement('div');
    ty.className = 'typing hidden';

    info.append(nm, sc, off, ty);

    const badges = document.createElement('span');
    badges.className = 'badges';

    const actBtn = document.createElement('button');
    actBtn.type = 'button';
    actBtn.className = 'kick-btn hidden';

    li.append(rank, av, info, badges, actBtn);

    const ref = {
      li, rank, av, nm, scPts, scGain, off, ty, badges, actBtn,
      avatar: p.avatar,
      name: p.name,
      actionMode: ''
    };

    actBtn.addEventListener('click', () => {
      if (ref.actionMode === 'kick') {
        if (!window.confirm('Remove ' + ref.name + ' from the room?')) return;
        socket.emit('kickPlayer', p.id, res => {
          if (res && res.error) toast(res.error);
          else if (res && res.ok) toast('Removed ' + ref.name);
        });
      } else if (ref.actionMode === 'vote') {
        if (!window.confirm('Vote to kick ' + ref.name + '?')) return;
        socket.emit('voteKick', p.id, res => {
          if (res && res.error) toast(res.error);
          else if (res && res.ok && !res.kicked) toast('Vote recorded (' + res.votes + '/' + res.needed + ')');
        });
      }
    });

    rows.set(p.id, ref);
    return ref;
  }

  function render() {
    const state = store.state;
    if (!state) return;
    const sorted = state.players.slice().sort((a, b) => b.score - a.score);
    const me = state.players.find(p => p.id === state.you);
    const amHost = !!(me && me.isHost);
    const onlineCount = state.players.filter(x => !x.offline).length;
    const now = Date.now();
    const activeIds = new Set();

    playerCount.textContent = state.players.length + '/' + state.maxPlayers;

    sorted.forEach((p, i) => {
      activeIds.add(p.id);
      const ref = rows.get(p.id) || createRow(p);
      ref.name = p.name;

      if (ref.avatar !== p.avatar) {
        ref.avatar = p.avatar;
        ref.av.style.background = avatarColor(p.name);
        fillAvatarEl(ref.av, p.avatar, p.name);
      }

      const prev = store.prevScores.get(p.id);
      const bumped = prev !== undefined && p.score > prev;

      ref.li.className = 'player' +
        (p.id === state.you ? ' me' : '') +
        (p.isDrawer && state.phase === 'drawing' ? ' drawing' : '') +
        (p.guessed ? ' guessed' : '') +
        (p.offline ? ' offline' : '') +
        (bumped ? ' bump' : '');

      ref.rank.textContent = '#' + (i + 1);
      ref.nm.textContent = p.name + (p.id === state.you ? ' (you)' : '');
      ref.scPts.textContent = p.score + ' pts ';
      if (p.gained && (state.phase === 'drawing' || state.phase === 'break')) {
        ref.scGain.textContent = '+' + p.gained;
      } else {
        ref.scGain.textContent = '';
      }

      ref.off.classList.toggle('hidden', !p.offline);

      let bt = '';
      if (p.isHost) bt += '👑';
      if (p.isDrawer && state.phase === 'drawing') bt += '✏️';
      if (p.guessed) bt += '✅';
      ref.badges.textContent = bt;

      let mode = '';
      if (p.id !== state.you) {
        if (amHost) mode = 'kick';
        else if (onlineCount >= 3) mode = 'vote';
      }
      if (mode !== ref.actionMode) {
        ref.actionMode = mode;
        if (mode === 'kick') {
          ref.actBtn.textContent = '✕';
          ref.actBtn.title = 'Kick ' + p.name;
          ref.actBtn.setAttribute('aria-label', 'Kick ' + p.name);
          ref.actBtn.classList.remove('hidden');
        } else if (mode === 'vote') {
          ref.actBtn.textContent = '⚑';
          ref.actBtn.title = 'Vote to kick ' + p.name;
          ref.actBtn.setAttribute('aria-label', 'Vote to kick ' + p.name);
          ref.actBtn.classList.remove('hidden');
        } else {
          ref.actBtn.classList.add('hidden');
        }
      }

      const showTyping = (store.typingUntil.get(p.id) || 0) > now && p.id !== state.you && !p.offline;
      ref.ty.classList.toggle('hidden', !showTyping);
      if (showTyping) {
        ref.ty.textContent = state.phase === 'drawing' && !p.guessed && !p.isDrawer ? 'guessing…' : 'typing…';
      }

      if (bumped) {
        const pop = document.createElement('span');
        pop.className = 'pop-gain';
        pop.textContent = '+' + (p.score - prev);
        ref.li.appendChild(pop);
        setTimeout(() => pop.remove(), 1450);
      }

      // Keep DOM order matched to score ranking without tearing down nodes
      const currentAtIdx = playerList.children[i];
      if (currentAtIdx !== ref.li) {
        playerList.insertBefore(ref.li, currentAtIdx || null);
      }
    });

    for (const [id, ref] of rows.entries()) {
      if (!activeIds.has(id)) {
        ref.li.remove();
        rows.delete(id);
      }
    }

    store.prevScores.clear();
    state.players.forEach(p => store.prevScores.set(p.id, p.score));
  }

  function updateTyping() {
    const state = store.state;
    if (!state) return;
    const now = Date.now();
    for (const p of state.players) {
      const ref = rows.get(p.id);
      if (!ref) continue;
      const show = (store.typingUntil.get(p.id) || 0) > now && p.id !== state.you && !p.offline;
      ref.ty.classList.toggle('hidden', !show);
      if (show) {
        ref.ty.textContent = state.phase === 'drawing' && !p.guessed && !p.isDrawer ? 'guessing…' : 'typing…';
      }
    }
  }

  return { render, updateTyping };
}
