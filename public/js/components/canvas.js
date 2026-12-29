import { BASE_WIDTH, COLORS, SIZES } from '../constants.js';
import { $, store, canDraw } from '../state.js';
import { toast } from '../ui/toast.js';

export function createCanvas(socket) {
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  const tools = $('tools');
  const palette = $('palette');
  const sizesEl = $('sizes');
  const brushBtn = $('brushBtn');
  const fillBtn = $('fillBtn');
  const eraserBtn = $('eraserBtn');
  const undoBtn = $('undoBtn');
  const redoBtn = $('redoBtn');
  const clearBtn = $('clearBtn');
  const colorPick = $('colorPick');
  const activeColorEl = $('activeColor');
  const saveBarBtn = $('saveBarBtn');
  const saveOverlayBtn = $('saveOverlayBtn');
  const brushCursor = $('brushCursor');

  let color = '#000000';
  let size = SIZES[1];
  let tool = 'brush'; // brush | fill | eraser
  let strokeId = 0;
  let drawing = false;
  let activePointerId = null;
  let last = null;
  let outBuffer = [];
  let pendingDraw = [];
  let drawRaf = 0;
  let flushTimer = null;
  let canvasRect = null;
  let rectDirty = true;
  let cursorRaf = 0;
  let cursorX = 0;
  let cursorY = 0;
  let cursorVisible = false;
  let thumbCanvas = null;
  let thumbCtx = null;

  function invalidateRect() {
    rectDirty = true;
  }
  function getCanvasRect() {
    if (rectDirty || !canvasRect || !canvasRect.width) {
      canvasRect = canvas.getBoundingClientRect();
      rectDirty = false;
    }
    return canvasRect;
  }
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(invalidateRect).observe(canvas);
  }
  window.addEventListener('resize', invalidateRect, { passive: true });
  window.addEventListener('scroll', invalidateRect, { passive: true });

  function syncCursorAppearance() {
    const r = getCanvasRect();
    const eff = tool === 'eraser' ? Math.max(size, 12) * 1.5 : size;
    const d = Math.max(6, eff * ((r.width || BASE_WIDTH) / BASE_WIDTH));
    brushCursor.style.width = d + 'px';
    brushCursor.style.height = d + 'px';
    brushCursor.style.background = tool === 'eraser' ? '' : color + '44';
    brushCursor.classList.toggle('erasing', tool === 'eraser');
  }

  COLORS.forEach(c => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.style.background = c;
    b.title = c;
    b.setAttribute('aria-label', 'Colour ' + c);
    b.addEventListener('click', () => {
      color = c;
      colorPick.value = c;
      if (tool === 'eraser') tool = 'brush';
      updateTools();
    });
    palette.appendChild(b);
  });

  SIZES.forEach(s => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'size-btn';
    b.setAttribute('aria-label', 'Brush size ' + s);
    const dot = document.createElement('i');
    const d = Math.max(4, Math.min(26, s * 0.85));
    dot.style.width = dot.style.height = d + 'px';
    b.appendChild(dot);
    b.addEventListener('click', () => { size = s; updateTools(); });
    sizesEl.appendChild(b);
  });

  eraserBtn.addEventListener('click', () => { tool = tool === 'eraser' ? 'brush' : 'eraser'; updateTools(); });
  brushBtn.addEventListener('click', () => { tool = 'brush'; updateTools(); });
  fillBtn.addEventListener('click', () => { tool = tool === 'fill' ? 'brush' : 'fill'; updateTools(); });
  undoBtn.addEventListener('click', doUndo);
  redoBtn.addEventListener('click', doRedo);
  colorPick.addEventListener('input', () => {
    color = colorPick.value.toLowerCase();
    if (tool === 'eraser') tool = 'brush';
    updateTools();
  });

  function doUndo() {
    if (!canDraw()) return;
    flush();
    socket.emit('undo');
  }

  function doRedo() {
    if (!canDraw()) return;
    flush();
    socket.emit('redo');
  }

  function updateHistoryButtons(canUndo, canRedo) {
    undoBtn.disabled = !canUndo;
    redoBtn.disabled = !canRedo;
  }

  clearBtn.addEventListener('click', () => {
    if (!canDraw()) return;
    outBuffer = [];
    pendingDraw = [];
    clearCanvas();
    socket.emit('clear');
  });

  function downloadCanvas(dataUrl, label) {
    const a = document.createElement('a');
    const slug = (label || 'drawing').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'drawing';
    a.download = 'doodle-dash-' + slug + '.png';
    a.href = dataUrl || canvas.toDataURL('image/png');
    a.click();
    toast('Drawing saved! 📸');
  }

  saveBarBtn.addEventListener('click', () => downloadCanvas(null, store.state && store.state.word ? store.state.word : 'doodle'));
  saveOverlayBtn.addEventListener('click', () => downloadCanvas(null, store.state && store.state.word ? store.state.word : 'doodle'));

  function updateTools() {
    [...palette.children].forEach((b, i) => b.classList.toggle('active', tool !== 'eraser' && COLORS[i] === color));
    colorPick.parentElement.classList.toggle('active', tool !== 'eraser' && !COLORS.includes(color));
    if (activeColorEl) activeColorEl.style.background = tool === 'eraser' ? '#ffffff' : color;
    [...sizesEl.children].forEach((b, i) => b.classList.toggle('active', SIZES[i] === size));
    eraserBtn.classList.toggle('active', tool === 'eraser');
    brushBtn.classList.toggle('active', tool === 'brush');
    fillBtn.classList.toggle('active', tool === 'fill');
    canvas.classList.toggle('fill-mode', tool === 'fill');
    if (tool === 'fill') {
      brushCursor.style.display = 'none';
      cursorVisible = false;
    } else if (canDraw()) {
      syncCursorAppearance();
    }
  }
  updateTools();

  document.addEventListener('keydown', e => {
    if (!canDraw()) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); return; }
    if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); doRedo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'b') tool = 'brush';
    else if (k === 'f') tool = 'fill';
    else if (k === 'e') tool = tool === 'eraser' ? 'brush' : 'eraser';
    else if (k >= '1' && k <= String(SIZES.length)) size = SIZES[Number(k) - 1];
    else if (k === '[' || k === ']') {
      const idx = SIZES.indexOf(size) + (k === ']' ? 1 : -1);
      size = SIZES[Math.max(0, Math.min(SIZES.length - 1, idx))];
    } else return;
    e.preventDefault();
    updateTools();
  });

  function clearCanvas() {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function floodFill(op) {
    const W = canvas.width, H = canvas.height;
    const sx = Math.min(W - 1, Math.floor(op.x * W));
    const sy = Math.min(H - 1, Math.floor(op.y * H));
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    const n = parseInt(op.c.slice(1), 16);
    const fr = (n >> 16) & 255, fg = (n >> 8) & 255, fb = n & 255;
    const s0 = (sy * W + sx) * 4;
    const tr = d[s0], tg = d[s0 + 1], tb = d[s0 + 2];
    if (Math.abs(tr - fr) + Math.abs(tg - fg) + Math.abs(tb - fb) < 6) return;
    const TOL = 110;
    const totalPx = W * H;
    const seen = new Uint8Array(totalPx);
    const stack = new Int32Array(totalPx);
    let sp = 0;
    const match = p => {
      const i = p * 4;
      return Math.abs(d[i] - tr) + Math.abs(d[i + 1] - tg) + Math.abs(d[i + 2] - tb) <= TOL;
    };
    stack[sp++] = sy * W + sx;
    while (sp > 0) {
      let p = stack[--sp];
      if (seen[p]) continue;
      let x = p % W;
      const y = (p - x) / W;
      while (x > 0 && !seen[p - 1] && match(p - 1)) { x--; p--; }
      let up = false, down = false;
      while (x < W && !seen[p] && match(p)) {
        seen[p] = 1;
        const i = p * 4;
        d[i] = fr; d[i + 1] = fg; d[i + 2] = fb; d[i + 3] = 255;
        if (y > 0) {
          const q = p - W;
          if (!seen[q] && match(q)) { if (!up) { stack[sp++] = q; up = true; } } else up = false;
        }
        if (y < H - 1) {
          const q = p + W;
          if (!seen[q] && match(q)) { if (!down) { stack[sp++] = q; down = true; } } else down = false;
        }
        x++; p++;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  function drawSeg(s) {
    if (s.t === 'f') { floodFill(s); return; }
    const W = canvas.width, H = canvas.height;
    const lw = s.w * (W / BASE_WIDTH);
    const x0 = s.x0 * W, y0 = s.y0 * H, x1 = s.x1 * W, y1 = s.y1 * H;
    if (x0 === x1 && y0 === y1) {
      ctx.fillStyle = s.c;
      ctx.beginPath();
      ctx.arc(x0, y0, lw / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.strokeStyle = s.c;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  function drawBatch(list) {
    if (!Array.isArray(list) || !list.length) return;
    const W = canvas.width, H = canvas.height;
    let i = 0;
    while (i < list.length) {
      const s = list[i];
      if (!s || s.t === 'f' || (s.x0 === s.x1 && s.y0 === s.y1)) {
        if (s) drawSeg(s);
        i++;
        continue;
      }
      let j = i + 1;
      while (j < list.length) {
        const prev = list[j - 1], cur = list[j];
        if (!cur || cur.t === 'f' || cur.i !== s.i || cur.c !== s.c || cur.w !== s.w) break;
        if (cur.x0 !== prev.x1 || cur.y0 !== prev.y1) break;
        j++;
      }
      if (j - i === 1) {
        drawSeg(s);
      } else {
        ctx.strokeStyle = s.c;
        ctx.lineWidth = s.w * (W / BASE_WIDTH);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(s.x0 * W, s.y0 * H);
        for (let k = i; k < j - 1; k++) {
          const cur = list[k], nxt = list[k + 1];
          const mx = ((cur.x1 + nxt.x1) / 2) * W;
          const my = ((cur.y1 + nxt.y1) / 2) * H;
          ctx.quadraticCurveTo(cur.x1 * W, cur.y1 * H, mx, my);
        }
        const lastOp = list[j - 1];
        ctx.lineTo(lastOp.x1 * W, lastOp.y1 * H);
        ctx.stroke();
      }
      i = j;
    }
  }

  function replayStrokes(list) {
    clearCanvas();
    if (Array.isArray(list)) {
      for (const op of list) {
        if (op && Number.isInteger(op.i) && op.i > strokeId) strokeId = op.i;
      }
      drawBatch(list);
    }
  }

  clearCanvas();

  function pointerPos(e) {
    const r = getCanvasRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    return { x, y };
  }

  function scheduleFlush() {
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flush();
    }, 35);
  }

  function flushLocalDraw() {
    drawRaf = 0;
    if (!pendingDraw.length) return;
    const batch = pendingDraw;
    pendingDraw = [];
    drawBatch(batch);
  }

  function addSeg(a, b) {
    const seg = {
      x0: +a.x.toFixed(4), y0: +a.y.toFixed(4),
      x1: +b.x.toFixed(4), y1: +b.y.toFixed(4),
      c: tool === 'eraser' ? '#ffffff' : color,
      w: tool === 'eraser' ? Math.max(size, 12) * 1.5 : size,
      i: strokeId
    };
    pendingDraw.push(seg);
    if (!drawRaf) drawRaf = requestAnimationFrame(flushLocalDraw);
    outBuffer.push(seg);
    if (outBuffer.length >= 48) flush();
    else scheduleFlush();
  }

  function flush() {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!outBuffer.length) return;
    if (canDraw()) socket.emit('draw', outBuffer);
    outBuffer = [];
  }

  canvas.addEventListener('pointerdown', e => {
    if (!canDraw()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Ignore stray second-finger / palm touches while a touch stroke is already active
    if (drawing && activePointerId !== null && e.pointerId !== activePointerId) return;
    e.preventDefault();
    invalidateRect();
    strokeId++;
    if (tool === 'fill') {
      const p = pointerPos(e);
      const op = { t: 'f', x: +p.x.toFixed(4), y: +p.y.toFixed(4), c: color, i: strokeId };
      floodFill(op);
      outBuffer.push(op);
      flush();
      return;
    }
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    drawing = true;
    activePointerId = e.pointerId;
    last = pointerPos(e);
    addSeg(last, last);
  });

  canvas.addEventListener('pointermove', e => {
    if (drawing && (activePointerId === null || e.pointerId === activePointerId)) {
      if (!canDraw()) {
        drawing = false;
        activePointerId = null;
      } else {
        e.preventDefault();
        const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
        for (const ev of (events.length ? events : [e])) {
          const p = pointerPos(ev);
          const dx = (p.x - last.x) * canvas.width;
          const dy = (p.y - last.y) * canvas.height;
          if (dx * dx + dy * dy < 9) continue;
          addSeg(last, p);
          last = p;
        }
      }
    }
    updateBrushCursor(e);
  });

  const stop = e => {
    if (!drawing) return;
    if (e && activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
    drawing = false;
    activePointerId = null;
    flushLocalDraw();
    flush();
  };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  canvas.addEventListener('lostpointercapture', stop);
  canvas.addEventListener('contextmenu', e => { if (canDraw()) e.preventDefault(); });

  function paintCursor() {
    cursorRaf = 0;
    if (!cursorVisible) return;
    brushCursor.style.transform = 'translate3d(' + cursorX + 'px,' + cursorY + 'px,0) translate(-50%,-50%)';
  }

  function updateBrushCursor(e) {
    if (!canDraw() || tool === 'fill' || e.pointerType === 'touch') {
      if (cursorVisible) {
        brushCursor.style.display = 'none';
        cursorVisible = false;
      }
      return;
    }
    const r = getCanvasRect();
    cursorX = e.clientX - r.left;
    cursorY = e.clientY - r.top;
    if (!cursorVisible) {
      syncCursorAppearance();
      brushCursor.style.display = 'block';
      cursorVisible = true;
    }
    if (!cursorRaf) cursorRaf = requestAnimationFrame(paintCursor);
  }

  canvas.addEventListener('pointerenter', e => {
    invalidateRect();
    updateBrushCursor(e);
  });
  canvas.addEventListener('pointerleave', () => {
    if (cursorVisible) {
      brushCursor.style.display = 'none';
      cursorVisible = false;
    }
  });

  function syncToolbar(state) {
    const mine = canDraw();
    tools.classList.toggle('disabled', !mine);
    tools.classList.toggle('hidden', !mine);
    canvas.classList.toggle('can-draw', mine);
    saveBarBtn.classList.toggle('hidden', state.phase !== 'drawing');
    if (!mine) {
      drawing = false;
      activePointerId = null;
      outBuffer = [];
      if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
      brushCursor.style.display = 'none';
      cursorVisible = false;
    } else {
      invalidateRect();
      syncCursorAppearance();
    }
    updateHistoryButtons(!!state.canUndo, !!state.canRedo);
  }

  function reset() {
    drawing = false;
    activePointerId = null;
    outBuffer = [];
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    brushCursor.style.display = 'none';
    cursorVisible = false;
  }

  function snapshot() {
    try {
      flushLocalDraw();
      if (!thumbCanvas) {
        thumbCanvas = document.createElement('canvas');
        thumbCanvas.width = 400;
        thumbCanvas.height = 300;
        thumbCtx = thumbCanvas.getContext('2d');
      }
      thumbCtx.drawImage(canvas, 0, 0, 400, 300);
      return thumbCanvas.toDataURL('image/jpeg', 0.84);
    } catch (e) {
      return null;
    }
  }

  return {
    clearCanvas,
    drawBatch,
    replayStrokes,
    updateHistoryButtons,
    syncToolbar,
    downloadCanvas,
    snapshot,
    reset
  };
}
