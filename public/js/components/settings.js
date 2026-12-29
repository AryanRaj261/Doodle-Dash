import { CATEGORY_LABELS } from '../constants.js';
import { $, store } from '../state.js';
import { toast } from '../ui/toast.js';

const MODE_LABELS = {
  normal: 'Normal (show blanks)',
  hidden: 'Hidden (no blanks!)'
};

export function createSettings(socket) {
  const settingsForm = $('settingsForm');
  const settingsSummary = $('settingsSummary');
  const setRounds = $('setRounds');
  const setTime = $('setTime');
  const setWordCount = $('setWordCount');
  const setMaxHints = $('setMaxHints');
  const setWordMode = $('setWordMode');
  const setCategory = $('setCategory');
  const setPublic = $('setPublic');
  const setWords = $('setWords');
  const setCustomOnly = $('setCustomOnly');
  const wordsInfo = $('wordsInfo');

  let settingsReady = false;
  let wordsDirty = false;
  let wordsTimer = null;

  function buildOptions(limits, categories, wordModes) {
    if (settingsReady) return;
    settingsReady = true;
    for (let r = limits.roundsMin; r <= limits.roundsMax; r++) {
      setRounds.appendChild(new Option(r + (r === 1 ? ' round' : ' rounds'), r));
    }
    for (let t = limits.drawTimeMin; t <= limits.drawTimeMax; t += 10) {
      setTime.appendChild(new Option(t + ' seconds', t));
    }
    for (let w = limits.wordChoicesMin || 2; w <= (limits.wordChoicesMax || 5); w++) {
      setWordCount.appendChild(new Option(w + ' words', w));
    }
    setMaxHints.appendChild(new Option('Off (0)', 0));
    for (let h = 1; h <= (limits.hintsMax || 5); h++) {
      setMaxHints.appendChild(new Option('Up to ' + h, h));
    }
    (wordModes || ['normal', 'hidden']).forEach(m => {
      setWordMode.appendChild(new Option(MODE_LABELS[m] || m, m));
    });
    (categories || ['all']).forEach(cat => {
      setCategory.appendChild(new Option(CATEGORY_LABELS[cat] || cat, cat));
    });
  }

  function ensureOption(select, value, label) {
    if (![...select.options].some(o => Number(o.value) === value)) {
      select.appendChild(new Option(label, value));
    }
  }

  function sendSettings(extra) {
    socket.emit('updateSettings', extra, res => {
      if (res && res.error) toast(res.error);
    });
  }

  function sendWords() {
    clearTimeout(wordsTimer);
    if (!wordsDirty) return;
    wordsDirty = false;
    socket.emit('updateSettings', { customWords: setWords.value }, res => {
      if (res && res.error) toast(res.error);
      else if (res && res.ok) toast(res.customCount + ' custom word' + (res.customCount === 1 ? '' : 's') + ' saved');
    });
  }

  setRounds.addEventListener('change', () => sendSettings({ rounds: Number(setRounds.value) }));
  setTime.addEventListener('change', () => sendSettings({ drawTime: Number(setTime.value) }));
  setWordCount.addEventListener('change', () => sendSettings({ wordCount: Number(setWordCount.value) }));
  setMaxHints.addEventListener('change', () => sendSettings({ maxHints: Number(setMaxHints.value) }));
  setWordMode.addEventListener('change', () => sendSettings({ wordMode: setWordMode.value }));
  setCategory.addEventListener('change', () => sendSettings({ category: setCategory.value }));
  setPublic.addEventListener('change', () => sendSettings({ isPublic: setPublic.checked }));
  setCustomOnly.addEventListener('change', () => sendSettings({ customOnly: setCustomOnly.checked }));
  setWords.addEventListener('input', () => {
    wordsDirty = true;
    clearTimeout(wordsTimer);
    wordsTimer = setTimeout(sendWords, 1200);
  });
  setWords.addEventListener('blur', sendWords);
  settingsForm.addEventListener('submit', e => e.preventDefault());

  function hide() {
    settingsForm.classList.add('hidden');
    settingsSummary.classList.add('hidden');
  }

  function render(isHost) {
    const s = store.state && store.state.settings;
    if (!s) return;
    const catLabel = CATEGORY_LABELS[s.category] || s.category || 'All words';
    const words = s.customCount ? ' · ' + s.customCount + ' custom word' + (s.customCount === 1 ? '' : 's') + (s.customOnly ? ' only' : '') : '';
    const vis = s.isPublic ? ' · 🌐 Public' : '';
    const modeTag = s.wordMode === 'hidden' ? ' · 🙈 Hidden mode' : '';
    const hintTag = s.wordMode === 'hidden' ? '' : (' · hints ' + (s.maxHints ? s.maxHints : 'off'));
    if (!isHost) {
      settingsSummary.textContent = '⚙️ ' + s.rounds + ' round' + (s.rounds === 1 ? '' : 's') + ' · ' +
        s.drawTime + 's · ' + (s.wordCount || 3) + ' choices · ' + catLabel + hintTag + modeTag + words + vis;
      settingsSummary.classList.remove('hidden');
      return;
    }
    buildOptions(s.limits, s.categories, s.wordModes);
    ensureOption(setRounds, s.rounds, s.rounds + ' rounds');
    ensureOption(setTime, s.drawTime, s.drawTime + ' seconds');
    const active = document.activeElement;
    if (active !== setRounds) setRounds.value = String(s.rounds);
    if (active !== setTime) setTime.value = String(s.drawTime);
    if (active !== setWordCount) setWordCount.value = String(s.wordCount || 3);
    if (active !== setMaxHints) setMaxHints.value = String(s.maxHints !== undefined ? s.maxHints : (s.hints ? 3 : 0));
    if (active !== setWordMode) setWordMode.value = s.wordMode || 'normal';
    if (active !== setCategory && s.category) setCategory.value = s.category;
    setPublic.checked = !!s.isPublic;
    setCustomOnly.checked = s.customOnly;
    if (active !== setWords && !wordsDirty && Array.isArray(s.customWords)) setWords.value = s.customWords.join(', ');
    wordsInfo.textContent = s.customCount
      ? '(' + s.customCount + ' saved' + (s.customOnly && s.customCount < s.limits.wordChoices ? ', need ' + s.limits.wordChoices + '+' : '') + ')'
      : '';
    settingsForm.classList.remove('hidden');
  }

  return { render, hide, flushWords: sendWords };
}
