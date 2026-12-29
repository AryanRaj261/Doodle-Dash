import { $, store, avatarColor, fillAvatarEl } from '../state.js';
import { toast } from '../ui/toast.js';

export function createOverlay(socket, settingsUI, downloadCanvas) {
  const canvasWrap = $('canvasWrap');
  const overlay = $('overlay');
  const overlayTitle = $('overlayTitle');
  const overlayText = $('overlayText');
  const overlayScores = $('overlayScores');
  const overlayRating = $('overlayRating');
  const choicesEl = $('choices');
  const podium = $('podium');
  const awardsWrap = $('awardsWrap');
  const awardsGrid = $('awardsGrid');
  const standingsWrap = $('standingsWrap');
  const finalStandings = $('finalStandings');
  const galleryWrap = $('galleryWrap');
  const gallery = $('gallery');
  const saveOverlayBtn = $('saveOverlayBtn');
  const shareResultsBtn = $('shareResultsBtn');
  const toggleSettingsBtn = $('toggleSettingsBtn');
  const startBtn = $('startBtn');

  let renderedChoicesKey = '';
  let renderedOverKey = '';
  let showOverSettings = false;

  startBtn.addEventListener('pointerdown', () => settingsUI.flushWords());
  startBtn.addEventListener('click', () => socket.emit('startGame'));

  if (toggleSettingsBtn) {
    toggleSettingsBtn.addEventListener('click', () => {
      showOverSettings = !showOverSettings;
      render();
    });
  }

  if (shareResultsBtn) {
    shareResultsBtn.addEventListener('click', () => {
      const state = store.state;
      if (!state || state.phase !== 'over') return;
      const summary = state.summary;
      const list = (summary && summary.players && summary.players.length)
        ? summary.players
        : state.players.slice().sort((a, b) => b.score - a.score);
      const medals = ['🥇', '🥈', '🥉'];
      const lines = ['🎨 Doodle Dash Match Results!'];
      list.forEach((p, i) => {
        lines.push(`${medals[i] || '#' + (i + 1)} ${p.name} — ${p.score} pts`);
      });
      if (summary && summary.awards && summary.awards.length) {
        lines.push('');
        summary.awards.forEach(a => lines.push(`${a.icon} ${a.title}: ${a.winner} (${a.detail})`));
      }
      const text = lines.join('\n');
      const done = () => toast('Match results copied! 📋');
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
      } else {
        fallbackCopy(text, done);
      }
    });
  }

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
    else window.prompt('Copy match results:', text);
  }

  function animateNumber(el, target, suffix) {
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !target) {
      el.textContent = target + suffix;
      return;
    }
    const start = performance.now();
    const dur = 750;
    function tick(now) {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(target * eased) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function showScoreList(list, fmt, highlightPos) {
    overlayScores.textContent = '';
    list.forEach(p => {
      const li = document.createElement('li');
      const n = document.createElement('span');
      n.textContent = p.name;
      const v = document.createElement('span');
      v.textContent = fmt(p);
      if (highlightPos) v.className = p.gained > 0 ? 'pos' : 'zero';
      li.append(n, v);
      overlayScores.appendChild(li);
    });
    overlayScores.classList.toggle('hidden', !list.length);
  }

  function buildPodium(top, animate) {
    podium.textContent = '';
    const medals = ['🥇', '🥈', '🥉'];
    [1, 0, 2].forEach(rank => {
      const p = top[rank];
      if (!p) return;
      const col = document.createElement('div');
      col.className = 'pod p' + (rank + 1);
      if (rank === 0) {
        const crown = document.createElement('span');
        crown.className = 'pod-crown';
        crown.textContent = '👑';
        col.appendChild(crown);
      }
      const av = document.createElement('span');
      av.className = 'avatar';
      av.style.background = avatarColor(p.name);
      fillAvatarEl(av, p.avatar, p.name);
      const nm = document.createElement('div');
      nm.className = 'pod-name';
      nm.textContent = p.name;
      const sc = document.createElement('div');
      sc.className = 'pod-score';
      if (animate) animateNumber(sc, p.score, ' pts');
      else sc.textContent = p.score + ' pts';
      const block = document.createElement('div');
      block.className = 'pod-block';
      block.textContent = medals[rank];
      col.append(av, nm, sc, block);
      podium.appendChild(col);
    });
    podium.classList.toggle('hidden', !top.length);
  }

  function buildAwards(awards) {
    if (!awardsGrid || !awardsWrap) return;
    awardsGrid.textContent = '';
    if (!Array.isArray(awards) || !awards.length) {
      awardsWrap.classList.add('hidden');
      return;
    }
    awards.forEach((a, idx) => {
      const card = document.createElement('div');
      card.className = 'award-card a' + (idx % 4);
      const av = document.createElement('span');
      av.className = 'avatar award-av';
      av.style.background = avatarColor(a.winner);
      fillAvatarEl(av, a.avatar, a.winner);

      const body = document.createElement('div');
      body.className = 'award-body';
      const title = document.createElement('div');
      title.className = 'award-title';
      title.textContent = a.icon + ' ' + a.title;
      const who = document.createElement('div');
      who.className = 'award-winner';
      who.textContent = a.winner;
      const det = document.createElement('div');
      det.className = 'award-detail';
      det.textContent = a.detail;
      body.append(title, who, det);

      card.append(av, body);
      awardsGrid.appendChild(card);
    });
    awardsWrap.classList.remove('hidden');
  }

  function buildStandings(list, myId) {
    if (!finalStandings || !standingsWrap) return;
    finalStandings.textContent = '';
    if (!list.length) {
      standingsWrap.classList.add('hidden');
      return;
    }
    const maxScore = Math.max(1, list[0].score || 1);
    const medals = ['🥇', '🥈', '🥉'];
    list.forEach((p, idx) => {
      const li = document.createElement('li');
      li.className = 'st-row' + (p.id === myId ? ' me' : '');

      const rank = document.createElement('span');
      rank.className = 'st-rank';
      rank.textContent = medals[idx] || '#' + (idx + 1);

      const av = document.createElement('span');
      av.className = 'avatar st-av';
      av.style.background = avatarColor(p.name);
      fillAvatarEl(av, p.avatar, p.name);

      const mid = document.createElement('div');
      mid.className = 'st-mid';
      const topLine = document.createElement('div');
      topLine.className = 'st-top';
      const nm = document.createElement('span');
      nm.className = 'st-name';
      nm.textContent = p.name + (p.id === myId ? ' (you)' : '');
      const stats = document.createElement('span');
      stats.className = 'st-stats';
      const bits = [];
      if (p.guesses) bits.push('🧠 ' + p.guesses);
      if (p.likes) bits.push('👍 ' + p.likes);
      if (p.fastestSec) bits.push('⚡ ' + p.fastestSec + 's');
      stats.textContent = bits.join(' · ');
      topLine.append(nm, stats);

      const track = document.createElement('div');
      track.className = 'st-bar-track';
      const fill = document.createElement('div');
      fill.className = 'st-bar-fill r' + Math.min(idx, 3);
      fill.style.width = Math.max(4, Math.round((p.score / maxScore) * 100)) + '%';
      track.appendChild(fill);
      mid.append(topLine, track);

      const pts = document.createElement('span');
      pts.className = 'st-pts';
      pts.textContent = p.score + ' pts';

      li.append(rank, av, mid, pts);
      finalStandings.appendChild(li);
    });
    standingsWrap.classList.remove('hidden');
  }

  function renderGallery() {
    gallery.textContent = '';
    if (!store.matchGallery.length) {
      galleryWrap.classList.add('hidden');
      return;
    }
    store.matchGallery.forEach(item => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gal-card';
      const img = document.createElement('img');
      img.src = item.url;
      img.alt = item.word;
      const cap = document.createElement('div');
      cap.className = 'gal-cap';
      cap.textContent = item.word;
      const by = document.createElement('span');
      by.className = 'gal-by';
      by.textContent = 'by ' + item.drawer;
      cap.appendChild(by);
      b.append(img, cap);
      b.addEventListener('click', () => downloadCanvas(item.url, item.word));
      gallery.appendChild(b);
    });
    galleryWrap.classList.remove('hidden');
  }

  function render() {
    const state = store.state;
    if (!state) return;
    const me = state.players.find(p => p.id === state.you);
    const isHost = !!(me && me.isHost);
    const enough = state.players.length >= state.minPlayers;
    const host = state.players.find(p => p.isHost);

    overlayScores.classList.add('hidden');
    if (overlayRating) overlayRating.classList.add('hidden');
    podium.classList.add('hidden');
    if (awardsWrap) awardsWrap.classList.add('hidden');
    if (standingsWrap) standingsWrap.classList.add('hidden');
    galleryWrap.classList.add('hidden');
    saveOverlayBtn.classList.add('hidden');
    if (shareResultsBtn) shareResultsBtn.classList.add('hidden');
    if (toggleSettingsBtn) toggleSettingsBtn.classList.add('hidden');
    startBtn.classList.add('hidden');
    choicesEl.classList.add('hidden');
    settingsUI.hide();

    if (state.phase === 'drawing') {
      overlay.classList.add('hidden');
      if (canvasWrap) canvasWrap.classList.remove('has-overlay');
      renderedOverKey = '';
      showOverSettings = false;
      return;
    }
    overlay.classList.remove('hidden');
    if (canvasWrap) canvasWrap.classList.add('has-overlay');

    if (state.phase !== 'choosing') renderedChoicesKey = '';
    if (state.phase !== 'over') {
      renderedOverKey = '';
      showOverSettings = false;
    }

    if (state.phase === 'lobby') settingsUI.render(isHost);

    if (state.phase === 'choosing') {
      const drawer = state.players.find(p => p.id === state.drawerId);
      if (state.drawerId === state.you && Array.isArray(state.choices)) {
        overlayTitle.textContent = 'Choose a word';
        overlayText.textContent = 'Pick one to draw. If you wait too long, one is picked for you.';
        const key = state.round + ':' + state.drawerId + ':' + state.choices.join('\0');
        if (key !== renderedChoicesKey) {
          renderedChoicesKey = key;
          choicesEl.textContent = '';
          state.choices.forEach((w, i) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn';
            b.textContent = w;
            b.addEventListener('click', () => {
              [...choicesEl.children].forEach(x => { x.disabled = true; });
              socket.emit('chooseWord', i);
            });
            choicesEl.appendChild(b);
          });
        }
        choicesEl.classList.remove('hidden');
      } else {
        overlayTitle.textContent = (drawer ? drawer.name : 'The drawer') + ' is choosing a word…';
        overlayText.textContent = 'Get ready to guess! 🤔';
      }
    } else if (state.phase === 'lobby') {
      overlayTitle.textContent = enough ? 'Ready to play!' : 'Waiting for players…';
      overlayText.textContent = enough
        ? (isHost ? 'Start whenever everyone is here.' : 'Waiting for ' + (host ? host.name : 'the host') + ' to start the game.')
        : 'Share the invite link — you need at least ' + state.minPlayers + ' players (up to ' + state.maxPlayers + ').';
      if (isHost) {
        startBtn.classList.remove('hidden');
        startBtn.disabled = !enough;
        startBtn.textContent = 'Start game';
      }
    } else if (state.phase === 'break') {
      overlayTitle.textContent = 'The word was “' + (state.word || '?') + '”';
      const anyScored = state.players.some(p => p.gained > 0);
      overlayText.textContent = anyScored ? 'Next turn starting soon…' : 'Nobody got it this time! Next turn starting soon…';
      if (overlayRating && state.rating && (state.rating.up > 0 || state.rating.down > 0)) {
        overlayRating.textContent = '👍 ' + state.rating.up + '   👎 ' + state.rating.down;
        overlayRating.classList.remove('hidden');
      }
      const byGain = state.players.slice().sort((a, b) => (b.gained - a.gained) || (b.score - a.score));
      showScoreList(byGain, p => '+' + (p.gained || 0), true);
      saveOverlayBtn.classList.remove('hidden');
    } else if (state.phase === 'over') {
      const summary = state.summary;
      const list = (summary && summary.players && summary.players.length)
        ? summary.players
        : state.players.slice().sort((a, b) => b.score - a.score);
      const top = list[0] ? list[0].score : 0;
      const winners = list.filter(p => p.score === top).map(p => p.name);
      overlayTitle.textContent = winners.length > 1
        ? '🏆 ' + winners.join(' & ') + ' tie for 1st!'
        : '🏆 ' + (winners[0] || '') + ' wins!';

      const turnText = summary && summary.totalTurns
        ? summary.totalTurns + ' turns · ' + summary.totalGuesses + ' total guesses'
        : (isHost ? 'Ready for a rematch?' : 'Waiting for the host to start a new game.');
      overlayText.textContent = turnText;

      const overKey = state.code + ':' + list.map(p => p.id + '=' + p.score).join(',');
      if (overKey !== renderedOverKey) {
        renderedOverKey = overKey;
        buildPodium(list.slice(0, 3), true);
        if (summary) buildAwards(summary.awards);
        buildStandings(list, state.you);
        renderGallery();
      } else {
        podium.classList.toggle('hidden', !list.length);
        if (awardsWrap && summary && summary.awards && summary.awards.length) awardsWrap.classList.remove('hidden');
        if (standingsWrap && list.length) standingsWrap.classList.remove('hidden');
        if (store.matchGallery.length) galleryWrap.classList.remove('hidden');
      }

      if (shareResultsBtn) shareResultsBtn.classList.remove('hidden');
      if (isHost) {
        if (toggleSettingsBtn) {
          toggleSettingsBtn.classList.remove('hidden');
          toggleSettingsBtn.textContent = showOverSettings ? '✕ Hide settings' : '⚙️ Settings';
        }
        if (showOverSettings) settingsUI.render(true);
        startBtn.classList.remove('hidden');
        startBtn.disabled = !enough;
        startBtn.textContent = '▶ Play again';
      }
    }
  }

  return { render };
}
