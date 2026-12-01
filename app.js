(() => {
  const DESIGN_W = 834;
  const $ = (id) => document.getElementById(id);
  const DESIGN_H = 1194;
  const stage = $('stage'), sizer = $('sizer'), ui = $('ui'), screensEl = $('screens');
  let Z = 1;   // current scale of the design

  /* ---------- Fit the 834 × 1194 design frame to the screen ----------
     The whole frame always fits (never bigger), so the sheets are never zoomed in.
     Scaling uses a transform, which Safari maps touch positions through correctly. */
  function fit() {
    const W = window.innerWidth, H = window.innerHeight;
    // Use only values that don't change while the page is in use: Safari's toolbar
    // showing/hiding changes innerHeight, so the scale must not depend on it.
    const shortSide = Math.min(screen.width, screen.height) || Math.min(W, H);
    const portrait = H >= W;
    // Only re-scale when the width or orientation changes — never for height-only changes
    if (W === fit.lastW && portrait === fit.lastPortrait && fit.lastZ) {
      Z = fit.lastZ;
    } else Z = portrait
      ? W / DESIGN_W                                    // portrait: fill the width exactly
      : Math.min(W / DESIGN_W, shortSide / DESIGN_H);  // landscape: whole frame height ≈ screen height
    fit.lastW = W; fit.lastPortrait = portrait; fit.lastZ = Z;
    const left = Math.max(0, (W - DESIGN_W * Z) / 2);
    const t = 'translateX(' + left + 'px) scale(' + Z + ')';
    if (stage.style.transform !== t) {
      stage.style.transform = t;
      ui.style.transform = t;
      screensEl.style.transform = t;
    }
    ui.style.height = (H / Z) + 'px';                   // keeps the timeline at the bottom edge
    screensEl.style.setProperty('--vis', Math.min(1194, H / Z) + 'px');   // visible part of the start-up screens
    sizer.style.height = (stage.offsetHeight * Z) + 'px';
    resizeInk();
  }
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', () => setTimeout(fit, 200));

  /* ---------- Library drawer ---------- */
  const drawer = $('drawer'), scrim = $('scrim');
  function openDrawer(open) {
    drawer.classList.toggle('is-open', open);
    drawer.setAttribute('aria-hidden', String(!open));
    scrim.hidden = !open;
  }
  $('libraryBtn').onclick = () => openDrawer(true);
  $('drawerClose').onclick = () => openDrawer(false);
  scrim.onclick = () => openDrawer(false);

  /* ---------- Close bar: hide / show the top bar ---------- */
  $('closeBarBtn').onclick = () => {
    document.body.classList.add('bar-hidden');
    $('showBarBtn').hidden = false;
    fit();
  };
  $('showBarBtn').onclick = () => {
    document.body.classList.remove('bar-hidden');
    $('showBarBtn').hidden = true;
    fit();
  };

  /* ---------- Annotation (pencil) ----------
     Drawing lives on its own layer above the score video, so it never
     touches the printed music. */
  // v3: drawings are stored as strokes (not a bitmap) so undo survives a reload.
  // Bumping the key also starts everyone over with a clean page.
  const STORE = 'q.marks.v3.dvorak8.oboe2';
  const PREFS = 'q.pen.prefs.v2';
  const canvas = $('ink'), ctx = canvas.getContext('2d');
  const live = $('inkLive'), lctx = live.getContext('2d');   // stroke in progress
  const editBtn = $('editBtn'), tools = $('tools');
  const RATIO = 2;
  const MIN_OP = 0.1;
  let brush = 'thin', color = '#000000', opacity = 1;
  let drawing = false, last = null, current = null;
  // marks = { strokes: [...], stickers: [...], ops: [...] }  — ops is the undo list
  let strokes = [], stickers = [], ops = [];

  try {
    ['q.annotations.dvorak8.oboe2', 'q.stickers.dvorak8.oboe2'].forEach((k) => localStorage.removeItem(k));
    const m = JSON.parse(localStorage.getItem(STORE) || '{}');
    strokes = m.strokes || []; stickers = m.stickers || []; ops = m.ops || [];
  } catch (e) {}
  try {
    const pr = JSON.parse(localStorage.getItem(PREFS) || '{}');
    if (pr.brush) brush = pr.brush;
    if (pr.color) color = pr.color;
    if (pr.opacity) opacity = pr.opacity;
  } catch (e) {}

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify({ strokes, stickers, ops: ops.slice(-200) })); } catch (e) {}
  }
  const saveStickers = save;

  function segment(c, a, b, w) {
    c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = w;
    c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
  }
  // Paint one stroke: opaque on the scratch layer, then onto the ink at its opacity
  function paintStroke(st) {
    lctx.clearRect(0, 0, live.width, live.height);
    lctx.strokeStyle = st.c;
    const P = st.p;
    segment(lctx, P[0], [P[0][0] + 0.01, P[0][1]], P[0][2]);
    for (let i = 1; i < P.length; i++) segment(lctx, P[i - 1], P[i], P[i][2]);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = st.o; ctx.drawImage(live, 0, 0);
    ctx.restore();
    lctx.clearRect(0, 0, live.width, live.height);
  }
  function redraw() {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    strokes.forEach(paintStroke);
  }

  function resizeInk() {
    const w = canvas.offsetWidth, h = canvas.offsetHeight;
    if (!w || !h) return;
    if (canvas.width === w * RATIO && canvas.height === h * RATIO) return;
    for (const c of [canvas, live]) {
      c.width = w * RATIO; c.height = h * RATIO;
      c.getContext('2d').setTransform(RATIO, 0, 0, RATIO, 0, 0);
    }
    redraw();
  }

  /* Undo: removes the last stroke, or reverses the last sticker change */
  const undoBtn = $('undoBtn');
  function remember(op) { ops.push(op); }
  // Undo fires when the finger lifts off the button (more reliable on iPad than waiting for "click");
  // the button flashes black while pressed.
  let undoPressed = false;
  undoBtn.addEventListener('pointerdown', () => { undoPressed = true; undoBtn.classList.add('is-pressed'); });
  undoBtn.addEventListener('pointerup', () => {
    if (undoPressed) undo();
    undoPressed = false;
    setTimeout(() => undoBtn.classList.remove('is-pressed'), 140);
  });
  undoBtn.addEventListener('pointerleave', () => { undoPressed = false; undoBtn.classList.remove('is-pressed'); });
  undoBtn.addEventListener('click', (e) => { if (e.detail === 0) undo(); });   // keyboard
  function undo() {
    const op = ops.pop();
    if (!op) return;
    if (op.t === 'stroke') { strokes.pop(); redraw(); }
    else if (op.t === 'stickers') { stickers = op.prev; renderStickers(); }
    save();
  }

  function savePrefs() {
    try { localStorage.setItem(PREFS, JSON.stringify({ brush, color, opacity })); } catch (e) {}
  }

  /* Panel state */
  const opTrack = $('opacity'), opKnob = $('opacityKnob');
  function syncTools() {
    tools.querySelectorAll('[data-brush]').forEach((x) => {
      const on = x.dataset.brush === brush;
      x.classList.toggle('is-active', on); x.setAttribute('aria-checked', String(on));
    });
    tools.querySelectorAll('[data-color]').forEach((x) => {
      const on = x.dataset.color === color;
      x.classList.toggle('is-active', on); x.setAttribute('aria-checked', String(on));
    });
    const t = (opacity - MIN_OP) / (1 - MIN_OP);           // 0 = top (faint) … 1 = bottom (full)
    opKnob.style.top = 'calc(15px + ' + t + ' * (100% - 30px))';   // knob stays inside the track
    opTrack.style.setProperty('--c', color);
    opTrack.setAttribute('aria-valuenow', String(Math.round(opacity * 100)));
  }

  editBtn.onclick = () => {
    const on = editBtn.getAttribute('aria-pressed') !== 'true';
    editBtn.setAttribute('aria-pressed', String(on));
    document.body.classList.toggle('is-editing', on);
    tools.hidden = !on;
  };
  tools.querySelectorAll('[data-brush]').forEach((b) => {
    b.onclick = () => { brush = b.dataset.brush; savePrefs(); syncTools(); };
  });
  tools.querySelectorAll('[data-color]').forEach((b) => {
    b.onclick = () => { color = b.dataset.color; savePrefs(); syncTools(); };
  });

  // Opacity slider (drag the note-head)
  function setOpacityFromY(clientY) {
    const r = opTrack.getBoundingClientRect();
    const pad = 15 * (r.height / opTrack.offsetHeight);
    const t = Math.min(1, Math.max(0, (clientY - r.top - pad) / (r.height - 2 * pad)));
    opacity = Math.round((MIN_OP + t * (1 - MIN_OP)) * 100) / 100;
    syncTools();
  }
  opTrack.addEventListener('pointerdown', (e) => {
    opTrack.setPointerCapture(e.pointerId); setOpacityFromY(e.clientY);
  });
  opTrack.addEventListener('pointermove', (e) => {
    if (opTrack.hasPointerCapture(e.pointerId)) setOpacityFromY(e.clientY);
  });
  opTrack.addEventListener('pointerup', savePrefs);
  opTrack.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 0.1, ArrowUp: -0.1 }[e.key];
    if (!step) return;
    e.preventDefault();
    opacity = Math.min(1, Math.max(MIN_OP, Math.round((opacity + step) * 10) / 10));
    savePrefs(); syncTools();
  });
  syncTools();

  // Convert a pointer position to coordinates inside an element (accounts for zoom)
  function local(el, clientX, clientY) {
    const r = el.getBoundingClientRect();
    return {
      x: (clientX - r.left) * (el.offsetWidth / r.width),
      y: (clientY - r.top) * (el.offsetHeight / r.height),
      inside: clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom,
    };
  }
  function pt(e) {
    const p = local(canvas, e.clientX, e.clientY);
    const pr = e.pressure || 0.5;
    const w = brush === 'thick' ? 7 + pr * 3 : 1.2 + pr * 1.6;
    return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, Math.round(w * 10) / 10];
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!document.body.classList.contains('is-editing')) return;
    drawing = true; last = pt(e);
    canvas.setPointerCapture(e.pointerId);
    current = { c: color, o: opacity, p: [last] };
    // Live preview: opaque on the scratch layer, shown at the chosen opacity
    lctx.clearRect(0, 0, live.width, live.height);
    lctx.strokeStyle = color;
    live.style.opacity = opacity;
    segment(lctx, last, [last[0] + 0.01, last[1]], last[2]);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = pt(e);
    segment(lctx, last, p, p[2]);
    current.p.push(p);
    last = p;
  });
  const end = () => {
    if (!drawing) return;
    drawing = false;
    live.style.opacity = 1;
    strokes.push(current); current = null;
    remember({ t: 'stroke' });
    paintStroke(strokes[strokes.length - 1]);
    save();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  /* ---------- Stickers: glasses, L, R ----------
     Drag from the panel onto the score; they stick to the music and scroll with it.
     Drag a placed sticker to move it; drop it back on the panel (or off the score) to remove it. */
  const layer = $('stickerLayer');

  function stickerContent(kind) {
    return kind === 'glasses'
      ? '<img src="assets/glasses.svg?v=7e78f16d" alt="glasses" draggable="false">'
      : '<span>' + (kind === 'L' ? 'L' : 'R') + '</span>';
  }
  function renderStickers() {
    layer.innerHTML = '';
    stickers.forEach((st, i) => {
      const el = document.createElement('div');
      el.className = 'sticker';
      el.style.left = st.x + 'px'; el.style.top = st.y + 'px';
      el.style.setProperty('--s', st.s || 1);
      el.innerHTML = stickerContent(st.kind);
      el.dataset.i = i;
      el.addEventListener('pointerdown', (e) => startGesture(e, el, i));
      el.addEventListener('wheel', (e) => {          // trackpad / mouse: scroll on a sticker to resize
        if (!document.body.classList.contains('is-editing')) return;
        e.preventDefault();
        const prev = stickers.map((x) => ({ ...x }));
        st.s = clampScale((st.s || 1) * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
        el.style.setProperty('--s', st.s);
        clearTimeout(el._wheelT);
        if (!el._wheelPrev) el._wheelPrev = prev;
        el._wheelT = setTimeout(() => { remember({ t: 'stickers', prev: el._wheelPrev }); el._wheelPrev = null; save(); }, 400);
      }, { passive: false });
      layer.appendChild(el);
    });
  }

  const clampScale = (v) => Math.min(3, Math.max(0.5, v));

  /* One finger moves a placed sticker; a second finger (anywhere) pinches it to resize.
     Dropping it on the panel or the bar removes it. */
  let gesture = null;
  function startGesture(e, el, i) {
    if (!document.body.classList.contains('is-editing')) return;
    e.preventDefault(); e.stopPropagation();
    if (gesture) return;
    const st = stickers[i];
    gesture = {
      el, st, prev: stickers.map((x) => ({ ...x })),
      pts: new Map([[e.pointerId, [e.clientX, e.clientY]]]),
      startX: st.x, startY: st.y, startS: st.s || 1,
      anchor: [e.clientX, e.clientY], d0: 0, pinched: false, moved: false,
    };
    el.classList.add('is-dragging');
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  // Second finger: claimed for the pinch before the canvas can start drawing with it
  document.addEventListener('pointerdown', (e) => {
    if (!gesture || gesture.pts.has(e.pointerId) || gesture.pts.size >= 2) return;
    e.preventDefault(); e.stopPropagation();
    gesture.pts.set(e.pointerId, [e.clientX, e.clientY]);
    const [a, b] = [...gesture.pts.values()];
    gesture.d0 = dist(a, b); gesture.anchor = mid(a, b);
    gesture.startX = gesture.st.x; gesture.startY = gesture.st.y; gesture.startS = gesture.st.s || 1;
    gesture.pinched = true;
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (!gesture || !gesture.pts.has(e.pointerId)) return;
    e.preventDefault();
    gesture.pts.set(e.pointerId, [e.clientX, e.clientY]);
    const z = (layer.getBoundingClientRect().width / layer.offsetWidth) || 1;
    const P = [...gesture.pts.values()];
    const c = P.length === 2 ? mid(P[0], P[1]) : P[0];
    const st = gesture.st;
    st.x = Math.round(gesture.startX + (c[0] - gesture.anchor[0]) / z);
    st.y = Math.round(gesture.startY + (c[1] - gesture.anchor[1]) / z);
    if (P.length === 2 && gesture.d0 > 0) st.s = Math.round(clampScale(gesture.startS * dist(P[0], P[1]) / gesture.d0) * 100) / 100;
    gesture.moved = true;
    gesture.el.style.left = st.x + 'px'; gesture.el.style.top = st.y + 'px';
    gesture.el.style.setProperty('--s', st.s || 1);
  }, { passive: false, capture: true });
  const endGesture = (e) => {
    if (!gesture || !gesture.pts.has(e.pointerId)) return;
    e.stopPropagation();
    gesture.pts.delete(e.pointerId);
    if (gesture.pts.size === 1) {                    // pinch → back to one-finger move
      const [p] = [...gesture.pts.values()];
      gesture.anchor = p; gesture.startX = gesture.st.x; gesture.startY = gesture.st.y;
      return;
    }
    if (gesture.pts.size) return;
    const g = gesture; gesture = null;
    g.el.classList.remove('is-dragging');
    const overUI = [...document.querySelectorAll('.topbar > *')]
      .some((el) => el.offsetParent !== null && local(el, e.clientX, e.clientY).inside);
    const onScore = local(layer, e.clientX, e.clientY).inside;
    if (!g.pinched && (overUI || !onScore)) {        // dragged back to the panel / off the music
      stickers.splice(stickers.indexOf(g.st), 1);
    } else if (!g.moved) {
      return;                                         // just a tap — nothing changed
    }
    remember({ t: 'stickers', prev: g.prev });
    save(); renderStickers();
  };
  document.addEventListener('pointerup', endGesture, true);
  document.addEventListener('pointercancel', endGesture, true);

  function makeGhost(kind) {
    const z = Z;
    const g = document.createElement('div');
    g.className = 'sticker-ghost';
    g.style.fontSize = (30 * z) + 'px';
    g.innerHTML = stickerContent(kind);
    const img = g.querySelector('img');
    if (img) { img.style.width = img.style.height = (52 * z) + 'px'; }
    document.body.appendChild(g);
    return g;
  }

  function startDrag(e, kind, index) {
    if (!document.body.classList.contains('is-editing')) return;
    e.preventDefault(); e.stopPropagation();
    const src = e.currentTarget;
    src.setPointerCapture(e.pointerId);
    const ghost = makeGhost(kind);
    if (index != null) src.style.visibility = 'hidden';
    const move = (ev) => { ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; };
    move(e);
    const up = (ev) => {
      src.removeEventListener('pointermove', move);
      src.removeEventListener('pointerup', up);
      src.removeEventListener('pointercancel', up);
      ghost.remove();
      const p = local(layer, ev.clientX, ev.clientY);
      // Dropping on the bar or the edit panel means "not on the music"
      const overUI = [...document.querySelectorAll('.topbar > *')]
        .some((el) => el.offsetParent !== null && local(el, ev.clientX, ev.clientY).inside);
      const keep = p.inside && !overUI && ev.type === 'pointerup';
      if (index != null || keep) remember({ t: 'stickers', prev: stickers.map((x) => ({ ...x })) });
      if (index != null) {
        if (keep) { stickers[index].x = Math.round(p.x); stickers[index].y = Math.round(p.y); }
        else stickers.splice(index, 1);          // dropped back on the panel / off the score: remove
      } else if (keep) {
        stickers.push({ kind, x: Math.round(p.x), y: Math.round(p.y) });
      }
      saveStickers(); renderStickers();
    };
    src.addEventListener('pointermove', move);
    src.addEventListener('pointerup', up);
    src.addEventListener('pointercancel', up);
  }
  tools.querySelectorAll('[data-sticker]').forEach((b) => {
    b.addEventListener('pointerdown', (e) => startDrag(e, b.dataset.sticker, null));
  });
  renderStickers();

  /* ---------- Score + counter playback (kept in sync) ---------- */
  const score = $('scoreVideo'), counter = $('counterVideo'), playBtn = $('playBtn');

  function setPlaying(on) {
    document.body.classList.toggle('is-playing', on);
    if (on) document.body.classList.add('has-started');
    playBtn.setAttribute('aria-label', on ? 'Double-tap to pause' : 'Double-tap to play');
  }
  function togglePlay() {
    if (score.paused) {
      score.play().catch(() => {});
      counter.currentTime = score.currentTime;
      counter.play().catch(() => {});
    } else {
      score.pause();
      counter.pause();
    }
  }
  // Double-tap on the score: pause / play. (Detected by hand — iPad Safari has no reliable dblclick for touch.)
  let lastTap = { t: 0, x: 0, y: 0 };
  // Start: one tap on the oval begins the music the first time
  $('startBtn').addEventListener('pointerup', (e) => {
    if (document.body.classList.contains('has-started')) return;
    e.stopPropagation();
    togglePlay();
  });
  playBtn.addEventListener('pointerup', (e) => {
    const now = e.timeStamp;
    const near = Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 60;
    if (now - lastTap.t < 380 && near) { togglePlay(); lastTap.t = 0; }
    else lastTap = { t: now, x: e.clientX, y: e.clientY };
  });
  playBtn.addEventListener('keydown', (e) => {          // keyboard: Enter / Space
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePlay(); }
  });
  score.addEventListener('play', () => setPlaying(true));
  score.addEventListener('pause', () => { counter.pause(); setPlaying(false); });
  score.addEventListener('ended', () => {
    counter.pause(); setPlaying(false);
    score.currentTime = 0; counter.currentTime = 0;
  });
  score.addEventListener('seeked', () => { counter.currentTime = score.currentTime; });
  // Correct drift between the two videos
  score.addEventListener('timeupdate', () => {
    if (!score.paused && Math.abs(counter.currentTime - score.currentTime) > 0.15) {
      counter.currentTime = score.currentTime;
    }
  });

  /* ---------- Timeline while paused: drag, or step 5 s back / forward ---------- */
  const seek = $('seek'), seekTrack = $('seekTrack'), seekKnob = $('seekKnob'),
        seekFill = $('seekFill'), seekTime = $('seekTime');
  const fmt = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  function showSeek() {
    const started = document.body.classList.contains('has-started');
    seek.hidden = !(started && score.paused);
    updateSeek();
  }
  function updateSeek() {
    const d = score.duration || 335, t = score.currentTime;
    const f = Math.min(1, Math.max(0, t / d));
    seekKnob.style.left = (f * 100) + '%';
    seekFill.style.width = (f * 100) + '%';
    seekTime.textContent = fmt(t) + ' / ' + fmt(d);
    seekTrack.setAttribute('aria-valuenow', String(Math.round(t)));
  }
  function seekTo(t) {
    const d = score.duration || 335;
    t = Math.min(d - 0.05, Math.max(0, t));
    score.currentTime = t;
    counter.currentTime = t;
    updateSeek();
  }
  function seekFromX(clientX) {
    const r = seekTrack.getBoundingClientRect();
    seekTo(((clientX - r.left) / r.width) * (score.duration || 335));
  }
  seekTrack.addEventListener('pointerdown', (e) => { seekTrack.setPointerCapture(e.pointerId); seekFromX(e.clientX); });
  seekTrack.addEventListener('pointermove', (e) => { if (seekTrack.hasPointerCapture(e.pointerId)) seekFromX(e.clientX); });
  seekTrack.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -5, ArrowRight: 5 }[e.key];
    if (step) { e.preventDefault(); seekTo(score.currentTime + step); }
  });
  [['seekBack', -5], ['seekFwd', 5]].forEach(([id, d]) => {
    const b = $(id);
    b.addEventListener('pointerdown', () => b.classList.add('is-pressed'));
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) =>
      b.addEventListener(t, () => setTimeout(() => b.classList.remove('is-pressed'), 140)));
    b.addEventListener('click', () => seekTo(score.currentTime + d));
  });
  score.addEventListener('play', showSeek);
  score.addEventListener('pause', showSeek);
  score.addEventListener('seeked', updateSeek);
  score.addEventListener('loadedmetadata', updateSeek);

  /* Counter stays empty until the first beat of bar 1 (music starts at 1.6s) */
  const FIRST_BEAT = 1.6;
  function updateCounterVisibility() {
    counter.style.visibility = score.currentTime >= FIRST_BEAT ? 'visible' : 'hidden';
  }
  (function tick() { updateCounterVisibility(); requestAnimationFrame(tick); })();

  /* ---------- No zooming the page ---------- */
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((t) =>
    document.addEventListener(t, (e) => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  // double-tap zoom is switched off in CSS (touch-action), so quick repeated taps on undo still work

  /* ---------- Start-up: loading (Q) → choose your wind → player ---------- */
  const SVGNS = 'http://www.w3.org/2000/svg';
  const D = window.Q_SCREENS;
  const PICK = 'q.instrument', REMEMBER = 'q.remember';
  const loadScreen = $('loadScreen'), chooseScreen = $('chooseScreen');
  const field = $('chooseField'), nextBtn = $('nextBtn'), rememberBtn = $('rememberBtn');
  let chosen = null;
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} },
    del: (k) => { try { localStorage.removeItem(k); } catch (e) {} },
  };
  const ellipse = (cx, cy, rx, ry, rot) => {
    const e = document.createElementNS(SVGNS, 'ellipse');
    e.setAttribute('cx', cx); e.setAttribute('cy', cy); e.setAttribute('rx', rx); e.setAttribute('ry', ry);
    if (rot) e.setAttribute('transform', 'rotate(' + rot + ' ' + cx + ' ' + cy + ')');
    return e;
  };

  // Loading: the Q, oval by oval (top row, around, then the tail) — quick, with a short hold at the end
  const Q_STEP = 18, Q_POP = 160, Q_HOLD = 700;   // build ≈ 0.5 s, then the full logo holds
  const qMark = $('qMark');
  D.q.forEach(([cx, cy, rx, ry, rot], i) => {
    const wrap = document.createElementNS(SVGNS, 'g');          // animated wrapper; the oval keeps its tilt
    wrap.appendChild(ellipse(cx.toFixed(1), cy.toFixed(1), rx.toFixed(1), ry.toFixed(1), rot));
    wrap.style.animationDelay = (i * Q_STEP) + 'ms';
    qMark.appendChild(wrap);
  });

  // Choose your wind: panels first, then all icons on top (an icon may reach past its panel, as in Figma)
  const order = ['flute', 'saxophone', 'bassoon', 'clarinet', 'oboe'];
  const panelLayer = document.createElementNS(SVGNS, 'g'), iconLayer = document.createElementNS(SVGNS, 'g');
  field.appendChild(panelLayer); field.appendChild(iconLayer);
  order.forEach((name) => {
    const poly = document.createElementNS(SVGNS, 'polygon');
    poly.setAttribute('points', D.panels[name].map((p) => p.join(',')).join(' '));
    poly.setAttribute('class', 'panel');
    poly.dataset.instrument = name;
    poly.setAttribute('tabindex', '0');
    poly.setAttribute('role', 'radio');
    poly.setAttribute('aria-checked', 'false');
    poly.setAttribute('aria-label', name);
    const pick = () => select(name);
    poly.addEventListener('click', pick);
    poly.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    panelLayer.appendChild(poly);
    const ic = D.icons[name], icon = document.createElementNS(SVGNS, 'g');
    icon.setAttribute('class', 'icon');
    icon.dataset.instrument = name;
    icon.setAttribute('transform', 'translate(' + ic.box[0] + ' ' + ic.box[1] + ')');
    let minY = 1e9, minX = 1e9, maxX = -1e9;
    ic.ovals.split(';').forEach((o) => {
      const [x, y, a, b, r] = o.split(',');
      const dot = document.createElementNS(SVGNS, 'g');               // wrapper, animated by the fly-in
      dot.appendChild(ellipse(x, y, a, b, +r));
      dot.dataset.ax = ic.box[0] + +x;                                // final position in the frame
      icon.appendChild(dot);
      minY = Math.min(minY, +y - 3); minX = Math.min(minX, +x); maxX = Math.max(maxX, +x);
    });
    iconLayer.appendChild(icon);
    // the instrument's name (Figma text box), shown only when it is selected
    const nm = D.names[name], label = document.createElementNS(SVGNS, 'text');
    label.setAttribute('class', 'name');
    label.dataset.instrument = name;
    label.setAttribute('x', (nm.box[0] + nm.box[2] / 2).toFixed(1));
    label.setAttribute('y', (nm.box[1] + 37 / 2).toFixed(1));
    label.textContent = nm.text;
    iconLayer.appendChild(label);
  });
  const lines = document.createElementNS(SVGNS, 'path');
  lines.setAttribute('d', D.lines); lines.setAttribute('class', 'lines');
  lines.setAttribute('pathLength', '1000');                         // for the draw-in
  field.appendChild(lines);

  function select(name) {
    chosen = name;
    field.querySelectorAll('[data-instrument]').forEach((el) => {
      const on = el.dataset.instrument === name;
      el.classList.toggle('is-selected', on);
      if (el.classList.contains('panel')) el.setAttribute('aria-checked', String(on));
    });
    nextBtn.disabled = false;
  }
  rememberBtn.addEventListener('click', () => {
    const on = rememberBtn.getAttribute('aria-checked') !== 'true';
    rememberBtn.setAttribute('aria-checked', String(on));
  });

  function leave(el, then) {
    el.classList.add('is-leaving');
    setTimeout(() => { el.hidden = true; el.classList.remove('is-leaving'); if (then) then(); }, 300);
  }
  function openPlayer() { screensEl.classList.add('is-done'); }
  // Entrance: every dot flies in from the left or right edge of the screen to its place
  // Entrance: 1) the dots fly in from the left/right edges onto an empty screen,
  //           2) once the last one has landed, the "buttons" appear around them:
  //              the panel lines draw in, remember me + NEXT fade in, and tapping is enabled.
  function flyIn() {
    chooseScreen.classList.add('is-entering');
    chooseScreen.classList.remove('is-ready');
    const dots = field.querySelectorAll('.icon > g');
    let longest = 0;
    if (Element.prototype.animate) {
      dots.forEach((dot) => {
        const ax = +dot.dataset.ax;
        const fromLeft = Math.random() < (ax < 417 ? 0.75 : 0.25);     // mostly from the nearer side
        const dx = fromLeft ? -(ax + 20 + Math.random() * 160) : (834 - ax) + 20 + Math.random() * 160;
        const dy = (Math.random() - 0.5) * 260;
        const duration = 750 + Math.random() * 350, delay = Math.random() * 300;
        longest = Math.max(longest, duration + delay);
        dot.animate(
          [{ transform: 'translate(' + dx + 'px,' + dy + 'px)', opacity: 0 }, { offset: 0.25, opacity: 1 }, { transform: 'translate(0,0)', opacity: 1 }],
          { duration, delay, easing: 'cubic-bezier(.16,.84,.3,1)', fill: 'backwards' }
        );
      });
    }
    clearTimeout(flyIn.t);
    flyIn.t = setTimeout(() => {                                     // all dots have landed
      chooseScreen.classList.remove('is-entering');
      chooseScreen.classList.add('is-ready');
    }, longest + 60);
  }
  function showChoose() {
    screensEl.classList.remove('is-done');
    loadScreen.hidden = true;
    chooseScreen.hidden = false;
    flyIn();
    // arrive with nothing pressed: no instrument chosen, "remember me" unticked, NEXT inactive
    chosen = null;
    field.querySelectorAll('[data-instrument]').forEach((el) => {
      el.classList.remove('is-selected');
      if (el.classList.contains('panel')) el.setAttribute('aria-checked', 'false');
    });
    rememberBtn.setAttribute('aria-checked', 'false');
    nextBtn.disabled = true;
  }
  nextBtn.addEventListener('click', () => {
    if (!chosen) return;
    store.set(PICK, chosen);
    if (rememberBtn.getAttribute('aria-checked') === 'true') store.set(REMEMBER, '1'); else store.del(REMEMBER);
    leave(chooseScreen, openPlayer);
  });
  $('changeInstrument').addEventListener('click', () => {
    openDrawer(false);
    store.del(REMEMBER);
    showChoose();
  });

  // Run the loading screen, then go on (tap to skip)
  let loadDone = false;
  function afterLoad() {
    if (loadDone) return; loadDone = true;
    const remembered = store.get(REMEMBER) === '1' && D.panels[store.get(PICK)];
    leave(loadScreen, remembered ? openPlayer : () => { showChoose(); });
  }
  // start once the page (and its font) is ready, so the animation is seen from its first oval
  // Loading: play the Q_dots_to_serif video (fast cut, ends on the serif Q) and move on when it ends.
  // If it can't play (e.g. the browser blocks it), fall back to the Q of dots built from ovals.
  const qVideo = $('qVideo');
  function startDots() {
    if (qMark.classList.contains('is-playing')) return;
    qVideo.hidden = true; qMark.removeAttribute('hidden');   // (SVG: use the attribute)
    const last = qMark.lastElementChild;
    let held = false;
    const hold = () => { if (held) return; held = true; qMark.classList.add('is-complete'); setTimeout(afterLoad, Q_HOLD); };
    last.addEventListener('animationend', hold, { once: true });
    setTimeout(hold, (D.q.length - 1) * Q_STEP + Q_POP + 2500);
    requestAnimationFrame(() => qMark.classList.add('is-playing'));
  }
  // The intro video is a seamless loop: dots → serif Q (hold) → back to dots.
  // Each time it reaches the serif Q we check if the page has finished loading:
  // loaded → stop on the Q and move on; not yet → keep looping.
  const SERIF_FROM = 2.20, SERIF_TO = 2.65;            // the hold on the serif Q (seconds)
  let pageReady = false;
  const markReady = () => { pageReady = true; };
  const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  if (document.readyState === 'complete') fontsReady.then(markReady);
  else window.addEventListener('load', () => fontsReady.then(markReady), { once: true });
  qVideo.loop = true;
  qVideo.addEventListener('error', startDots);
  let videoStarted = false;
  qVideo.addEventListener('playing', () => { videoStarted = true; });
  (function watch() {
    if (loadDone) return;
    const t = qVideo.currentTime;
    if (pageReady && t >= SERIF_FROM && t <= SERIF_TO) {
      qVideo.pause();
      setTimeout(afterLoad, Math.max(0, (SERIF_TO - t) * 1000) + 150);   // finish the hold, then go
      return;
    }
    requestAnimationFrame(watch);
  })();
  const p = qVideo.play();
  if (p && p.catch) p.catch(startDots);
  setTimeout(() => { if (!videoStarted && !loadDone) startDots(); }, 2500);   // never stuck on a blank screen
  loadScreen.addEventListener('click', () => { qMark.classList.add('is-complete'); try { qVideo.pause(); } catch (e) {} afterLoad(); });

  /* ---------- Init ---------- */
  score.addEventListener('loadedmetadata', fit);
  fit();
})();
