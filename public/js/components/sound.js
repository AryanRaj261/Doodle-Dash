import { $ } from '../state.js';

export function createSound() {
  let ac = null;
  let muted = false;
  try { muted = localStorage.getItem('dd-muted') === '1'; } catch (e) {}

  function ensure() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }

  function tone(freq, start, dur, type, vol, slideTo) {
    const a = ensure();
    if (!a) return;
    const t = a.currentTime + start;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  const sfx = {
    join: () => { tone(523, 0, .12, 'triangle'); tone(784, .1, .16, 'triangle'); },
    leave: () => { tone(392, 0, .14, 'triangle'); tone(262, .1, .18, 'triangle'); },
    correct: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .08, .22, 'triangle', .18)),
    otherCorrect: () => { tone(880, 0, .1, 'sine', .12); tone(1175, .08, .16, 'sine', .12); },
    close: () => { tone(660, 0, .08, 'square', .04); tone(700, .09, .08, 'square', .04); },
    yourTurn: () => [392, 523, 659, 784].forEach((f, i) => tone(f, i * .1, .24, 'triangle', .15)),
    start: () => { tone(659, 0, .15, 'triangle'); tone(988, .12, .25, 'triangle'); },
    tick: () => tone(1400, 0, .05, 'square', .035),
    timeUp: () => tone(320, 0, .55, 'sawtooth', .07, 110),
    reveal: () => { tone(784, 0, .15, 'sine'); tone(587, .13, .28, 'sine'); },
    fanfare: () => [[523, 0], [523, .12], [523, .24], [698, .36], [880, .6], [1047, .84]]
      .forEach(([f, t], i) => tone(f, t, i === 5 ? .6 : .14, 'triangle', .16)),
    pop: () => tone(700, 0, .07, 'sine', .07, 1300),
    msg: () => tone(1050, 0, .04, 'sine', .025),
    hint: () => tone(1200, 0, .14, 'sine', .08, 1700),
    warn: () => tone(220, 0, .18, 'square', .05)
  };

  const api = {
    play(name) { if (!muted && sfx[name]) { try { sfx[name](); } catch (e) {} } },
    unlock() { if (!muted) ensure(); },
    isMuted: () => muted,
    toggle() {
      muted = !muted;
      try { localStorage.setItem('dd-muted', muted ? '1' : '0'); } catch (e) {}
      if (!muted) ensure();
      return muted;
    }
  };

  ['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => api.unlock(), { once: true }));
  const muteBtn = $('muteBtn');
  const updateMuteBtn = () => { muteBtn.textContent = api.isMuted() ? '🔇' : '🔊'; };
  muteBtn.addEventListener('click', () => { api.toggle(); updateMuteBtn(); api.play('pop'); });
  updateMuteBtn();

  return api;
}
