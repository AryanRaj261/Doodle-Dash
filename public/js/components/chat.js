import { $, store, canDraw } from '../state.js';

export function createChat(socket) {
  const messages = $('messages');
  const chatForm = $('chatForm');
  const chatInput = $('chatInput');
  let lastTypingSent = 0;

  chatForm.addEventListener('submit', e => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (!text || !store.inRoom) return;
    socket.emit('chat', text.slice(0, 100));
    chatInput.value = '';
  });

  chatInput.addEventListener('input', () => {
    const now = Date.now();
    if (!store.inRoom || !chatInput.value.trim() || now - lastTypingSent < 1500) return;
    lastTypingSent = now;
    socket.emit('typing');
  });

  function addMessage(m) {
    if (!m || typeof m.text !== 'string') return;
    const atBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 40;
    const li = document.createElement('li');
    li.className = m.type || 'msg';
    if (m.type === 'msg') {
      const b = document.createElement('b');
      b.textContent = m.name + ': ';
      li.appendChild(b);
      li.appendChild(document.createTextNode(m.text));
    } else {
      li.textContent = m.text;
    }
    messages.appendChild(li);
    while (messages.children.length > 200) messages.removeChild(messages.firstChild);
    if (atBottom || m.type !== 'msg') messages.scrollTop = messages.scrollHeight;
  }

  function updatePlaceholder(state) {
    const mine = canDraw();
    const me = state.players.find(p => p.id === state.you);
    chatInput.placeholder = mine
      ? 'Chat (no spoilers!)'
      : (state.phase === 'drawing' && me && !me.guessed ? 'Type your guess…' : 'Say something…');
  }

  function clear() { messages.textContent = ''; }
  function focus() {
    // Avoid popping the virtual keyboard immediately on touch phones when entering a lobby
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;
    chatInput.focus();
  }

  // Keep newest chat messages visible when the mobile keyboard resizes the viewport
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      if (document.activeElement === chatInput) {
        messages.scrollTop = messages.scrollHeight;
      }
    });
  }

  return { addMessage, updatePlaceholder, clear, focus };
}
