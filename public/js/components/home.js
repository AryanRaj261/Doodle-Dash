import { AVATARS, AVATAR_IDS } from '../constants.js';
import { $, store } from '../state.js';

export function createHome(socket, onJoined) {
  const nameInput = $('nameInput');
  const codeInput = $('codeInput');
  const homeError = $('homeError');
  const avatarPicker = $('avatarPicker');
  const avatarPreview = $('avatarPreview');
  const avatarName = $('avatarName');
  const avatarBio = $('avatarBio');
  const randomAvatarBtn = $('randomAvatarBtn');
  const publicRoomsList = $('publicRoomsList');
  const refreshRoomsBtn = $('refreshRoomsBtn');

  const params = new URLSearchParams(location.search);
  const presetCode = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  if (presetCode) codeInput.value = presetCode;
  try { nameInput.value = localStorage.getItem('dd-name') || ''; } catch (e) {}
  if (!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) {
    (presetCode && nameInput.value ? codeInput : nameInput).focus();
  }

  try {
    const savedAv = localStorage.getItem('dd-avatar');
    if (savedAv && AVATAR_IDS.includes(savedAv)) store.selectedAvatar = savedAv;
  } catch (e) {}

  function selectAvatar(id, animate) {
    const item = AVATARS.find(a => a.id === id) || AVATARS[0];
    store.selectedAvatar = item.id;
    try { localStorage.setItem('dd-avatar', item.id); } catch (e) {}

    avatarPreview.textContent = '';
    const img = document.createElement('img');
    img.src = '/avatars/' + item.id + '.jpg';
    img.alt = item.name;
    img.decoding = 'async';
    img.draggable = false;
    avatarPreview.appendChild(img);
    if (animate) {
      avatarPreview.classList.remove('pop');
      void avatarPreview.offsetWidth;
      avatarPreview.classList.add('pop');
    }
    avatarName.textContent = item.name;
    avatarBio.textContent = item.bio;

    for (const btn of avatarPicker.children) {
      const active = btn.dataset.av === item.id;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', active ? 'true' : 'false');
    }
  }

  AVATARS.forEach(item => {
    const b = document.createElement('button');
    b.type = 'button';
    b.role = 'radio';
    b.dataset.av = item.id;
    b.className = 'av-pick';
    b.title = item.name;
    b.setAttribute('aria-label', item.name);
    const img = document.createElement('img');
    img.src = '/avatars/' + item.id + '.jpg';
    img.alt = item.name;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.draggable = false;
    b.appendChild(img);
    b.addEventListener('click', () => selectAvatar(item.id, true));
    avatarPicker.appendChild(b);
  });

  selectAvatar(store.selectedAvatar, false);

  randomAvatarBtn.addEventListener('click', () => {
    const others = AVATARS.filter(a => a.id !== store.selectedAvatar);
    const pick = others[Math.floor(Math.random() * others.length)] || AVATARS[0];
    selectAvatar(pick.id, true);
  });

  codeInput.addEventListener('input', () => {
    codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  });

  function showHomeError(msg) {
    homeError.textContent = msg;
  }

  function getName() {
    const name = nameInput.value.trim();
    if (!name) {
      showHomeError('Please enter your name first.');
      nameInput.focus();
      return null;
    }
    try { localStorage.setItem('dd-name', name); } catch (e) {}
    return name;
  }

  let pendingJoin = false;
  const playBtn = $('playBtn');
  const createBtn = $('createBtn');
  const joinBtn = $('joinForm').querySelector('button[type="submit"]');

  function setPending(busy) {
    pendingJoin = busy;
    if (playBtn) playBtn.disabled = busy;
    createBtn.disabled = busy;
    if (joinBtn) joinBtn.disabled = busy;
  }

  function handleJoinReply(res) {
    setPending(false);
    onJoined(res);
  }

  socket.on('disconnect', () => setPending(false));

  if (playBtn) {
    playBtn.addEventListener('click', () => {
      if (pendingJoin) return;
      const name = getName();
      if (!name) return;
      setPending(true);
      socket.emit('quickPlay', { name, avatar: store.selectedAvatar }, handleJoinReply);
    });
  }

  createBtn.addEventListener('click', () => {
    if (pendingJoin) return;
    const name = getName();
    if (!name) return;
    setPending(true);
    socket.emit('createRoom', { name, avatar: store.selectedAvatar }, handleJoinReply);
  });

  $('joinForm').addEventListener('submit', e => {
    e.preventDefault();
    if (pendingJoin) return;
    const name = getName();
    if (!name) return;
    const code = codeInput.value.trim().toUpperCase();
    if (!/^[A-Z0-9]{5}$/.test(code)) {
      showHomeError('Enter the 5-character room code.');
      codeInput.focus();
      return;
    }
    setPending(true);
    socket.emit('joinRoom', { name, code, avatar: store.selectedAvatar }, handleJoinReply);
  });

  nameInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      if (codeInput.value.length === 5) $('joinForm').requestSubmit();
      else createBtn.click();
    }
  });

  function loadPublicRooms() {
    if (store.inRoom) return;
    socket.emit('listRooms', res => {
      const list = (res && Array.isArray(res.rooms)) ? res.rooms : [];
      publicRoomsList.textContent = '';
      if (!list.length) {
        const li = document.createElement('li');
        li.className = 'pub-empty';
        li.textContent = 'No open public rooms right now — create one!';
        publicRoomsList.appendChild(li);
        return;
      }
      list.forEach(r => {
        const li = document.createElement('li');
        li.className = 'pub-room';
        const meta = document.createElement('div');
        meta.className = 'pub-meta';
        const nm = document.createElement('div');
        nm.className = 'pub-name';
        nm.textContent = r.host + "'s room (" + r.count + '/' + r.maxPlayers + ')';
        const sub = document.createElement('div');
        sub.className = 'pub-sub';
        sub.textContent = (r.category === 'all' ? 'All words' : r.category) + ' · ' + r.rounds + 'r · ' + r.drawTime + 's · ' + (r.phase === 'lobby' ? 'Lobby' : 'In game');
        meta.append(nm, sub);
        const jb = document.createElement('button');
        jb.type = 'button';
        jb.className = 'btn blue small';
        jb.textContent = 'Join';
        jb.addEventListener('click', () => {
          if (pendingJoin) return;
          codeInput.value = r.code;
          const name = getName();
          if (!name) return;
          setPending(true);
          socket.emit('joinRoom', { name, code: r.code, avatar: store.selectedAvatar }, handleJoinReply);
        });
        li.append(meta, jb);
        publicRoomsList.appendChild(li);
      });
    });
  }

  refreshRoomsBtn.addEventListener('click', loadPublicRooms);
  setInterval(() => { if (!store.inRoom && socket.connected) loadPublicRooms(); }, 15000);

  return { presetCode, showHomeError, loadPublicRooms, setCode: c => { codeInput.value = c; } };
}
