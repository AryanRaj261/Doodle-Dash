import { $, store, avatarColor, fillAvatarEl } from '../state.js';
import { toast } from '../ui/toast.js';

export function createPlayers(socket) {
  const playerList = $('playerList');
  const playerCount = $('playerCount');

  function render() {
    const state = store.state;
    if (!state) return;
    const sorted = state.players.slice().sort((a, b) => b.score - a.score);
    const me = state.players.find(p => p.id === state.you);
    const amHost = !!(me && me.isHost);
    playerCount.textContent = state.players.length + '/' + state.maxPlayers;
    playerList.textContent = '';

    sorted.forEach((p, i) => {
      const li = document.createElement('li');
      li.dataset.pid = p.id;
      li.className = 'player' + (p.id === state.you ? ' me' : '') +
        (p.isDrawer && state.phase === 'drawing' ? ' drawing' : '') +
        (p.guessed ? ' guessed' : '') + (p.offline ? ' offline' : '');

      const rank = document.createElement('span');
      rank.className = 'rank';
      rank.textContent = '#' + (i + 1);

      const av = document.createElement('span');
      av.className = 'avatar';
      av.style.background = avatarColor(p.name);
      fillAvatarEl(av, p.avatar, p.name);

      const info = document.createElement('div');
      info.className = 'pinfo';
      const nm = document.createElement('div');
      nm.className = 'pname';
      nm.textContent = p.name + (p.id === state.you ? ' (you)' : '');
      const sc = document.createElement('div');
      sc.className = 'pscore';
      sc.textContent = p.score + ' pts ';
      if (p.gained && (state.phase === 'drawing' || state.phase === 'break')) {
        const g = document.createElement('span');
        g.className = 'gain';
        g.textContent = '+' + p.gained;
        sc.appendChild(g);
      }
      info.append(nm, sc);

      if (p.offline) {
        const off = document.createElement('div');
        off.className = 'offline-tag';
        off.textContent = '⏳ reconnecting…';
        info.appendChild(off);
      }

      const badges = document.createElement('span');
      badges.className = 'badges';
      let bt = '';
      if (p.isHost) bt += '👑';
      if (p.isDrawer && state.phase === 'drawing') bt += '✏️';
      if (p.guessed) bt += '✅';
      badges.textContent = bt;

      li.append(rank, av, info, badges);

      const onlineCount = state.players.filter(x => !x.offline).length;
      if (p.id !== state.you) {
        if (amHost) {
          const kb = document.createElement('button');
          kb.type = 'button';
          kb.className = 'kick-btn';
          kb.textContent = '✕';
          kb.title = 'Kick ' + p.name;
          kb.setAttribute('aria-label', 'Kick ' + p.name);
          kb.addEventListener('click', () => {
            if (!window.confirm('Remove ' + p.name + ' from the room?')) return;
            socket.emit('kickPlayer', p.id, res => {
              if (res && res.error) toast(res.error);
              else if (res && res.ok) toast('Removed ' + p.name);
            });
          });
          li.appendChild(kb);
        } else if (onlineCount >= 3) {
          const vb = document.createElement('button');
          vb.type = 'button';
          vb.className = 'kick-btn';
          vb.textContent = '⚑';
          vb.title = 'Vote to kick ' + p.name;
          vb.setAttribute('aria-label', 'Vote to kick ' + p.name);
          vb.addEventListener('click', () => {
            if (!window.confirm('Vote to kick ' + p.name + '?')) return;
            socket.emit('voteKick', p.id, res => {
              if (res && res.error) toast(res.error);
              else if (res && res.ok && !res.kicked) toast('Vote recorded (' + res.votes + '/' + res.needed + ')');
            });
          });
          li.appendChild(vb);
        }
      }

      const prev = store.prevScores.get(p.id);
      if (prev !== undefined && p.score > prev) {
        li.classList.add('bump');
        const pop = document.createElement('span');
        pop.className = 'pop-gain';
        pop.textContent = '+' + (p.score - prev);
        li.appendChild(pop);
      }

      if ((store.typingUntil.get(p.id) || 0) > Date.now() && p.id !== state.you && !p.offline) {
        const ty = document.createElement('div');
        ty.className = 'typing';
        ty.textContent = state.phase === 'drawing' && !p.guessed && !p.isDrawer ? 'guessing…' : 'typing…';
        info.appendChild(ty);
      }

      playerList.appendChild(li);
    });

    store.prevScores.clear();
    state.players.forEach(p => store.prevScores.set(p.id, p.score));
  }

  // Update typing indicators in-place so score animations and kick buttons never flicker.
  function updateTyping() {
    const state = store.state;
    if (!state) return;
    const now = Date.now();
    for (const li of playerList.children) {
      const pid = li.dataset.pid;
      const p = state.players.find(x => x.id === pid);
      const info = li.querySelector('.pinfo');
      if (!p || !info) continue;
      let ty = info.querySelector('.typing');
      const show = (store.typingUntil.get(pid) || 0) > now && pid !== state.you && !p.offline;
      if (show) {
        if (!ty) {
          ty = document.createElement('div');
          ty.className = 'typing';
          info.appendChild(ty);
        }
        ty.textContent = state.phase === 'drawing' && !p.guessed && !p.isDrawer ? 'guessing…' : 'typing…';
      } else if (ty) {
        ty.remove();
      }
    }
  }

  return { render, updateTyping };
}
