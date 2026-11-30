(() => {
  const DESIGN_W = 834;
  const $ = (id) => document.getElementById(id);
  const stage = $('stage');

  /* ---------- Fit the 834px design to any screen width ---------- */
  function fit() {
    const s = Math.min(window.innerWidth / DESIGN_W, 2);
    stage.style.zoom = s;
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
  };
  $('showBarBtn').onclick = () => {
    document.body.classList.remove('bar-hidden');
    $('showBarBtn').hidden = true;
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
  const undoBtn = $('undoBtn'), toast = $('toast');
  let toastTimer = null;
  function showToast(text) {
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 1200);
  }
  function remember(op) { ops.push(op); }
  undoBtn.addEventListener('pointerdown', () => undoBtn.classList.add('is-pressed'));
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) =>
    undoBtn.addEventListener(t, () => setTimeout(() => undoBtn.classList.remove('is-pressed'), 120)));
  undoBtn.onclick = () => {
    const op = ops.pop();
    if (!op) { showToast('nothing to undo'); return; }
    if (op.t === 'stroke') { strokes.pop(); redraw(); }
    else if (op.t === 'stickers') { stickers = op.prev; renderStickers(); }
    save();
    showToast('undone');
  };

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
      ? '<img src="assets/glasses.svg" alt="glasses" draggable="false">'
      : '<span>' + (kind === 'L' ? 'L' : 'R') + '</span>';
  }
  function renderStickers() {
    layer.innerHTML = '';
    stickers.forEach((st, i) => {
      const el = document.createElement('div');
      el.className = 'sticker';
      el.style.left = st.x + 'px'; el.style.top = st.y + 'px';
      el.innerHTML = stickerContent(st.kind);
      el.dataset.i = i;
      el.addEventListener('pointerdown', (e) => startDrag(e, st.kind, i));
      layer.appendChild(el);
    });
  }

  function makeGhost(kind) {
    const z = parseFloat(stage.style.zoom) || 1;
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
    playBtn.setAttribute('aria-label', on ? 'Pause' : 'Play');
  }
  playBtn.onclick = () => {
    if (score.paused) {
      score.play().catch(() => {});
      counter.currentTime = score.currentTime;
      counter.play().catch(() => {});
    } else {
      score.pause();
      counter.pause();
    }
  };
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

  /* Counter stays empty until the first beat of bar 1 (music starts at 1.6s) */
  const FIRST_BEAT = 1.6;
  function updateCounterVisibility() {
    counter.style.visibility = score.currentTime >= FIRST_BEAT ? 'visible' : 'hidden';
  }
  (function tick() { updateCounterVisibility(); requestAnimationFrame(tick); })();

  /* ---------- Init ---------- */
  score.addEventListener('loadedmetadata', fit);
  fit();
})();
