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
    // The page's own width/height (the layout viewport). Unlike innerWidth/innerHeight, these don't
    // shrink when Safari zooms the page — so a zoom can never make the design re-scale itself bigger.
    const de = document.documentElement;
    const W = de.clientWidth || window.innerWidth, H = de.clientHeight || window.innerHeight;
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
    // Start-up screens: when Safari's bars leave less than the full 1194 px frame visible,
    // the screens end at the visible bottom and their content moves up by the missing height
    // (the lower part fully, the title and the Q by half), so nothing is cut off at the bottom.
    const vis = Math.min(DESIGN_H, H / Z), lift = Math.min(400, DESIGN_H - vis);
    screensEl.style.setProperty('--vis', Math.max(vis, H / Z) + 'px');   // always fills the window
    screensEl.style.setProperty('--lift', lift + 'px');
    sizer.style.height = (stage.offsetHeight * Z) + 'px';
    resizeInk();
  }
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', () => setTimeout(fit, 200));

  /* ---------- Library drawer ---------- */
  const drawer = $('drawer'), scrim = $('scrim');
  function openDrawer(open) {
    drawer.classList.toggle('is-open', open);
    if (!open && typeof setSearch === 'function' && !$('searchRow').hidden) setSearch(false);
    drawer.setAttribute('aria-hidden', String(!open));
    scrim.hidden = !open;
  }
  $('libraryBtn').onclick = () => openDrawer(true);

  /* "Search piece": a search field opens in place of the current piece; typing narrows the list */
  const searchRow = $('searchRow'), searchInput = $('searchInput'), searchBtn = $('searchPiece');
  const currentRow = document.querySelector('.drawer__list li.is-current');
  const pieceRows = () => [...document.querySelectorAll('.drawer__list li:not(.drawer__search)')];
  function setSearch(on) {
    if (on) searchRow.style.height = currentRow.offsetHeight + 'px';   // the black bar fills the current piece's tab exactly
    searchRow.hidden = !on; currentRow.hidden = on;
    searchBtn.setAttribute('aria-expanded', String(on));
    searchInput.value = ''; filterPieces();
    if (on) searchInput.focus({ preventScroll: true }); else searchInput.blur();
  }
  function filterPieces() {
    const q = searchInput.value.trim().toLowerCase();
    pieceRows().forEach((li) => {
      if (li === currentRow && !searchRow.hidden) return;
      li.hidden = !!q && !li.textContent.replace(/\s+/g, ' ').toLowerCase().includes(q);
    });
  }
  searchBtn.addEventListener('click', () => setSearch(searchRow.hidden));
  // The iPad keyboard covers the bottom of the screen, where the search field is:
  // while it's up, the drawer's bottom edge sits on top of the keyboard instead.
  function aboveKeyboard() {
    const vv = window.visualViewport;
    if (!vv) return;
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    drawer.style.paddingBottom = kb > 80 ? (kb / Z) + 'px' : '';
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', aboveKeyboard);
    window.visualViewport.addEventListener('scroll', aboveKeyboard);
  }
  searchInput.addEventListener('focus', () => setTimeout(aboveKeyboard, 350));
  searchInput.addEventListener('blur', () => setTimeout(aboveKeyboard, 350));
  searchInput.addEventListener('input', filterPieces);
  searchInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') setSearch(false); });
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
  const PREFS = 'q.pen.prefs.v5';
  const canvas = $('ink'), ctx = canvas.getContext('2d');
  const live = $('inkLive'), lctx = live.getContext('2d');   // stroke in progress
  const editBtn = $('editBtn'), tools = $('tools');
  const RATIO = 2;
  // One pen: its colour (colour strip), opacity (grey strip) and stroke size (black wedge) are chosen in the panel.
  let brush = 'pen', colourT = 0.258, color = '#ff0206', opT = 0.512, opac = 1, sizeT = 0.084, eraseT = 0;   // opT: the o's place on the grey strip (Figma: y 324)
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
    if (pr.brush === 'erase') brush = 'erase';
    if (typeof pr.t === 'number') colourT = pr.t;
    if (typeof pr.ot === 'number') opT = pr.ot;
    if (typeof pr.s === 'number') sizeT = pr.s;
    if (typeof pr.e === 'number') eraseT = pr.e;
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

  function remember(op) { ops.push(op); }

  function savePrefs() {
    try { localStorage.setItem(PREFS, JSON.stringify({ brush, t: colourT, ot: opT, s: sizeT, e: eraseT })); } catch (e) {}
  }

  /* Colour strip (Figma "Rectangle 5" 23:1743): top white → red → yellow → green → cyan → black.
     The oval shows the colour under its centre; drag it (or tap the strip) to choose. */
  const STOPS = [[0, [255, 255, 255]], [0.26, [255, 0, 4]], [0.466, [255, 253, 133]], [0.644, [196, 254, 181]],
    [0.812, [187, 249, 255]], [0.906, [0, 0, 0]], [1, [0, 0, 0]]];
  function colourAt(t) {
    for (let i = 1; i < STOPS.length; i++) {
      if (t <= STOPS[i][0]) {
        const [t0, a] = STOPS[i - 1], [t1, b] = STOPS[i], f = (t - t0) / (t1 - t0);
        return '#' + a.map((v, j) => Math.round(v + (b[j] - v) * f).toString(16).padStart(2, '0')).join('');
      }
    }
    return '#000000';
  }
  const strip = $('colours'), knob = $('colourKnob');
  const KNOB_PAD = 11.5;                           // the oval stays inside the strip
  const opStrip = $('opacity'), sizeEl = $('size'), sizeKnob = $('sizeKnob');
  const eraseEl = $('eraseSize'), eraseKnob = $('eraseKnob');
  const ERASE_X0 = 21, ERASE_X1 = 214;           // eraser o centre range inside the 239px wedge box
  // Stroke size wedge: the oval slides from the tip (thin) to the pen (thick)
  const SIZE_X0 = 38.5, SIZE_X1 = 240.5;           // oval centre range inside the 260px wedge box
  const penWidth = () => 1.2 + sizeT * 18;       // px on the score
  const opacityAt = (t) => 0.1 + 0.9 * Math.min(1, t / 0.5);     // t from the top; solid on the lower half
  const DOT_PAD = 11.5;                          // the opacity dot stays inside its strip   // grey strip: bottom solid, top faint
  function syncTools() {
    opac = Math.round(opacityAt(opT) * 100) / 100;
    tools.querySelectorAll('[data-brush]').forEach((x) => {
      const on = x.dataset.brush === brush;
      x.classList.toggle('is-active', on); x.setAttribute('aria-checked', String(on));
    });
    color = colourAt(colourT);
    knob.style.top = 'calc(' + KNOB_PAD + 'px + ' + colourT + ' * (100% - ' + 2 * KNOB_PAD + 'px))';
    knob.style.setProperty('--c', color);
    knob.style.setProperty('--o', String(opac));
    strip.setAttribute('aria-valuenow', String(Math.round(colourT * 100)));
    opStrip.setAttribute('aria-valuenow', String(Math.round(opac * 100)));
    // The grey o sits on its wedge and grows with the size: 23 × 30 at the tip → 35 × 52 at the tool
    const place = (el, t, x0, x1, cy, h0) => {
      const kx = x0 + t * (x1 - x0);
      el.style.left = kx.toFixed(1) + 'px'; el.style.top = cy.toFixed(1) + 'px';
      el.style.width = (23 + t * 12).toFixed(1) + 'px'; el.style.height = (h0 + t * (52 - h0)).toFixed(1) + 'px';
    };
    place(sizeKnob, sizeT, SIZE_X0, SIZE_X1, 31.5, 30);
    place(eraseKnob, eraseT, ERASE_X0, ERASE_X1, 29.8, 34);       // Figma: 23 × 34 at the square tip
    eraseEl.setAttribute('aria-valuenow', String(Math.round(eraseT * 100)));
    eraseEl.hidden = !(document.body.classList.contains('is-editing') && brush === 'erase');
    // Opacity dot (Figma Ellipse 25): where the current opacity sits on the grey strip
    $('opacityDot').style.top = 'calc(' + DOT_PAD + 'px + ' + opT.toFixed(3) + ' * (100% - ' + 2 * DOT_PAD + 'px))';
    sizeEl.setAttribute('aria-valuenow', String(Math.round(sizeT * 100)));
    sizeEl.hidden = !(document.body.classList.contains('is-editing') && brush === 'pen');
    document.body.classList.toggle('is-erasing', brush === 'erase');
  }

  editBtn.onclick = () => {
    const on = editBtn.getAttribute('aria-pressed') !== 'true';
    editBtn.setAttribute('aria-pressed', String(on));
    document.body.classList.toggle('is-editing', on);
    tools.hidden = !on;
    syncTools();
  };
  tools.querySelectorAll('[data-brush]').forEach((b) => {
    b.onclick = () => { brush = b.dataset.brush; savePrefs(); syncTools(); };
  });
  function setColourFromY(clientY) {
    const r = strip.getBoundingClientRect(), k = r.height / strip.offsetHeight, pad = KNOB_PAD * k;
    colourT = Math.min(1, Math.max(0, (clientY - r.top - pad) / (r.height - 2 * pad)));
    if (brush === 'erase') brush = 'pen';          // picking a colour means drawing again
    syncTools();
  }
  strip.addEventListener('pointerdown', (e) => { strip.setPointerCapture(e.pointerId); setColourFromY(e.clientY); });
  strip.addEventListener('pointermove', (e) => { if (strip.hasPointerCapture(e.pointerId)) setColourFromY(e.clientY); });
  strip.addEventListener('pointerup', savePrefs);
  // Opacity (grey strip): tap or drag
  function setOpacityFromY(clientY) {
    const r = opStrip.getBoundingClientRect();
    const pad = DOT_PAD * r.height / opStrip.offsetHeight;
    opT = Math.min(1, Math.max(0, (clientY - r.top - pad) / (r.height - 2 * pad)));
    if (brush === 'erase') brush = 'pen';
    syncTools();
  }
  opStrip.addEventListener('pointerdown', (e) => { opStrip.setPointerCapture(e.pointerId); setOpacityFromY(e.clientY); });
  opStrip.addEventListener('pointermove', (e) => { if (opStrip.hasPointerCapture(e.pointerId)) setOpacityFromY(e.clientY); });
  opStrip.addEventListener('pointerup', savePrefs);
  // Stroke size (black wedge): tap or slide along it
  function setSizeFromX(clientX) {
    const r = sizeEl.getBoundingClientRect(), x = (clientX - r.left) * (sizeEl.offsetWidth / r.width);
    sizeT = Math.round(Math.min(1, Math.max(0, (x - SIZE_X0) / (SIZE_X1 - SIZE_X0))) * 100) / 100;
    syncTools();
  }
  sizeEl.addEventListener('pointerdown', (e) => { sizeEl.setPointerCapture(e.pointerId); setSizeFromX(e.clientX); });
  sizeEl.addEventListener('pointermove', (e) => { if (sizeEl.hasPointerCapture(e.pointerId)) setSizeFromX(e.clientX); });
  sizeEl.addEventListener('pointerup', savePrefs);
  function setEraseFromX(clientX) {
    const r = eraseEl.getBoundingClientRect(), x = (clientX - r.left) * (eraseEl.offsetWidth / r.width);
    eraseT = Math.round(Math.min(1, Math.max(0, (x - ERASE_X0) / (ERASE_X1 - ERASE_X0))) * 100) / 100;
    syncTools();
  }
  eraseEl.addEventListener('pointerdown', (e) => { eraseEl.setPointerCapture(e.pointerId); setEraseFromX(e.clientX); });
  eraseEl.addEventListener('pointermove', (e) => { if (eraseEl.hasPointerCapture(e.pointerId)) setEraseFromX(e.clientX); });
  eraseEl.addEventListener('pointerup', savePrefs);
  sizeEl.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 0.05, ArrowLeft: -0.05 }[e.key];
    if (!step) return;
    e.preventDefault(); sizeT = Math.min(1, Math.max(0, sizeT + step)); savePrefs(); syncTools();
  });
  strip.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 0.05, ArrowUp: -0.05 }[e.key];
    if (!step) return;
    e.preventDefault();
    colourT = Math.min(1, Math.max(0, Math.round((colourT + step) * 100) / 100));
    savePrefs(); syncTools();
  });
  syncTools();

  /* Eraser: wipe over a drawing to remove it (whole strokes, like lifting off a pencil line) */
  function eraseAt(x, y) {
    const ERASE_R = 8 + eraseT * 32;               // eraser size from its wedge
    let hit = false;
    for (let i = strokes.length - 1; i >= 0; i--) {
      const P = strokes[i].p;
      for (let j = 0; j < P.length; j++) {
        const a = P[Math.max(0, j - 1)], b = P[j];
        // distance from (x,y) to segment a–b
        const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
        const t = L2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)) : 0;
        const d = Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y);
        if (d <= ERASE_R + b[2] / 2) { remember({ t: 'erase', st: strokes[i], i }); strokes.splice(i, 1); hit = true; break; }
      }
    }
    for (let i = stickers.length - 1; i >= 0; i--) {       // and the glasses / L / R / fork stickers
      const st = stickers[i], r = 24 * (st.s || 1) + ERASE_R;
      if (Math.hypot(st.x - x, st.y - y) <= r) {
        remember({ t: 'stickers', prev: stickers.map((q) => ({ ...q })) });
        stickers.splice(i, 1); renderStickers(); hit = true;
      }
    }
    if (hit) { redraw(); save(); }
  }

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
    const w = penWidth() * (0.75 + pr * 0.5);
    return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, Math.round(w * 10) / 10];
  }

  // Touch mark: a circle the size of the pen stroke (or a square the size of the eraser) under the finger
  const mark = $('touchMark');
  function showMark(e, on) {
    if (!document.body.classList.contains('is-editing')) { mark.classList.remove('is-on'); return; }
    const p = local(canvas, e.clientX, e.clientY);
    const erase = brush === 'erase';
    const d = erase ? 2 * (8 + eraseT * 32) : Math.max(6, penWidth());
    mark.className = 'touch ' + (erase ? 'is-erase' : 'is-pen') + (on ? ' is-on' : '');
    mark.style.width = mark.style.height = d.toFixed(1) + 'px';
    mark.style.left = (canvas.offsetLeft + p.x) + 'px';
    mark.style.top = (canvas.offsetTop + p.y) + 'px';
    mark.style.setProperty('--c', color);
    mark.style.opacity = on && !erase ? String(Math.max(0.35, opac)) : '';
  }
  canvas.addEventListener('pointerdown', (e) => showMark(e, true));
  canvas.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse' || e.pointerType === 'pen') showMark(e, true); });
  const hideMark = () => { mark.classList.remove('is-on'); mark.style.opacity = ''; };
  canvas.addEventListener('pointerup', (e) => { if (e.pointerType === 'touch') hideMark(); });
  canvas.addEventListener('pointercancel', hideMark);
  canvas.addEventListener('pointerleave', hideMark);

  let erasing = false;
  canvas.addEventListener('pointerdown', (e) => {
    if (!document.body.classList.contains('is-editing')) return;
    if (brush === 'erase') {
      erasing = true; canvas.setPointerCapture(e.pointerId);
      const p = local(canvas, e.clientX, e.clientY); eraseAt(p.x, p.y);
      return;
    }
    const opacity = opac;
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
    if (erasing) { const p = local(canvas, e.clientX, e.clientY); eraseAt(p.x, p.y); return; }
    if (!drawing) return;
    const p = pt(e);
    segment(lctx, last, p, p[2]);
    current.p.push(p);
    last = p;
  });
  const end = () => {
    erasing = false;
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
    // the same Figma glyphs as in the panel
    const k = ['glasses', 'L', 'R', 'fork'].includes(kind) ? kind : 'R';
    return '<img src="assets/icons/' + k + '.svg" alt="' + k + '" draggable="false">';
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
    const overUI = [...document.querySelectorAll('.topbar > *:not(.tools), .tools .cell')]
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
    if (img) { img.style.width = img.style.height = (72 * z) + 'px'; }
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
      const overUI = [...document.querySelectorAll('.topbar > *:not(.tools), .tools .cell')]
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

  /* ---------- Score playback ---------- */
  const score = $('scoreVideo'), playBtn = $('playBtn');

  function setPlaying(on) {
    document.body.classList.toggle('is-playing', on);
    if (on) document.body.classList.add('has-started');
    playBtn.setAttribute('aria-label', on ? 'Double-tap to pause' : 'Double-tap to play');
  }
  function togglePlay() {
    if (score.paused) {
      score.play().catch(() => {});
    } else {
      score.pause();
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
  score.addEventListener('pause', () => { setPlaying(false); });
  score.addEventListener('ended', () => {
    setPlaying(false);
    score.currentTime = 0;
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

  /* Bar counter: the bar number as text (Brygada, as in Figma), following the score.
     Bar 1 starts at the first beat (1.6 s); BAR_STARTS[i] is when bar i + 2 begins
     (read from the original counter video, frame by frame). Empty before the first beat. */
  const FIRST_BEAT = 1.6;
  const BAR_STARTS = [5.733, 9.833, 13.867, 18.867, 22.267, 26.633, 30.633, 33.933, 38.4, 42.533, 46.067, 50.267, 53.4, 57.067, 59.833, 62.4, 64.733, 66.467, 68.167, 69.867, 71.5, 73.167, 74.8, 76.267, 77.833, 79.433, 81.1, 82.6, 84.433, 86.133, 88.2, 89.933, 91.6, 93.067, 94.667, 96.267, 97.833, 99.5, 101.0, 102.6, 104.2, 105.833, 107.367, 109.1, 110.7, 112.4, 114.0, 115.7, 117.367, 119.033, 120.767, 122.467, 124.433, 126.233, 128.0, 129.733, 131.333, 133.133, 134.933, 136.6, 138.267, 139.8, 141.667, 143.3, 144.833, 146.8, 148.367, 150.367, 152.3, 154.267, 156.167, 157.967, 159.833, 161.633, 163.433, 165.333, 167.233, 169.033, 170.833, 172.6, 174.5, 176.267, 178.1, 179.9, 181.6, 183.267, 184.967, 187.067, 188.867, 190.833, 192.567, 194.4, 196.133, 198.0, 199.667, 201.433, 203.167, 204.9, 207.0, 208.767, 210.533, 212.167, 213.833, 215.533, 217.167, 218.967, 220.667, 222.4, 224.133, 225.667, 227.267, 229.033, 230.633, 232.367, 234.067, 235.667, 237.533, 239.3, 241.067, 242.833, 244.5, 246.9, 248.667, 250.867, 253.067, 255.1, 256.967, 258.933, 263.433, 265.733, 267.933, 270.2, 272.133, 274.0, 276.367, 278.367, 280.533, 282.833, 284.967, 286.6, 288.533, 290.5, 292.367, 294.2, 296.033, 297.8, 299.533, 301.267, 303.033, 304.833, 306.567, 308.1, 309.733, 311.4, 313.033, 314.633, 316.267, 317.933, 319.7, 321.333, 323.033, 324.7, 326.467, 328.033, 329.8, 331.467, 333.333, 335.133];
  const barNo = $('barNo');
  let shownBar = -1;
  function barAt(t) {
    if (t < FIRST_BEAT) return 0;
    let lo = 0, hi = BAR_STARTS.length;                 // count of bar starts <= t
    while (lo < hi) { const m = (lo + hi) >> 1; if (BAR_STARTS[m] <= t) lo = m + 1; else hi = m; }
    return lo + 1;
  }
  (function tick() {
    const n = barAt(score.currentTime);
    if (n !== shownBar) { shownBar = n; barNo.textContent = n ? String(n) : ''; }
    requestAnimationFrame(tick);
  })();

  /* ---------- No zooming the page ---------- */
  // Zooming in is blocked — but if the page is ever zoomed (Safari sometimes does it anyway),
  // pinching back out is allowed, and the page also springs back to normal size by itself.
  const zoomed = () => window.visualViewport && window.visualViewport.scale > 1.01;
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((t) =>
    document.addEventListener(t, (e) => { if (!zoomed()) e.preventDefault(); }, { passive: false }));
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1 && !zoomed() && !e.target.closest('.sticker')) e.preventDefault();
  }, { passive: false });
  const vpMeta = document.querySelector('meta[name="viewport"]');
  const VP = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
  let unzoomTimer = 0;
  function unzoom() {                      // re-applying the viewport makes Safari return to 100%
    if (!zoomed()) return;
    vpMeta.setAttribute('content', VP + ', minimum-scale=1');
    requestAnimationFrame(() => vpMeta.setAttribute('content', VP));
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      clearTimeout(unzoomTimer);
      if (zoomed()) unzoomTimer = setTimeout(unzoom, 700);
    });
  }
  window.addEventListener('pageshow', unzoom);

  /* ---------- Start-up: loading (Q) → choose your wind → player ---------- */
  const SVGNS = 'http://www.w3.org/2000/svg';
  const D = window.Q_SCREENS;
  const PICK = 'q.instrument', REMEMBER = 'q.remember';
  const loadScreen = $('loadScreen'), chooseScreen = $('chooseScreen');
  const field = $('chooseField'), rememberBtn = $('rememberBtn');
  let chosen = null, going = false;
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

  /* Start-up questions: Where do you belong? → Choose your wind (woods / brass) → Choose your wand
     (the instrument) → player. One screen; the arrow shifts it to the next step. */
  const STEPS = D.steps;
  const FINALS = {};                                       // instrument id → its option (part label …)
  Object.values(STEPS).forEach((st) => st.options.forEach((o) => { if (o.final) FINALS[o.id] = o; }));
  const titleEl = field.querySelector('.choose__title');
  let lower = null, step = 'belong';
  const history = [];                                      // the steps behind the current one (for back)
  const backBtn = $('backBtn');

  function buildStep(name) {
    const st = STEPS[name];
    const g0 = document.createElementNS(SVGNS, 'g');
    g0.setAttribute('class', 'choose__lower');
    st.options.forEach((it) => {
      const g = document.createElementNS(SVGNS, 'g');
      g.setAttribute('class', 'inst' + (it.off ? ' is-off' : ''));
      g.dataset.instrument = it.id;
      g.setAttribute('aria-label', it.label);
      if (!it.off) { g.setAttribute('tabindex', '0'); g.setAttribute('role', 'radio'); g.setAttribute('aria-checked', 'false'); }
      const art = document.createElementNS(SVGNS, 'g');
      art.setAttribute('class', 'art');
      art.innerHTML = it.svg;                                   // the Figma vectors, in place
      g.appendChild(art);
      const label = document.createElementNS(SVGNS, 'text');
      label.setAttribute('class', 'name');
      label.setAttribute('x', it.name[0]); label.setAttribute('y', it.name[1]);
      label.textContent = it.label;
      g.appendChild(label);
      const hit = document.createElementNS(SVGNS, 'rect');      // a generous invisible tap area
      hit.setAttribute('class', 'hit');
      g.insertBefore(hit, g.firstChild);
      g._hit = hit;
      if (!it.off) {
        // tap: it turns red, then the next question (or the player) follows by itself
        const pick = () => { if (g.blur) g.blur(); choose(it.id); };
        g.addEventListener('click', pick);
        g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      }
      g0.appendChild(g);
    });
    return g0;
  }
  function sizeHits() {                     // after layout/fonts: tap area = icon + name, padded 14px
    field.querySelectorAll('.choose__lower:not(.is-out) .inst').forEach((g) => {
      const hit = g._hit; hit.removeAttribute('width');
      let b; try { b = g.getBBox(); } catch (e) { return; }
      if (!b.width) return;
      hit.setAttribute('x', b.x - 14); hit.setAttribute('y', b.y - 14);
      hit.setAttribute('width', b.width + 28); hit.setAttribute('height', b.height + 28);
    });
  }
  // Show a step. With "shift", the old vectors slide out to the left and the new ones come in
  // from the right, one after another, while the title changes.
  function setStep(name, shift, dir) {
    step = name; chosen = null; going = false;
    backBtn.classList.toggle('is-first', history.length === 0);
    backBtn.setAttribute('aria-label', history.length === 0 ? 'close' : 'back');
    backBtn.disabled = history.length === 0 && !FINALS[store.get(PICK)];   // x: only when there is a player to return to
    const away = dir === 'back' ? 70 : -70;                 // back: everything slides the other way
    const fresh = buildStep(name);
    const old = lower;
    field.appendChild(fresh); lower = fresh;
    const anim = !!(shift && old && Element.prototype.animate);
    if (anim) {
      old.classList.add('is-out');
      [...old.children].forEach((g, i) => g.animate(
        [{ transform: 'none', opacity: 1 }, { transform: 'translateX(' + away + 'px)', opacity: 0 }],
        { duration: 420, delay: i * 45, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' }));
      setTimeout(() => old.remove(), 420 + old.children.length * 45 + 30);
      titleEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }).onfinish = () => {
        titleEl.textContent = STEPS[name].title;
        titleEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, fill: 'forwards' });
      };
      [...fresh.children].forEach((g, i) => g.animate(
        [{ transform: 'translateX(' + (-away) + 'px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 560, delay: 300 + i * 60, easing: 'cubic-bezier(.16,.84,.3,1)', fill: 'backwards' }));
    } else {
      if (old) old.remove();
      titleEl.textContent = STEPS[name].title;
    }
    sizeHits();
  }

  function select(name) {
    chosen = name;
    lower.querySelectorAll('[data-instrument]').forEach((el) => {
      const on = el.dataset.instrument === name;
      el.classList.toggle('is-selected', on);
      if (!el.classList.contains('is-off')) el.setAttribute('aria-checked', String(on));
    });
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
  // Entrance: the instruments rise in one after another, then remember me + the arrow fade in
  function flyIn(wait) {
    chooseScreen.classList.add('is-entering');
    chooseScreen.classList.remove('is-ready');
    sizeHits();
    let longest = 0;
    if (Element.prototype.animate) {
      lower.querySelectorAll('.inst').forEach((g, i) => {
        const delay = (wait || 0) + 120 + i * 110, duration = 650;
        longest = Math.max(longest, delay + duration);
        g.animate([{ transform: 'translateY(26px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
          { duration, delay, easing: 'cubic-bezier(.16,.84,.3,1)', fill: 'backwards' });
      });
    }
    clearTimeout(flyIn.t);
    flyIn.t = setTimeout(() => {
      chooseScreen.classList.remove('is-entering');
      chooseScreen.classList.add('is-ready');
    }, longest + 40);
  }
  function showChoose(wait) {
    screensEl.classList.remove('is-done');
    chooseScreen.hidden = false;
    // arrive at the first question with nothing pressed and "remember me" unticked
    rememberBtn.setAttribute('aria-checked', 'false');
    history.length = 0;
    setStep('belong', false);
    flyIn(wait);
  }
  // Tap an instrument: it turns red, holds a moment, then the next question shifts in
  // (or, for an instrument, the player opens). No forward arrow.
  function choose(id) {
    if (going) return;
    const opt = STEPS[step].options.find((o) => o.id === id);
    if (!opt || (!opt.next && !opt.final)) { select(id); return; }   // nothing after it yet: just mark it
    going = true;
    select(id);
    setTimeout(() => {
      if (opt.next) { history.push(step); setStep(opt.next, true); return; }   // shift to the next question
      store.set(PICK, id);                                          // an instrument: on to the player
      if (rememberBtn.getAttribute('aria-checked') === 'true') store.set(REMEMBER, '1'); else store.del(REMEMBER);
      setPart();
      leave(chooseScreen, openPlayer);
    }, 650);
  }
  // "{" goes back one question (on the first question there is nothing before it)
  backBtn.addEventListener('click', () => {
    if (going) return;
    if (!history.length) {                                   // x on the first question: back to the music, nothing changed
      if (FINALS[store.get(PICK)]) leave(chooseScreen, openPlayer);
      return;
    }
    setStep(history.pop(), true, 'back');
  });
  // The part box shows the chosen instrument (Figma: "oboe ||", "horn |")
  function setPart() {
    const o = FINALS[store.get(PICK)];
    const p = document.querySelector('.part-box p');
    if (o && p) p.textContent = o.part;
    if (o) libraryInstrument(o);
  }
  // The Library follows the chosen instrument: its icon in the header, and the part names in the list
  const LIB_ICON_BOX = {          // Figma: header 51:2505 horn, 51:2525 trumpet, 51:2551 conductor, 51:2569 choir, 51:2581 percussion
    horn: [9, 15, 49, 46], trumpet: [5, 2, 62, 59], conductor: [33, 10, 3.39, 52],
    choir: [8, 14, 51, 45], percussion: [11, 22, 42.77, 29.26],
  };
  function libraryInstrument(o) {
    const icon = document.querySelector('.drawer__icon');
    if (icon) {
      icon.innerHTML = '<g>' + o.svg + '</g>';
      const g = icon.firstChild;
      if (o.id === 'oboe') {                                   // the Figma reference icon, exactly
        icon.setAttribute('width', 13); icon.setAttribute('height', 45); icon.setAttribute('viewBox', '0 0 13 45');
        icon.style.left = ''; icon.style.top = '';
        g.setAttribute('transform', 'scale(0.56522 0.40965) translate(-549.5 -918.56)');
      } else {
        icon.setAttribute('viewBox', '0 0 1 1');
        let b; try { b = g.getBBox(); } catch (e) { return; }
        // Figma "header" frames give each icon its own box [x, y, w, h] in the 73px-high header;
        // instruments without one fit a 26 × 45 box where the oboe sits
        const box = LIB_ICON_BOX[o.id] || [25, 11.2, 26, 45];
        const s = Math.min(box[2] / b.width, box[3] / b.height);
        const w = b.width * s, h = b.height * s;
        const x = box[0] + (box[2] - w) / 2, y = box[1] + (box[3] - h) / 2;
        icon.setAttribute('width', w.toFixed(2)); icon.setAttribute('height', h.toFixed(2));
        icon.setAttribute('viewBox', `0 0 ${w.toFixed(2)} ${h.toFixed(2)}`);
        icon.style.left = x.toFixed(2) + 'px'; icon.style.top = y.toFixed(2) + 'px';
        g.setAttribute('transform', `scale(${s}) translate(${-b.x} ${-b.y})`);
        g.querySelectorAll('[stroke]').forEach((p) => p.setAttribute('vector-effect', 'non-scaling-stroke'));   // lines stay 1px
      }
    }
    const other = !/\|$/.test(o.part) ? o.part
      : o.part.endsWith('||') ? o.label.toLowerCase() + ' |' : o.label.toLowerCase() + ' ||';
    const list = document.getElementById('pieceList');
    list.querySelectorAll('li.is-variant').forEach((li) => li.remove());   // from an earlier choice
    list.querySelectorAll('li.is-display').forEach((li) => li.classList.remove('is-gone'));
    document.querySelectorAll('#pieceList li small').forEach((sm) => {
      if (!sm.dataset.orig) sm.dataset.orig = sm.textContent;
      const t = sm.dataset.orig;
      if (sm.closest('.is-current')) sm.textContent = o.part;
      else if (/^oboe/.test(t)) sm.textContent = other;
      if (t === 'english horn') sm.closest('li').classList.toggle('is-gone', o.id !== 'oboe');   // only with the oboe
    });
    // Saxophone: every piece can be played on each kind of sax
    if (o.id === 'saxophone') {
      list.querySelectorAll('li.is-display').forEach((li) => li.classList.add('is-gone'));   // replaced by the sax rows
      const pieces = ['Le Tombeau de Couperin', 'Dvorak, 8\u00a0 symphony'];   // listed bottom-up: Dvorak lowest
      const kinds = ['baritone sax', 'tenor sax', 'alto sax', 'soprano sax'];
      pieces.forEach((piece) => kinds.forEach((k) => {
        const li = document.createElement('li');
        li.className = 'is-display is-variant'; li.setAttribute('aria-disabled', 'true');
        li.innerHTML = '<span></span><small></small>';
        li.firstChild.textContent = piece; li.lastChild.textContent = k;
        list.insertBefore(li, list.querySelector('li.is-current').nextSibling);
      }));
    }
  }
  setPart();
  $('changeInstrument').addEventListener('click', () => {
    openDrawer(false);
    store.del(REMEMBER);
    showChoose();
  });

  // Run the loading screen, then go on (tap to skip)
  let loadDone = false;
  function afterLoad(ovals) {
    if (loadDone) return; loadDone = true;
    const remembered = store.get(REMEMBER) === '1' && !!FINALS[store.get(PICK)];
    blowAway(ovals || D.qEnd, remembered);
  }
  // The dot Q blows softly out towards every edge, revealing the next screen underneath.
  function blowAway(ovals, toPlayer) {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'qblow'); svg.setAttribute('width', '834'); svg.setAttribute('height', '1194');
    svg.setAttribute('viewBox', '0 0 834 1194');
    let cx = 0, cy = 0;
    ovals.forEach((o) => { cx += o[0]; cy += o[1]; });
    cx /= ovals.length; cy /= ovals.length;
    const groups = ovals.map(([x, y, rx, ry, rot]) => {
      const g = document.createElementNS(SVGNS, 'g');
      g.appendChild(ellipse(x, y, rx, ry, rot));
      svg.appendChild(g);
      return [g, x, y];
    });
    loadScreen.appendChild(svg);
    qVideo.hidden = true; qMark.setAttribute('hidden', '');
    // the next screen goes underneath, the loading screen turns see-through around the dots
    if (toPlayer) { chooseScreen.hidden = true; screensEl.classList.add('is-revealing'); }
    else showChoose(450);                                             // underneath now; its instruments rise as the dots part
    loadScreen.classList.add('is-blowing');
    let longest = 0;
    groups.forEach(([g, x, y]) => {
      let dx = x - cx, dy = y - cy;
      const len = Math.hypot(dx, dy) || 1;
      const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.5;     // a little drift off the straight line
      const dist = 900 + Math.random() * 350;                         // well past every edge
      dx = Math.cos(a) * dist; dy = Math.sin(a) * dist;
      const delay = (1 - len / 260) * 160 + Math.random() * 220;      // the outer dots leave a touch earlier
      const duration = 2300 + Math.random() * 700;
      longest = Math.max(longest, delay + duration);
      const spin = (Math.random() - 0.5) * 90;
      g.style.transformBox = 'fill-box'; g.style.transformOrigin = 'center';
      if (g.animate) {
        g.animate([
          { transform: 'translate(0,0) rotate(0deg) scale(1)', opacity: 1 },
          { offset: 0.3, transform: 'translate(' + dx * 0.07 + 'px,' + dy * 0.07 + 'px) rotate(' + spin * 0.15 + 'deg) scale(1.05)', opacity: 1 },
          { transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(' + spin + 'deg) scale(1.5)', opacity: 0.85 },
        ], { duration, delay: Math.max(0, delay), easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
      } else g.style.opacity = 0;
    });
    setTimeout(() => {
      loadScreen.hidden = true; svg.remove(); loadScreen.classList.remove('is-blowing');
      if (toPlayer) { screensEl.classList.remove('is-revealing'); openPlayer(); }
    }, longest + 50);
  }

  // start once the page (and its font) is ready, so the animation is seen from its first oval
  // Loading: play the Q_dots_to_serif video (fast cut, ends on the serif Q) and move on when it ends.
  // If it can't play (e.g. the browser blocks it), fall back to the Q of dots built from ovals.
  const qVideo = $('qVideo');
  function startDots() {
    if (qMark.classList.contains('is-playing')) return;
    try { qVideo.pause(); } catch (e) {}
    qVideo.hidden = true; qMark.removeAttribute('hidden');   // (SVG: use the attribute)
    const last = qMark.lastElementChild;
    let held = false;
    const hold = () => { if (held) return; held = true; qMark.classList.add('is-complete'); setTimeout(() => afterLoad(D.q.map((o) => o.slice(0, 5))), Q_HOLD); };
    last.addEventListener('animationend', hold, { once: true });
    setTimeout(hold, (D.q.length - 1) * Q_STEP + Q_POP + 2500);
    requestAnimationFrame(() => qMark.classList.add('is-playing'));
  }
  // The intro video is a seamless loop: dots → serif Q → back to dots.
  // While the page loads it keeps looping; once it's ready, the current pass plays to its end
  // (the dot Q) and the dots blow away.
  let pageReady = false;
  const markReady = () => { pageReady = true; };
  // wait for the fonts, including Brygada 1918 for the (still hidden) choose screen
  const fontsReady = document.fonts && document.fonts.ready
    ? Promise.all([document.fonts.ready, document.fonts.load('20px "Brygada 1918"').catch(() => {})])
    : Promise.resolve();
  if (document.readyState === 'complete') fontsReady.then(markReady);
  else window.addEventListener('load', () => fontsReady.then(markReady), { once: true });
  setTimeout(markReady, 12000);                     // a stalled network must not keep the loading screen forever
  qVideo.loop = true;
  qVideo.addEventListener('error', startDots);
  let videoStarted = false;
  qVideo.addEventListener('playing', () => { videoStarted = true; });
  setTimeout(() => { if (!videoStarted && !loadDone) startDots(); }, 6000);
  qVideo.addEventListener('ended', () => { if (!qVideo.loop) afterLoad(); });
  (function watch() {
    if (loadDone) return;
    if (pageReady && videoStarted && qVideo.loop) {
      qVideo.loop = false;                               // finish this pass, then 'ended'
      const left = (qVideo.duration || 5) - qVideo.currentTime;
      setTimeout(() => afterLoad(), (left + 1.2) * 1000); // safety if 'ended' never comes
    }
    requestAnimationFrame(watch);
  })();
  const p = qVideo.play();
  if (p && p.catch) p.catch(startDots);
  setTimeout(() => { if (!videoStarted && !loadDone) startDots(); }, 2500);   // never stuck on a blank screen
  loadScreen.addEventListener('click', () => { if (!qVideo.hidden) { try { qVideo.pause(); } catch (e) {} afterLoad(); } else { qMark.classList.add('is-complete'); afterLoad(D.q.map((o) => o.slice(0, 5))); } });

  /* ---------- Init ---------- */
  score.addEventListener('loadedmetadata', fit);
  fit();
})();
