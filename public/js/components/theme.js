import { $ } from '../state.js';

export function initTheme(Sound) {
  const switches = [$('themeBtn'), $('themeBtnHome')].filter(Boolean);

  function applyTheme(dark) {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    switches.forEach(btn => {
      btn.setAttribute('aria-checked', dark ? 'true' : 'false');
      const label = btn.querySelector('.ts-label');
      if (label) label.textContent = dark ? 'Dark' : 'Light';
    });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#121428' : '#6355e8';
  }

  let saved = null;
  try { saved = localStorage.getItem('dd-theme'); } catch (e) {}
  const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  applyTheme(saved ? saved === 'dark' : !!(media && media.matches));

  // Follow OS theme changes if the user hasn't picked an explicit preference yet.
  if (media && media.addEventListener) {
    media.addEventListener('change', e => {
      let current = null;
      try { current = localStorage.getItem('dd-theme'); } catch (err) {}
      if (!current) applyTheme(e.matches);
    });
  }

  function toggleTheme() {
    const dark = document.documentElement.dataset.theme !== 'dark';
    applyTheme(dark);
    try { localStorage.setItem('dd-theme', dark ? 'dark' : 'light'); } catch (e) {}
    Sound.play('pop');
  }

  switches.forEach(btn => btn.addEventListener('click', toggleTheme));
}
