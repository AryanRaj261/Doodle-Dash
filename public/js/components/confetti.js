import { $ } from '../state.js';

export function createConfetti() {
  const cv = $('confetti');
  const cx = cv.getContext('2d');
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const colors = ['#ff5d8f', '#ffd23f', '#3a86ff', '#2ecc71', '#ff9f1c', '#6c5ce7', '#14b8a6'];
  let parts = [];
  let raf = null;

  function step() {
    cx.clearRect(0, 0, cv.width, cv.height);
    parts = parts.filter(p => p.life < p.max && p.y < cv.height + 40);
    for (const p of parts) {
      p.life++;
      p.vy += p.g;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      cx.save();
      cx.globalAlpha = Math.min(1, (p.max - p.life) / 30);
      cx.translate(p.x, p.y);
      cx.rotate(p.r);
      cx.fillStyle = p.c;
      cx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      cx.restore();
    }
    if (parts.length) {
      raf = requestAnimationFrame(step);
    } else {
      raf = null;
      // Release full-screen GPU backing buffer when idle
      cv.width = 0;
      cv.height = 0;
    }
  }

  return {
    burst(n, ox, oy) {
      if (reduce) return;
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const targetW = Math.round(innerWidth * dpr);
      const targetH = Math.round(innerHeight * dpr);
      if (cv.width !== targetW || cv.height !== targetH) {
        cv.width = targetW;
        cv.height = targetH;
      }
      const x = (ox == null ? 0.5 : ox) * cv.width;
      const y = (oy == null ? 0.4 : oy) * cv.height;
      for (let i = 0; i < (n || 120); i++) {
        parts.push({
          x, y,
          vx: (Math.random() - 0.5) * 16 * dpr,
          vy: (-Math.random() * 13 - 3) * dpr,
          g: 0.32 * dpr,
          s: (6 + Math.random() * 7) * dpr,
          r: Math.random() * 6.28,
          vr: (Math.random() - 0.5) * 0.35,
          c: colors[i % colors.length],
          life: 0,
          max: 100 + Math.random() * 70
        });
      }
      if (!raf) raf = requestAnimationFrame(step);
    }
  };
}
