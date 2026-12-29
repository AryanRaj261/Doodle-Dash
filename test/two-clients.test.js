'use strict';
// Two-client (plus extras) integration test for the Draw & Guess server.
// Run with: npm test
process.env.TURN_SECONDS = '6';
process.env.BREAK_SECONDS = '2';
process.env.CHOOSE_SECONDS = '2';
process.env.RECONNECT_SECONDS = '1';
process.env.DISABLE_FILE_LOG = '1';

const assert = require('assert');
const { io: Client } = require('socket.io-client');
const { server, rooms, WORD_PACKS, AVATARS, getClientIp, roomCreateRateLimited, sweepIdleRooms } = require('../server');

let url;
const clients = [];

function connect() {
  const c = Client(url, { transports: ['websocket'], forceNew: true, reconnection: false });
  c.chats = [];
  c.draws = [];
  c.lastState = null;
  c.on('chat', m => c.chats.push(m));
  c.on('draw', d => c.draws.push(...d));
  c.on('state', s => { c.lastState = s; });
  clients.push(c);
  return new Promise((resolve, reject) => {
    c.once('connect', () => resolve(c));
    c.once('connect_error', reject);
  });
}

function waitFor(c, event, pred = () => true, ms = 4000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { c.off(event, h); reject(new Error(`Timeout waiting for ${event}`)); }, ms);
    function h(data) {
      if (pred(data)) { clearTimeout(t); c.off(event, h); resolve(data); }
    }
    c.on(event, h);
  });
}
const emitAck = (c, ev, data) => new Promise(r => c.emit(ev, data, r));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const stateIs = (c, pred) => (c.lastState && pred(c.lastState)) ? Promise.resolve(c.lastState) : waitFor(c, 'state', pred);

async function run() {
  await new Promise(r => server.listen(0, r));
  url = `http://localhost:${server.address().port}`;
  let passed = 0;
  const ok = msg => { passed++; console.log('  ✔', msg); };

  // ---------- Validation on create / join ----------
  const a = await connect();
  let res = await emitAck(a, 'createRoom', { name: '   ' });
  assert.ok(res.error); ok('blank name rejected');
  res = await emitAck(a, 'createRoom', { name: 42 });
  assert.ok(res.error); ok('non-string name rejected');
  res = await emitAck(a, 'createRoom', { name: 'Mr sh1t' });
  assert.ok(res.error); ok('profane name rejected by word filter');
  const { containsProfanity } = require('../server');
  assert.strictEqual(containsProfanity('Grasshopper'), false);
  assert.strictEqual(containsProfanity('Cassidy'), false);
  assert.strictEqual(containsProfanity('hey @sshole!'), true); ok('word filter allows safe words and catches obfuscated profanity');

  const aState = waitFor(a, 'state');
  res = await emitAck(a, 'createRoom', { name: '<img src=x onerror=alert(1)>\u0007 Alice the Great Artist', avatar: 'dino' });
  assert.ok(res.ok && /^[A-Z0-9]{5}$/.test(res.code) && /^[a-f0-9]{32}$/.test(res.token)); ok('room created with 5-char code ' + res.code + ' and session token');
  const code = res.code;
  const s0 = await aState;
  assert.strictEqual(s0.players[0].name.length <= 16, true);
  assert.ok(!/\u0007/.test(s0.players[0].name)); ok('name trimmed to 16 chars and control chars stripped');
  assert.strictEqual(s0.players[0].avatar, 'dino'); ok('valid 3D cartoon avatar stored');
  assert.strictEqual(s0.phase, 'lobby');

  // Private room is hidden from public rooms list
  let listed = await new Promise(r => a.emit('listRooms', r));
  assert.strictEqual(listed.rooms.length, 0); ok('private room hidden from public rooms list');

  res = await emitAck(a, 'createRoom', { name: 'Again' });
  assert.ok(res.error); ok('cannot create a second room while in one');

  const b = await connect();
  res = await emitAck(b, 'joinRoom', { name: 'Bob', code: 'AB!' });
  assert.ok(res.error); ok('malformed code rejected');
  res = await emitAck(b, 'joinRoom', { name: 'Bob', code: 'ZZZZZ' });
  assert.ok(res.error); ok('unknown room rejected');
  res = await emitAck(b, 'joinRoom', { name: 'Bob', code: code.toLowerCase(), avatar: '<script>' });
  assert.ok(res.ok && res.token); ok('second client joined (case-insensitive code)');
  const bToken = res.token;
  const s2 = await stateIs(a, s => s.players.length === 2);
  assert.ok(AVATARS.includes(s2.players[1].avatar)); ok('invalid avatar falls back to allowlisted emoji');
  ok('host sees 2 players');

  // ---------- Settings & Public rooms ----------
  res = await emitAck(b, 'updateSettings', { rounds: 7 });
  assert.ok(res.error); ok('non-host cannot change settings');
  res = await emitAck(a, 'updateSettings', { rounds: 99, drawTime: 'abc', hints: 'yes', category: 'bogus' });
  assert.ok(res.ok);
  let st = await stateIs(b, s => s.settings.rounds === 10);
  assert.strictEqual(st.settings.drawTime, 6);
  assert.strictEqual(st.settings.hints, true);
  assert.strictEqual(st.settings.category, 'all'); ok('settings clamped / invalid values ignored');
  await emitAck(a, 'updateSettings', { rounds: 3, isPublic: true, category: 'animals', customWords: 'Zebra Crossing, café, a, <b>bad</b>, zebra crossing' });
  st = await stateIs(b, s => s.settings.rounds === 3 && s.settings.customCount === 2 && s.settings.isPublic === true);
  assert.strictEqual(st.settings.customWords, undefined); ok('custom words validated and hidden from non-hosts');
  assert.deepStrictEqual(a.lastState.settings.customWords, ['zebra crossing', 'café']);
  listed = await new Promise(r => b.emit('listRooms', r));
  assert.ok(listed.rooms.some(r => r.code === code && r.category === 'animals' && r.count === 2)); ok('public room appears in public rooms browser');
  await emitAck(a, 'updateSettings', { customWords: '', isPublic: false });

  // ---------- Start ----------
  b.emit('startGame');
  await sleep(200);
  assert.strictEqual(a.lastState.phase, 'lobby'); ok('non-host cannot start the game');

  a.emit('startGame');
  const ca = await stateIs(a, s => s.phase === 'choosing');
  const cb2 = await stateIs(b, s => s.phase === 'choosing');
  const chooser = ca.drawerId === a.id ? a : b;
  const watcher = chooser === a ? b : a;
  const chooserState = chooser === a ? ca : cb2;
  const watcherState = chooser === a ? cb2 : ca;
  assert.strictEqual(chooserState.choices.length, 3);
  assert.ok(chooserState.choices.every(w => WORD_PACKS.animals.includes(w))); ok('selected word category pack ("animals") respected');
  assert.strictEqual(watcherState.choices, null);
  assert.strictEqual(watcherState.word, null); ok('drawer gets 3 word choices, others get none');
  watcher.emit('chooseWord', 0);
  chooser.emit('chooseWord', 7);
  chooser.emit('chooseWord', 'x');
  await sleep(150);
  assert.strictEqual(a.lastState.phase, 'choosing'); ok('invalid / non-drawer word choices ignored');
  chooser.emit('chooseWord', 1);
  const sa = await stateIs(a, s => s.phase === 'drawing');
  const sb = await stateIs(b, s => s.phase === 'drawing');
  const drawer = sa.drawerId === a.id ? a : b;
  const guesser = drawer === a ? b : a;
  const dState = drawer === a ? sa : sb;
  const gState = drawer === a ? sb : sa;
  const word = dState.word;
  assert.strictEqual(word, chooserState.choices[1]); ok('drawer draws the word they picked');
  assert.ok(word); ok(`drawer sees the word ("${word}")`);
  assert.strictEqual(gState.word, null);
  assert.strictEqual(gState.hint.length, word.length);
  assert.ok(/^[_ ]+$/.test(gState.hint)); ok('guesser sees only blanks');
  assert.ok(gState.timeLeft > 0 && gState.timeLeft <= 6000); ok('server timer running');

  // ---------- Drawing ----------
  guesser.emit('draw', [{ x0: 0, y0: 0, x1: 1, y1: 1, c: '#000000', w: 5 }]);
  guesser.emit('clear');
  drawer.emit('draw', [
    { x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.2, c: '#ff0000', w: 8, i: 1 },
    { x0: 'x', y0: 0, x1: 0, y1: 0, c: '#ff0000', w: 8, i: 1 },           // invalid
    { x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.2, c: 'red;}', w: 8, i: 1 },        // invalid colour
    { x0: 5, y0: -3, x1: 0.5, y1: 0.5, c: '#00FF00', w: 999, i: 2 }        // clamped
  ]);
  await sleep(200);
  assert.strictEqual(drawer.draws.length, 0); ok('non-drawer strokes are ignored');
  assert.strictEqual(guesser.draws.length, 2); ok('only valid drawer strokes are relayed');
  assert.deepStrictEqual(guesser.draws[1], { x0: 1, y0: 0, x1: 0.5, y1: 0.5, c: '#00ff00', w: 60, i: 2 });
  ok('coordinates clamped to 0..1 and brush size limited');
  drawer.emit('draw', 'not an array');
  drawer.emit('draw', new Array(500).fill({ x0: 0, y0: 0, x1: 0, y1: 0, c: '#000000', w: 2 }));
  await sleep(100);
  assert.strictEqual(guesser.draws.length, 2); ok('bad / oversized batches ignored');

  // Flood fill & Undo
  drawer.emit('draw', [
    { t: 'f', x: 0.5, y: 0.5, c: '#3a86ff', i: 3 },
    { t: 'f', x: 'bad', y: 0.5, c: '#3a86ff', i: 3 }
  ]);
  await sleep(150);
  assert.strictEqual(guesser.draws.length, 3);
  assert.deepStrictEqual(guesser.draws[2], { t: 'f', x: 0.5, y: 0.5, c: '#3a86ff', i: 3 });
  ok('valid flood fill relayed and invalid fill ignored');

  guesser.emit('undo');
  await sleep(100);
  const undoP = waitFor(guesser, 'strokes');
  const histAfterUndoP = waitFor(drawer, 'history');
  drawer.emit('undo');
  const afterUndo = await undoP;
  const histAfterUndo = await histAfterUndoP;
  assert.strictEqual(afterUndo.length, 2);
  assert.strictEqual(histAfterUndo.canUndo, true);
  assert.strictEqual(histAfterUndo.canRedo, true); ok('drawer undo removes last stroke and updates history');

  // Redo restores the undone flood fill, and undo again leaves 2 ops
  const redoP = waitFor(guesser, 'strokes');
  drawer.emit('redo');
  const afterRedo = await redoP;
  assert.strictEqual(afterRedo.length, 3); ok('drawer redo restores undone op');
  const undo2P = waitFor(guesser, 'strokes');
  drawer.emit('undo');
  assert.strictEqual((await undo2P).length, 2);

  // Reactions & typing indicator
  const reactP = waitFor(drawer, 'reaction');
  guesser.emit('react', '💩'); // not in allowed list
  guesser.emit('react', '🔥');
  const rx = await reactP;
  assert.strictEqual(rx.emoji, '🔥');
  assert.strictEqual(rx.id, guesser.id); ok('valid emoji reaction broadcast and disallowed emoji ignored');

  const typingP = waitFor(drawer, 'typing');
  guesser.emit('typing');
  const ty = await typingP;
  assert.strictEqual(ty.id, guesser.id); ok('typing indicator relayed to other players');

  // Late joiner sees existing drawing
  const c = await connect();
  const strokesP = waitFor(c, 'strokes');
  res = await emitAck(c, 'joinRoom', { name: 'Bob', code });
  assert.ok(res.ok);
  const strokes = await strokesP;
  assert.strictEqual(strokes.length, 2); ok('mid-turn joiner receives the existing drawing');
  const cs = await stateIs(c, s => s.players.length === 3);
  assert.ok(cs.players.some(p => p.name === 'Bob 2')); ok('duplicate names get a suffix');
  assert.strictEqual(cs.word, null); ok('mid-turn joiner does not see the word');

  // ---------- Chat rules ----------
  drawer.chats = []; guesser.chats = []; c.chats = [];
  drawer.emit('chat', `it is a ${word.toUpperCase()}!`);
  await sleep(150);
  assert.ok(drawer.chats.some(m => m.type === 'warn'));
  assert.ok(!guesser.chats.some(m => m.text && m.text.toLowerCase().includes(word))); ok('drawer cannot reveal the word');

  guesser.emit('chat', 'x'.repeat(500));
  await sleep(150);
  const longMsg = guesser.chats.find(m => m.type === 'msg');
  assert.ok(longMsg && longMsg.text.length === 100); ok('messages limited to 100 chars');

  // Word filter masks profanity in chat
  guesser.chats = []; drawer.chats = [];
  guesser.emit('chat', 'oh sh1t nice drawing!');
  await sleep(150);
  const censoredMsg = drawer.chats.find(m => m.type === 'msg' && m.text.includes('nice drawing'));
  assert.ok(censoredMsg && !/sh1t/i.test(censoredMsg.text) && censoredMsg.text.includes('****'));
  ok('chat word filter masks profanity while keeping rest of message');

  guesser.chats = []; drawer.chats = []; c.chats = [];
  guesser.emit('chat', `  ${word.toUpperCase()}  `);
  await sleep(200);
  assert.ok(guesser.chats.some(m => m.type === 'correct' && m.self === true && m.first === true)); ok('correct guess recognised with first-guess badge');
  assert.ok(!drawer.chats.some(m => m.type === 'msg'));
  assert.ok(!c.chats.some(m => m.text.toLowerCase().includes(`"${word}"`) || m.type === 'msg'));
  ok('correct guess hidden from others');
  const gs = await stateIs(guesser, s => s.players.find(p => p.id === guesser.id).guessed);
  const gScore = gs.players.find(p => p.id === guesser.id).score;
  const dScore = gs.players.find(p => p.id === drawer.id).score;
  assert.ok(gScore >= 50 && gScore <= 56, 'guesser score ' + gScore);
  assert.strictEqual(dScore, 25); ok(`scores: guesser ${gScore} (50 + seconds left), drawer 25`);
  assert.strictEqual(gs.word, word); ok('guesser now sees the word');

  guesser.chats = []; c.chats = [];
  guesser.emit('chat', word.split('').join(' '));
  await sleep(150);
  assert.ok(guesser.chats.some(m => m.type === 'warn')); ok('player who guessed cannot reveal the word');
  assert.ok(!c.chats.some(m => m.type === 'msg'));

  // Third player guesses -> everyone guessed -> turn ends
  c.emit('chat', word);
  const brk = await stateIs(a, s => s.phase === 'break');
  assert.strictEqual(brk.word, word);
  assert.strictEqual(brk.endReason, 'all'); ok('turn ends when everyone guessed, word revealed');
  const cBreak = await stateIs(c, s => s.phase === 'break');
  assert.strictEqual(cBreak.word, word);

  // ---------- Reconnect preserves score & seat ----------
  const bOldId = b.id;
  const bExpectedScore = a.lastState.players.find(p => p.id === bOldId).score;
  assert.ok(bExpectedScore > 0);
  b.disconnect();
  await stateIs(a, s => s.players.some(p => p.id === bOldId && p.offline === true));
  ok('disconnected player held as offline during grace window');
  const b2 = await connect();
  const badRejoin = await emitAck(b2, 'rejoinRoom', { code, token: '0'.repeat(32) });
  assert.ok(badRejoin.error); ok('reload with wrong token rejected');
  const rejoinStrokesP = waitFor(b2, 'strokes');
  res = await emitAck(b2, 'rejoinRoom', { code, token: bToken });
  assert.ok(res.ok && res.id === bOldId);
  const restoredStrokes = await rejoinStrokesP;
  assert.strictEqual(restoredStrokes.length, 2);
  const b2State = await stateIs(b2, s => s.you === bOldId && s.players.some(p => p.id === bOldId && !p.offline));
  assert.strictEqual(b2State.players.find(p => p.id === bOldId).score, bExpectedScore);
  ok('reloaded player keeps same seat, score and canvas');

  // ---------- Host kick ----------
  const intruder = await connect();
  const intrRes = await emitAck(intruder, 'joinRoom', { name: 'Troll', code });
  assert.ok(intrRes.ok);
  await stateIs(a, s => s.players.length === 4);
  res = await emitAck(b2, 'kickPlayer', intrRes.id);
  assert.ok(res.error); ok('non-host cannot kick players');
  const kickedP = waitFor(intruder, 'kicked');
  res = await emitAck(a, 'kickPlayer', intrRes.id);
  assert.ok(res.ok);
  await kickedP;
  await stateIs(a, s => s.players.length === 3); ok('host kicked player cleanly');

  // ---------- Next turn, drawer leaves ----------
  const next = await stateIs(a, s => s.phase === 'choosing');
  ok('next turn started after break');
  assert.notStrictEqual(next.drawerId, drawer.id); ok('drawer rotates');
  await stateIs(a, s => s.phase === 'drawing');
  ok('word auto-picked when the drawer does not choose');
  const activeClients = [
    { sock: a, pid: a.id },
    { sock: b2, pid: bOldId },
    { sock: c, pid: c.id }
  ];
  const newDrawerEntry = activeClients.find(x => x.pid === next.drawerId);
  const others = activeClients.filter(x => x !== newDrawerEntry).map(x => x.sock);
  newDrawerEntry.sock.disconnect();
  const afterLeave = await stateIs(others[0], s => s.phase === 'break' && s.players.length === 2);
  assert.ok(afterLeave.word); ok('drawer leaving ends the turn after grace timeout and reveals the word');
  if (newDrawerEntry.sock === a) assert.ok(afterLeave.players.some(p => p.isHost));
  ok('host is reassigned if needed');

  // Drop to one player -> back to lobby
  others[1].emit('leaveRoom');
  const lobby = await stateIs(others[0], s => s.phase === 'lobby');
  assert.strictEqual(lobby.players.length, 1); ok('game returns to lobby with < 2 players');

  // Timeout path: add a player, start, let the timer run out
  const d = await connect();
  await emitAck(d, 'joinRoom', { name: 'Dana', code });
  const remainingPid = others[0] === b2 ? bOldId : others[0].id;
  await stateIs(others[0], s => s.players.length === 2 && s.players.find(p => p.id === remainingPid).isHost);
  others[0].lastState = null;
  d.lastState = null;
  others[0].emit('startGame');
  const drawStart = await stateIs(others[0], s => s.phase === 'drawing');
  const hintGuesser = drawStart.drawerId === remainingPid ? d : others[0];
  const initialGuesser = await stateIs(hintGuesser, s => s.phase === 'drawing');
  assert.strictEqual(initialGuesser.word, null);
  assert.ok(/^[_ \-']+$/.test(initialGuesser.hint));
  const hinted = await waitFor(hintGuesser, 'state', s => s.phase === 'drawing' && s.hint && /[^_ \-']/.test(s.hint), 7000);
  assert.strictEqual(hinted.word, null);
  assert.ok(hinted.timeLeft < 4000); ok('guesser receives revealed letter hint as time runs low (word stays hidden)');
  const timedOut = await waitFor(others[0], 'state', s => s.phase === 'break', 9000);
  assert.ok(timedOut.word);
  assert.strictEqual(timedOut.endReason, 'time'); ok('turn ends when the timer runs out');

  // Empty room deleted (after grace period expires)
  others[0].disconnect(); d.disconnect();
  await sleep(1300);
  assert.strictEqual(rooms.has(code), false); ok('empty room deleted after grace window');

  // ---------- Complete match -> Winner screen -> "Play again" ----------
  const p1 = await connect();
  const p2 = await connect();
  const mRoom = await emitAck(p1, 'createRoom', { name: 'P1' });
  await emitAck(p2, 'joinRoom', { name: 'P2', code: mRoom.code });
  await stateIs(p1, s => s.players.length === 2);
  await emitAck(p1, 'updateSettings', { rounds: 1 });
  p1.emit('startGame');
  for (let turn = 0; turn < 2; turn++) {
    const ch = await waitFor(p1, 'state', s => s.phase === 'choosing', 5000);
    const dr = ch.drawerId === p1.id ? p1 : p2;
    const gu = dr === p1 ? p2 : p1;
    dr.emit('chooseWord', 0);
    const dw = await waitFor(dr, 'state', s => s.phase === 'drawing' && s.word, 4000);
    gu.emit('chat', dw.word);
    await waitFor(p1, 'state', s => s.phase === 'break', 4000);
  }
  const overState = await waitFor(p1, 'state', s => s.phase === 'over', 5000);
  assert.ok(overState.players.every(p => p.score > 0)); ok('match ends in winner screen after configured rounds');
  assert.ok(overState.summary && overState.summary.totalTurns === 2 && overState.summary.totalGuesses === 2);
  assert.ok(Array.isArray(overState.summary.awards) && overState.summary.awards.length >= 2);
  assert.ok(overState.summary.awards.some(a => a.title === 'Speed Demon'));
  ok('match summary includes real stats and superlative awards');
  p1.emit('startGame'); // "Play again"
  const replay = await waitFor(p1, 'state', s => s.phase === 'choosing' && s.round === 1, 4000);
  assert.ok(replay.players.every(p => p.score === 0)); ok('"Play again" resets scores and starts round 1');
  p1.emit('leaveRoom'); p2.emit('leaveRoom');
  await sleep(100);
  assert.strictEqual(rooms.has(mRoom.code), false);

  // ---------- Rate limits on guesses and drawing events ----------
  const rl1 = await connect();
  const rl2 = await connect();
  const rlRoom = await emitAck(rl1, 'createRoom', { name: 'RateA' });
  await emitAck(rl2, 'joinRoom', { name: 'RateB', code: rlRoom.code });
  await stateIs(rl1, s => s.players.length === 2);
  rl1.emit('startGame');
  const rlCh = await waitFor(rl1, 'state', s => s.phase === 'choosing', 4000);
  const rlDr = rlCh.drawerId === rl1.id ? rl1 : rl2;
  const rlGu = rlDr === rl1 ? rl2 : rl1;
  rlDr.emit('chooseWord', 0);
  const rlDraw = await waitFor(rlDr, 'state', s => s.phase === 'drawing' && s.word, 4000);

  // Flood guesses: 5 allowed in 3s, 6th (even if correct) blocked with warning
  rlGu.chats = [];
  rlDr.chats = [];
  for (let i = 1; i <= 5; i++) rlGu.emit('chat', 'nope' + i);
  rlGu.emit('chat', rlDraw.word); // 6th message within 3s -> rate limited
  await sleep(200);
  assert.ok(rlGu.chats.some(m => m.type === 'warn'));
  assert.strictEqual(rlGu.chats.filter(m => m.type === 'correct').length, 0);
  assert.strictEqual(rlDr.chats.filter(m => m.type === 'msg').length, 5);
  ok('guess rate limit blocks >5 guesses per 3s');

  // Flood drawing events: >40 batches/sec capped
  rlGu.draws = [];
  for (let i = 1; i <= 55; i++) {
    rlDr.emit('draw', [{ x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.2, c: '#000000', w: 4, i }]);
  }
  await sleep(200);
  assert.ok(rlGu.draws.length > 0 && rlGu.draws.length <= 40, 'got ' + rlGu.draws.length);
  ok(`drawing event rate limit capped flood (${rlGu.draws.length}/55 batches relayed)`);

  // Flood clear events: >10 per 2s capped
  let clearsSeen = 0;
  rlGu.on('clear', () => { clearsSeen++; });
  for (let i = 0; i < 16; i++) rlDr.emit('clear');
  await sleep(200);
  assert.ok(clearsSeen > 0 && clearsSeen <= 10, 'got ' + clearsSeen);
  ok(`clear/undo/redo rate limit capped flood (${clearsSeen}/16 actions relayed)`);

  rl1.emit('leaveRoom'); rl2.emit('leaveRoom');
  await sleep(100);
  assert.strictEqual(rooms.has(rlRoom.code), false);

  // ---------- Room capacity ----------
  const host = await connect();
  const r2 = await emitAck(host, 'createRoom', { name: 'Host' });
  for (let i = 0; i < 7; i++) {
    const p = await connect();
    assert.ok((await emitAck(p, 'joinRoom', { name: 'P' + i, code: r2.code })).ok);
  }
  const ninth = await connect();
  res = await emitAck(ninth, 'joinRoom', { name: 'Nine', code: r2.code });
  assert.ok(res.error && /full/i.test(res.error)); ok('9th player rejected (max 8)');

  // Custom-only words are used for the choices; drawer leaving while choosing skips the turn
  const custom = ['pancake', 'roller coaster', 'grandma', 'disco ball'];
  await emitAck(host, 'updateSettings', { customWords: custom.join('\n'), customOnly: true });
  host.emit('startGame');
  const choosing = await stateIs(host, s => s.phase === 'choosing');
  const chooserSock = clients.find(x => x.id === choosing.drawerId);
  const cs2 = await stateIs(chooserSock, s => s.phase === 'choosing' && Array.isArray(s.choices));
  assert.ok(cs2.choices.every(w => custom.includes(w))); ok('"custom words only" setting is respected');
  const watcher2 = clients.find(x => x.connected && x !== chooserSock && x !== ninth && x.lastState && x.lastState.code === r2.code);
  watcher2.lastState = null;
  chooserSock.disconnect();
  const skipped = await stateIs(watcher2, s => s.phase === 'choosing' && s.drawerId !== choosing.drawerId);
  assert.ok(skipped); ok('drawer leaving while choosing skips to the next drawer');
  res = await emitAck(host.connected ? host : watcher2, 'updateSettings', { rounds: 5 });
  assert.ok(res.error); ok('settings locked during a game');

  // Client error reporting endpoint accepts valid reports and rejects empty ones
  const errResBad = await fetch(url + '/api/client-error', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({})
  });
  assert.strictEqual(errResBad.status, 400);
  const errResOk = await fetch(url + '/api/client-error', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Test client error', source: 'main.js', line: 42 })
  });
  assert.strictEqual(errResOk.status, 204); ok('client error logging endpoint validates and accepts error reports');

  // Production hardening checks: proxy IP extraction, room-create rate limit, idle room sweeper, cache headers
  assert.strictEqual(
    getClientIp({ handshake: { address: '10.0.0.1', headers: { 'x-forwarded-for': '9.9.9.9, 203.0.113.5' } } }, 1),
    '203.0.113.5'
  );
  assert.strictEqual(
    getClientIp({ handshake: { address: '10.0.0.1', headers: { 'x-forwarded-for': '9.9.9.9' } } }, 0),
    '10.0.0.1'
  );
  ok('proxy IP extraction prevents X-Forwarded-For spoofing');

  for (let i = 0; i < 10; i++) assert.strictEqual(roomCreateRateLimited('198.51.100.7'), false);
  assert.strictEqual(roomCreateRateLimited('198.51.100.7'), true);
  ok('room creation rate limit blocks >10 creates/min per IP');

  const idleClient = await connect();
  const idleRoomRes = await emitAck(idleClient, 'createRoom', { name: 'IdleHost' });
  assert.ok(idleRoomRes.ok);

  // Starting a game when the 2nd player is offline (in grace window) is blocked
  const offlineGuest = await connect();
  await emitAck(offlineGuest, 'joinRoom', { name: 'OfflineGuest', code: idleRoomRes.code });
  await stateIs(idleClient, s => s.players.length === 2);
  offlineGuest.disconnect();
  await stateIs(idleClient, s => s.players.some(p => p.offline));
  idleClient.chats = [];
  idleClient.emit('startGame');
  await sleep(150);
  assert.strictEqual(idleClient.lastState.phase, 'lobby');
  assert.ok(idleClient.chats.some(m => m.type === 'warn'));
  ok('cannot start game while fewer than 2 players are online');

  rooms.get(idleRoomRes.code).lastActivity = Date.now() - 99999999;
  assert.strictEqual(sweepIdleRooms(1000), 1);
  assert.strictEqual(rooms.has(idleRoomRes.code), false);
  ok('idle room sweeper removes stale lobby rooms');

  const htmlRes = await fetch(url + '/');
  assert.ok(/no-cache/i.test(htmlRes.headers.get('cache-control') || ''));
  const cssRes = await fetch(url + '/css/theme.css');
  assert.ok(/no-cache/i.test(cssRes.headers.get('cache-control') || ''));
  assert.ok(cssRes.headers.get('etag'));
  const healthData = await (await fetch(url + '/health')).json();
  assert.strictEqual(healthData.ok, true);
  assert.strictEqual(typeof healthData.uptime, 'number');
  ok('cache headers (ETag + no-cache revalidation) and /health uptime verified');

  // ---------- Skribbl-inspired features: Quick Play, Word Count/Mode, Rate Drawing, Vote-Kick ----------
  const q1 = await connect();
  const q2 = await connect();
  const q3 = await connect();
  const qp1 = await emitAck(q1, 'quickPlay', { name: 'QuickA', avatar: 'frog' });
  assert.ok(qp1.ok);
  const qp2 = await emitAck(q2, 'quickPlay', { name: 'QuickB', avatar: 'duck' });
  assert.ok(qp2.ok && qp2.code === qp1.code); ok('Quick Play matches players into an open public room');
  const qp3 = await emitAck(q3, 'quickPlay', { name: 'QuickC', avatar: 'cat' });
  assert.ok(qp3.ok && qp3.code === qp1.code);
  await stateIs(q1, s => s.players.length === 3);

  // Word count (5 choices) + Hidden word mode + maxHints
  res = await emitAck(q1, 'updateSettings', { wordCount: 5, maxHints: 4, wordMode: 'hidden' });
  assert.ok(res.ok);
  q1.emit('startGame');
  const qCh = await waitFor(q1, 'state', s => s.phase === 'choosing', 4000);
  const qDrawer = [q1, q2, q3].find(x => x.id === qCh.drawerId);
  const qGuessers = [q1, q2, q3].filter(x => x !== qDrawer);
  const qDrState = await stateIs(qDrawer, s => s.phase === 'choosing' && Array.isArray(s.choices));
  assert.strictEqual(qDrState.choices.length, 5); ok('configurable word choices (5 words) respected');
  qDrawer.emit('chooseWord', 0);
  const qGuDraw = await waitFor(qGuessers[0], 'state', s => s.phase === 'drawing', 4000);
  assert.strictEqual(qGuDraw.hint, null);
  assert.strictEqual(qGuDraw.wordMode, 'hidden'); ok('Hidden word mode hides blanks from guessers');

  // Rate drawing (👍 / 👎)
  const selfRate = await emitAck(qDrawer, 'rateDrawing', 'up');
  assert.ok(selfRate.error); ok('drawer cannot rate their own drawing');
  const rate1 = await emitAck(qGuessers[0], 'rateDrawing', 'up');
  assert.ok(rate1.ok);
  const dupRate = await emitAck(qGuessers[0], 'rateDrawing', 'down');
  assert.ok(dupRate.error); ok('player can only rate a drawing once per turn');
  const ratedState = await stateIs(qDrawer, s => s.rating && s.rating.up === 1 && s.rating.down === 0);
  assert.strictEqual(ratedState.rating.up, 1); ok('thumbs up/down drawing rating updates room state');

  // Vote-kick (2 non-target votes kick the 3rd player)
  const targetSock = qGuessers[1];
  const vk1 = await emitAck(qDrawer, 'voteKick', targetSock.id);
  assert.ok(vk1.ok && vk1.votes === 1 && vk1.needed === 2);
  const vkDup = await emitAck(qDrawer, 'voteKick', targetSock.id);
  assert.ok(vkDup.error);
  const vkKickedP = waitFor(targetSock, 'kicked');
  const vk2 = await emitAck(qGuessers[0], 'voteKick', targetSock.id);
  assert.ok(vk2.ok && vk2.kicked === true);
  await vkKickedP; ok('majority vote-kick removes disruptive player');

  qDrawer.emit('leaveRoom'); qGuessers[0].emit('leaveRoom');
  await sleep(100);
  assert.strictEqual(rooms.has(qp1.code), false);

  // Garbage payloads should not crash the server
  ninth.emit('joinRoom', null);
  ninth.emit('joinRoom');
  ninth.emit('chat', { evil: true });
  ninth.emit('draw', null);
  await sleep(100);
  assert.ok(ninth.connected); ok('garbage payloads handled without crashing');

  console.log(`\nAll ${passed} checks passed.`);
}

run()
  .catch(err => { console.error('\n✘ TEST FAILED:', err); process.exitCode = 1; })
  .finally(() => {
    clients.forEach(c => c.close());
    server.close();
    setTimeout(() => process.exit(), 200);
  });
