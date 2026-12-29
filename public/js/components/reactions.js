import { REACTIONS } from '../constants.js';
import { $ } from '../state.js';

export function createReactions(socket, Sound) {
  const reactBar = $('reactBar');
  const floaters = $('floaters');
  let lastReact = 0;

  REACTIONS.forEach(em => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'react-btn';
    b.textContent = em;
    b.setAttribute('aria-label', 'React ' + em);
    b.addEventListener('click', () => {
      const now = Date.now();
      if (now - lastReact < 350) return;
      lastReact = now;
      socket.emit('react', em);
    });
    reactBar.appendChild(b);
  });

  function showReaction(r) {
    if (!r || !REACTIONS.includes(r.emoji)) return;
    const el = document.createElement('div');
    el.className = 'floater';
    el.style.left = (6 + Math.random() * 82) + '%';
    const e = document.createElement('span');
    e.className = 'femoji';
    e.textContent = r.emoji;
    const n = document.createElement('span');
    n.className = 'fname';
    n.textContent = r.name;
    el.append(e, n);
    floaters.appendChild(el);
    setTimeout(() => el.remove(), 2700);
    while (floaters.children.length > 16) floaters.removeChild(floaters.firstChild);
    Sound.play('pop');
  }

  function clear() {
    floaters.textContent = '';
  }

  return { showReaction, clear };
}
