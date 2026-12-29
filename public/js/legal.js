(() => {
  const btn = document.getElementById('themeBtnLegal');

  function applyTheme(dark) {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    if (btn) {
      btn.setAttribute('aria-checked', dark ? 'true' : 'false');
      const label = btn.querySelector('.ts-label');
      if (label) label.textContent = dark ? 'Dark' : 'Light';
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#0f1224' : '#6355e8';
  }

  let saved = null;
  try { saved = localStorage.getItem('dd-theme'); } catch (e) {}
  const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  applyTheme(saved ? saved === 'dark' : !!(media && media.matches));

  if (btn) {
    btn.addEventListener('click', () => {
      const dark = document.documentElement.dataset.theme !== 'dark';
      applyTheme(dark);
      try { localStorage.setItem('dd-theme', dark ? 'dark' : 'light'); } catch (e) {}
    });
  }
})();
