# ✅ Testing & Pre-Release Checklist

## 1. Automated Verification (Required Before Every Release)

Run syntax checks and the 85-check multi-client Socket.IO integration suite:

```bash
node --check server.js
npm test
```

What `test/two-clients.test.js` verifies automatically:
- Name, code, avatar, and custom-word validation + profanity filtering (including obfuscated leetspeak)
- Room creation, joining, Quick Play, Public Rooms browser, 8-player cap, and duplicate-name suffixes
- Host-only settings, word packs, configurable word choices (`2–5`), Hidden word mode, and settings lock mid-game
- Choosing 1 of N words, auto-pick timeout, progressive letter hints, and timer-end transitions
- Live stroke relaying, coordinate clamping, flood fill, undo/redo history, late-joiner canvas replay
- Scoring formula (`50 + secondsLeft` guesser, `+25` drawer), first-guess badge, spoiler prevention, close-guess hints, 👍/👎 drawing ratings
- Reload/reconnect grace window with session token, drawer/host disconnects, host kick, and majority vote-kick
- End-of-match summary stats, superlative **Match Awards**, and **Play again** reset
- Rate limits (chat, draw batches/segments, undo/redo/clear, room creation) and proxy-safe IP extraction
- `/health`, `/api/client-error`, ETag/`no-cache` headers, and idle room sweeping

GitHub Actions (`.github/workflows/ci.yml`) runs these checks automatically on every push and pull request to `main`.

---

## 2. Manual Pre-Release QA Checklist

Open the app in **two separate browser windows** (e.g., normal + incognito, plus one mobile viewport) and verify:

### Landing Page & Navigation
- [ ] Logo, 12 3D cartoon avatars, About card, Rules card, and legal footer render cleanly in both **Light** and **Dark** modes.
- [ ] Clicking **Privacy Policy** (`/privacy.html`), **Terms & Conditions** (`/terms.html`), and **Copyright** loads cleanly and respects the selected theme.
- [ ] Mobile viewport (`<= 680px`) stacks cleanly with no horizontal overflow.

### Room & Gameplay Flow
- [ ] **▶ Play!** matches two players into a public room; **Create Private Room** stays hidden from Public Rooms.
- [ ] **Copy invite link** pre-fills the 5-character room code when opened in a second tab.
- [ ] Drawer sees word choices; selecting a word starts the turn smoothly with live brush cursor and smooth curves.
- [ ] Brush sizes (`1`–`5`), 24-colour palette, custom colour picker, fill bucket (`F`), eraser (`E`), undo (`Ctrl/⌘+Z`), redo (`Ctrl/⌘+Y`), clear, and **📸 Save** all sync cleanly to the guesser.
- [ ] Guesser sees blanks + letter count pills, receives progressive letter hints, can rate 👍/👎 once, and scores `50 + secondsLeft` on a correct guess (hidden from other players).
- [ ] Emoji reactions float smoothly across the canvas with no stutter.
- [ ] Refreshing a player's tab mid-turn restores their seat, score, and existing drawing.
- [ ] Completing all rounds shows the animated 3-place podium, **🏅 Match Awards**, **📊 Final Standings**, clickable **🖼️ Match Gallery**, **📋 Share results**, and **▶ Play again**.

### Production Post-Deploy Check
- [ ] `GET /health` returns `200 OK` with `{ "ok": true, ... }`.
- [ ] `GET /_vercel/insights/script.js` returns `200 OK` on Vercel production.
- [ ] Browser DevTools Console shows **0 uncaught errors** and **0 CSP violations**.
- [ ] Check Vercel Runtime Errors (`1h` window) after smoke-testing a live match.
