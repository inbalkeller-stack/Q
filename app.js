(() => {
  const DESIGN_W = 834;
  const $ = (id) => document.getElementById(id);
  const DESIGN_H = 1194;
  const scroller = document.querySelector('.scroller');
  let turnLoader = () => {};               // set by the loading screen below
  const DESK_W = 1728, DESK_H = 1117;      // Figma "MacBook Pro 16"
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
    // The iPad on its side gets its own player layout (Figma "ne wplayer ipad display on the side", 174:850):
    // a 1194 × 834 frame. The start-up screens keep their portrait frame, centred.
    const land = W > H;
    const turned = fit.lastLand !== undefined && land !== fit.lastLand;
    const place = turned && sizer.offsetHeight ? scroller.scrollTop / sizer.offsetHeight : 0;   // the same bar stays on top
    document.body.classList.toggle('is-land', land);
    // Any wide screen (a computer, an iPad on its side) gets the wide questions of the MacBook frames, 1728 × 1117
    // (Figma 187:2418, 187:3040, 193:3200). is-desk: a computer only (mouse or trackpad).
    const desk = land && matchMedia('(hover: hover) and (pointer: fine)').matches;
    document.body.classList.toggle('is-desk', desk);
    const DW = land ? DESIGN_H : DESIGN_W;
    // Only re-scale when the width or orientation changes — never for height-only changes
    // (Safari's toolbar showing/hiding changes the height while the page is in use)
    if (W === fit.lastW && land === fit.lastLand && fit.lastZ) Z = fit.lastZ;
    else Z = W / DW;                                       // fill the width exactly
    fit.lastW = W; fit.lastLand = land; fit.lastZ = Z;
    const t = 'scale(' + Z + ')';
    if (stage.style.transform !== t) { stage.style.transform = t; ui.style.transform = t; }
    stage.style.setProperty('--view', (H / Z) + 'px');
    ui.style.height = (H / Z) + 'px';                   // keeps the timeline at the bottom edge
    // Start-up screens: upright, the portrait frame. Wide: the MacBook frame always fits whole, and the page
    // itself fills the window, edge to edge.
    const Zs = land ? Math.min(W / DESK_W, H / DESK_H) : Z;
    const ts = 'scale(' + Zs + ')';
    if (screensEl.style.transform !== ts) screensEl.style.transform = ts;
    // When Safari's bars leave less than the full 1194 px frame visible, the screens end at the visible
    // bottom and their content moves up by the missing height (the lower part fully, the title and the Q by half).
    // (A wide but tall window has room to spare instead: a negative lift, which moves them down.)
    const vis = Math.min(DESIGN_H, H / Zs), lift = land ? Math.min(0, DESK_H - H / Zs) : Math.min(400, DESIGN_H - vis);
    screensEl.style.width = land ? (W / Zs) + 'px' : '';
    screensEl.style.setProperty('--side', (land ? Math.max(0, (W / Zs - DESK_W) / 2) : 0) + 'px');   // spare width on each side of the frame
    screensEl.style.setProperty('--vis', Math.max(vis, H / Zs) + 'px');   // always fills the window
    screensEl.style.setProperty('--lift', lift + 'px');
    sizer.style.height = (stage.offsetHeight * Z) + 'px';
    resizeInk();
    if (land !== fit.asked) { fit.asked = land; layoutQuestions(); }
    if (turned) {                                       // the iPad was turned
      scroller.scrollTop = place * sizer.offsetHeight;
      $('metro').style.left = ''; $('metro').style.top = '';   // back to its corner: a dragged spot may be off the screen now
      turnLoader();
    }
  }
  window.addEventListener('resize', fit);
  // iPadOS reports the new size at different moments of the turn: measure again until it has settled
  const refit = () => { fit(); [100, 300, 600, 1000].forEach((ms) => setTimeout(fit, ms)); };
  window.addEventListener('orientationchange', refit);
  const onSide = matchMedia('(orientation: landscape)');
  if (onSide.addEventListener) onSide.addEventListener('change', refit);
  window.addEventListener('pageshow', refit);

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
  // The arrow closes the bar: the tabs slide out to the left one after another (a V tab stays, to open it);
  // opening slides them back in from the left.
  const topbar = $('topbar');
  let barTimer = 0;
  $('closeBarBtn').onclick = () => {
    clearTimeout(barTimer);
    $('showBarBtn').hidden = false;
    topbar.classList.add('is-out');
    barTimer = setTimeout(() => { document.body.classList.add('bar-hidden'); fit(); }, 1100);
  };
  $('showBarBtn').onclick = () => {
    clearTimeout(barTimer);
    document.body.classList.remove('bar-hidden');
    fit();
    void topbar.offsetWidth;
    topbar.classList.add('is-entering');
    topbar.classList.remove('is-out');
    barTimer = setTimeout(() => { $('showBarBtn').hidden = true; topbar.classList.remove('is-entering'); }, 1120);
  };

  /* ---------- Annotation (pencil) ----------
     Drawing lives on its own layer above the score video, so it never
     touches the printed music. */
  // v3: drawings are stored as strokes (not a bitmap) so undo survives a reload.
  // Bumping the key also starts everyone over with a clean page.
  const STORE = 'q.marks.v3.dvorak8.oboe2';
  const PREFS = 'q.pen.prefs.v11';
  const canvas = $('ink'), ctx = canvas.getContext('2d');
  const live = $('inkLive'), lctx = live.getContext('2d');   // stroke in progress
  const editBtn = $('editBtn'), tools = $('tools');
  const mark = $('touchMark');                       // touch marker under the finger while editing
  const RATIO = 2;
  // One pen: its colour (five swatches) and stroke size (black wedge under the pencil) are chosen in the panel.
  // Figma defaults: red; the pen's arc at y 207 on its wedge, the eraser's arc near the eraser
  let brush = 'pen', colourI = 1, color = '#000000', opac = 1, sizeT = 0.35, eraseT = 0;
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
    if (typeof pr.c === 'number') colourI = pr.c;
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
    try { localStorage.setItem(PREFS, JSON.stringify({ brush, c: colourI, s: sizeT, e: eraseT })); } catch (e) {}
  }

  /* Colours (Figma Rectangles 8–12): five swatches under the pencil box. Tap one to draw in it. */
  const SWATCHES = ['#ff0400', '#000000'];   // Figma 112:1361 (27 Dec): red and black only
  const sizeEl = $('size'), sizeKnob = $('sizeKnob');
  const eraseEl = $('eraseSize'), eraseKnob = $('eraseKnob');
  // Pen wedge hangs down from the pencil box: the grey arc slides up (thick) and down (thin).
  const PEN_Y0 = 242, PEN_Y1 = 12;   // dot centre inside the wedge box: near the tip (thin) … top (thick, Figma y 76)               // arc top inside the 239px-high wedge box: thin … thick
  // Eraser wedge points left from the eraser: the grey arc slides right (big) and left (small).
  const ERASE_X0 = 25, ERASE_X1 = 214;  // dot centre: near the tip (small, Figma x 583) … by the eraser (big)           // Figma: the arc at x 733 → 0.8           // arc left inside the 239px-wide wedge box: small … big
  const penWidth = () => 1.4;                    // one stroke for all: 1.4
  function syncTools() {
    const editing = document.body.classList.contains('is-editing');
    tools.querySelectorAll('[data-brush]').forEach((x) => {
      const on = x.dataset.brush === brush;
      x.classList.toggle('is-active', on); x.setAttribute('aria-checked', String(on));
    });
    if (!(colourI in SWATCHES)) colourI = 1;
    color = SWATCHES[colourI];
    tools.querySelectorAll('.swatch').forEach((x) => {               // the chosen colour: a thin grey line inside it
      const on = x.dataset.colour === color && brush !== 'erase';
      x.classList.toggle('is-active', on); x.setAttribute('aria-checked', String(on));
    });
    sizeEl.style.setProperty('--pen', color);
    tools.querySelectorAll('[data-colour]').forEach((x, i) => {
      const on = i === colourI;
      x.classList.toggle('is-chosen', on); x.setAttribute('aria-checked', String(on));
    });
    // a line across the wedge where the dot is; the dot grows towards the tip with the size
    const py = PEN_Y0 + sizeT * (PEN_Y1 - PEN_Y0), pf = (py - 0.5) / 254.75;
    const pl = 0.572 + 34.401 * pf, pr = 70.973 - 36 * pf;
    // the dot shrinks with the wedge (Figma: 12 × 10 at the top … 5 × 4 at the tip); once the wedge is too
    // narrow for the line beside the dot, only the dot stays
    const pw = 5 + sizeT * 7, ph = 4 + sizeT * 6;
    Object.assign($('sizeLine').style, { top: py.toFixed(1) + 'px', left: pl.toFixed(1) + 'px', width: (pr - pl).toFixed(1) + 'px',
      opacity: pr - pl > pw + 10 ? '1' : '0' });
    Object.assign(sizeKnob.style, { top: (py + 0.5).toFixed(1) + 'px', left: ((pl + pr) / 2).toFixed(1) + 'px',
      width: pw.toFixed(1) + 'px', height: ph.toFixed(1) + 'px' });
    const ex = ERASE_X0 + eraseT * (ERASE_X1 - ERASE_X0), ef = (ex - 0.5) / 237;
    const et = 22.5 - 22 * ef, eb = 22.5 + 22 * ef;
    const ew = 4.1 + eraseT * 5.9, eh = 4.9 + eraseT * 7.1;               // Figma: 4 × 5 at the tip … 10 × 12 by the eraser
    Object.assign($('eraseLine').style, { left: ex.toFixed(1) + 'px', top: et.toFixed(1) + 'px', height: (eb - et).toFixed(1) + 'px',
      opacity: eb - et > eh + 10 ? '1' : '0' });
    Object.assign(eraseKnob.style, { left: (ex + 0.5).toFixed(1) + 'px', top: ((et + eb) / 2).toFixed(1) + 'px',
      width: ew.toFixed(1) + 'px', height: eh.toFixed(1) + 'px' });
    const black = color === '#000000';
    sizeEl.classList.toggle('is-black', black); editBtn.classList.toggle('is-black', black);
    // edit open: a black pencil tab whose pencil is the colour in use — white for black (it would vanish)
    editBtn.classList.toggle('is-dark', black);
    editBtn.style.setProperty('--pen', color);
    sizeEl.setAttribute('aria-valuenow', String(Math.round(sizeT * 100)));
    eraseEl.setAttribute('aria-valuenow', String(Math.round(eraseT * 100)));
    // one wedge at a time: the pen's (under the pencil) or the eraser's (beside the eraser)
    // the wedges glide open (pen: downwards, eraser: to the left) and fold away again
    sizeEl.classList.toggle('is-open', false);       // no stroke-size choice any more
    eraseEl.classList.toggle('is-open', false);      // no eraser-size choice either
    editBtn.classList.toggle('is-pen', editing && brush === 'pen');
    document.body.classList.toggle('is-erasing', brush === 'erase');
    if (!editing) mark.classList.remove('is-on');
  }

  // The pencil box: opens editing with the pen; while erasing, a tap goes back to the pen;
  // with the pen open, a tap closes editing.
  editBtn.onclick = () => {
    const open = editBtn.getAttribute('aria-pressed') === 'true';
    if (open && brush === 'erase') { brush = 'pen'; savePrefs(); syncTools(); return; }
    const on = !open;
    if (on) brush = 'pen';
    editBtn.setAttribute('aria-pressed', String(on));
    document.body.classList.toggle('is-editing', on);
    openTools(on);
    savePrefs(); syncTools();
  };
  // The tool column rolls down under the pencil box, cell after cell, and rolls back up when closed
  let toolsTimer = 0;
  function openTools(on) {
    clearTimeout(toolsTimer);
    const cells = [...tools.querySelectorAll('.cell')].sort((p, q) => p.offsetTop - q.offsetTop || 0);
    if (on) {
      tools.hidden = false;
      tools.classList.remove('is-out');
      cells.forEach((c, i) => c.style.setProperty('--i', String(i)));
      void tools.offsetWidth;
      tools.classList.add('is-in');
    } else {
      tools.classList.remove('is-in');
      cells.forEach((c, i) => c.style.setProperty('--i', String(cells.length - 1 - i)));
      tools.classList.add('is-out');
      toolsTimer = setTimeout(() => { tools.hidden = true; tools.classList.remove('is-out'); }, 420);
    }
  }
  tools.querySelectorAll('[data-brush]').forEach((b) => {
    b.onclick = () => { brush = 'erase'; savePrefs(); syncTools(); };   // always the eraser (the pencil or a colour goes back to the pen)
  });
  tools.querySelectorAll('[data-colour]').forEach((b, i) => {
    b.onclick = () => { colourI = i; brush = 'pen'; savePrefs(); syncTools(); };   // a colour means drawing again
  });
  // Pen size: tap or slide along the hanging wedge
  function setSizeFromY(clientY) {
    const r = sizeEl.getBoundingClientRect(), y = (clientY - r.top) * (sizeEl.offsetHeight / r.height);
    sizeT = Math.round(Math.min(1, Math.max(0, (y - PEN_Y0) / (PEN_Y1 - PEN_Y0))) * 100) / 100;
    syncTools();
  }
  sizeEl.addEventListener('pointerdown', (e) => { sizeEl.setPointerCapture(e.pointerId); setSizeFromY(e.clientY); });
  sizeEl.addEventListener('pointermove', (e) => { if (sizeEl.hasPointerCapture(e.pointerId)) setSizeFromY(e.clientY); });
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
    const step = { ArrowUp: 0.05, ArrowDown: -0.05 }[e.key];
    if (!step) return;
    e.preventDefault(); sizeT = Math.min(1, Math.max(0, sizeT + step)); savePrefs(); syncTools();
  });
  syncTools();

  /* Eraser: wipes away exactly the ink under it — an oval the size chosen on its wedge.
     A line it crosses is cut in two; only the part under the oval goes. */
  const eraseR = () => 7;                        // the eraser has one size (no size choice): an oval 21 × 14
  function eraseAt(x, y) {
    const RY = eraseR(), RX = RY * 1.5;
    let hit = false;
    for (let i = strokes.length - 1; i >= 0; i--) {
      const st = strokes[i], P = st.p;
      const pad = Math.max(...P.map((q) => q[2])) / 2;
      const inside = (q) => { const ux = (q[0] - x) / (RX + q[2] / 2), uy = (q[1] - y) / (RY + q[2] / 2); return ux * ux + uy * uy <= 1; };
      // quick reject: stroke box far from the oval
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      P.forEach((q) => { minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]); minY = Math.min(minY, q[1]); maxY = Math.max(maxY, q[1]); });
      if (maxX < x - RX - pad || minX > x + RX + pad || maxY < y - RY - pad || minY > y + RY + pad) continue;
      // resample to ~1.5px steps so a long straight line can be cut in its middle
      const R = [P[0]];
      for (let k = 1; k < P.length; k++) {
        const a0 = P[k - 1], b0 = P[k], n = Math.ceil(Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) / 1.5);
        for (let s = 1; s <= n; s++) {
          const f = s / n;
          R.push([a0[0] + (b0[0] - a0[0]) * f, a0[1] + (b0[1] - a0[1]) * f, a0[2] + (b0[2] - a0[2]) * f]);
        }
      }
      if (!R.some(inside)) continue;
      const pieces = []; let run = [];
      R.forEach((q) => { if (inside(q)) { if (run.length) pieces.push(run); run = []; } else run.push(q.map((v) => Math.round(v * 10) / 10)); });
      if (run.length) pieces.push(run);
      remember({ t: 'erase', st, i });
      strokes.splice(i, 1, ...pieces.filter((pc) => pc.length > 1).map((pc) => ({ c: st.c, o: st.o, p: pc })));
      hit = true;
    }
    for (let i = stickers.length - 1; i >= 0; i--) {       // and the glasses / L / R / fork stickers
      const st = stickers[i], r = 24 * (st.s || 1) + eraseR();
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
    const w = penWidth();                          // always the same width
    return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, Math.round(w * 10) / 10];
  }

  // Touch mark: a circle the size of the pen stroke (or a square the size of the eraser) under the finger
  function showMark(e, on) {
    if (!document.body.classList.contains('is-editing')) { mark.classList.remove('is-on'); return; }
    const p = local(canvas, e.clientX, e.clientY);
    const erase = brush === 'erase';
    // an open black oval (reference), 1.5× as wide as tall: the eraser's exact area, or the pen's stroke size
    const hgt = erase ? 2 * eraseR() : Math.max(8, penWidth() + 6);
    mark.className = 'touch ' + (erase ? 'is-erase' : 'is-pen') + (on ? ' is-on' : '');
    mark.style.width = (hgt * 1.5).toFixed(1) + 'px'; mark.style.height = hgt.toFixed(1) + 'px';
    mark.style.left = (canvas.offsetLeft + p.x) + 'px';
    mark.style.top = (canvas.offsetTop + p.y) + 'px';
    mark.style.setProperty('--c', color);
  }
  canvas.addEventListener('pointerdown', (e) => showMark(e, true));
  // follows the finger / pencil only while it touches (a mouse may hover)
  canvas.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') showMark(e, true); });
  const hideMark = () => { mark.classList.remove('is-on'); };
  ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture'].forEach((ev) => canvas.addEventListener(ev, hideMark));
  window.addEventListener('pointerup', hideMark);
  window.addEventListener('blur', hideMark);

  let erasing = false, eraseLast = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!document.body.classList.contains('is-editing')) return;
    if (brush === 'erase') {
      erasing = true; try { canvas.setPointerCapture(e.pointerId); } catch (err) {};
      const p = local(canvas, e.clientX, e.clientY); eraseAt(p.x, p.y); eraseLast = p;
      return;
    }
    const opacity = opac;
    drawing = true; last = pt(e);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {};
    current = { c: color, o: opacity, p: [last] };
    // Live preview: opaque on the scratch layer, shown at the chosen opacity
    lctx.clearRect(0, 0, live.width, live.height);
    lctx.strokeStyle = color;
    live.style.opacity = opacity;
    segment(lctx, last, [last[0] + 0.01, last[1]], last[2]);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (erasing) {                                   // a fast swipe still wipes everything along its way
      const p = local(canvas, e.clientX, e.clientY), q = eraseLast || p;
      const n = Math.max(1, Math.ceil(Math.hypot(p.x - q.x, p.y - q.y) / Math.max(1, eraseR() * 0.6)));
      for (let k = 1; k <= n; k++) eraseAt(q.x + (p.x - q.x) * k / n, q.y + (p.y - q.y) * k / n);
      eraseLast = p; return;
    }
    if (!drawing) return;
    const p = pt(e);
    segment(lctx, last, p, p[2]);
    current.p.push(p);
    last = p;
  });
  const end = () => {
    erasing = false; eraseLast = null;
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
    return '<img src="' + window.Q_ICONS[k] + '" alt="' + k + '" draggable="false">';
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
  /* The recording is the one file too big to build into the page. When the network stops it: try again by itself
     (after a while, when the network or the page comes back), and on a tap. */
  const startBtn = $('startBtn');
  let wanted = false, tries = 0, retryTimer = 0;
  const reload = () => { clearTimeout(retryTimer); if (score.error) score.load(); };
  score.addEventListener('error', () => {
    if (wanted && !score.currentTime) {                  // asked to play, but nothing came: the oval returns
      document.body.classList.remove('has-started', 'is-playing');
      startBtn.textContent = 'Try again'; startBtn.classList.add('is-retry');
      wanted = false; seek.hidden = true;
    }
    if (tries < 6) retryTimer = setTimeout(reload, 4000 * ++tries);
  });
  ['loadeddata', 'playing'].forEach((ev) => score.addEventListener(ev, () => {
    if (ev === 'playing') score.classList.add('is-ready');      // until the music starts the still notes stay
    tries = 0; wanted = false;
    startBtn.textContent = 'Start'; startBtn.classList.remove('is-retry');
  }));
  window.addEventListener('online', reload);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reload(); });
  function togglePlay() {
    if (score.paused) {
      wanted = true;
      reload();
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

  /* Start-up questions: Where do you belong? → Choose your wind (woods / brass) → Choose your wand
     (the instrument) → player. One screen; the arrow shifts it to the next step. */
  const STEPS = D.steps;
  const FINALS = {};                                       // instrument id → its option (part label …)
  Object.values(STEPS).forEach((st) => st.options.forEach((o) => { if (o.final) FINALS[o.id] = o; }));
  const titleEl = field.querySelector('.choose__title');
  let lower = null, step = 'belong';
  const history = [];                                      // the steps behind the current one (for back)
  const backBtn = $('backBtn');

  /* The same instrument can be on the page twice (e.g. in a question and as the Library's icon); its clip
     paths must not share ids, or the second copy points at the first one's and draws nothing. */
  let idRun = 0;
  const ownIds = (svg) => {
    const k = '-' + (++idRun);
    return svg.replace(/id="([^"]+)"/g, (m, id) => `id="${id}${k}"`).replace(/url\(#([^)]+)\)/g, (m, id) => `url(#${id}${k})`);
  };
  const isWide = () => document.body.classList.contains('is-land');
  const isDesk = () => document.body.classList.contains('is-desk');
  const titleOf = (name) => (isWide() ? D.desk[name] : STEPS[name]).title;
  // The window went from the iPad frame to the MacBook one, or back: the same question, laid out again
  function layoutQuestions() {
    const [w, h] = isWide() ? [DESK_W, DESK_H] : [DESIGN_W, DESIGN_H];
    field.setAttribute('width', w); field.setAttribute('height', h); field.setAttribute('viewBox', `0 0 ${w} ${h}`);
    titleEl.setAttribute('x', isWide() ? 863.5 : 418.4); titleEl.setAttribute('y', isWide() ? 474 : 473.5);
    if (lower) {                                        // (turned just after a tap: the choice stays red and goes on)
      const was = going, pick = chosen;
      setStep(step, false);
      if (was) { going = true; select(pick); }
    }
  }
  function buildStep(name) {
    const st = STEPS[name], desk = isWide() ? D.desk[name] : null;
    const g0 = document.createElementNS(SVGNS, 'g');
    g0.setAttribute('class', 'choose__lower');
    if (desk) g0.style.setProperty('--name', desk.size + 'px');
    st.options.forEach((it) => {
      const g = document.createElementNS(SVGNS, 'g');
      g.setAttribute('class', 'inst' + (it.off ? ' is-off' : ''));
      g.dataset.instrument = it.id;
      g.setAttribute('aria-label', it.label);
      if (!it.off) { g.setAttribute('tabindex', '0'); g.setAttribute('role', 'radio'); g.setAttribute('aria-checked', 'false'); }
      const art = document.createElementNS(SVGNS, 'g');
      art.setAttribute('class', 'art');
      art.innerHTML = ownIds(it.svg);                                   // the Figma vectors, in place
      if (!desk) g.appendChild(art);                                    // wide screens: words only
      const label = document.createElementNS(SVGNS, 'text');
      label.setAttribute('class', 'name');
      const at = desk ? desk.names[it.id] : it.name;
      label.setAttribute('x', at[0]); label.setAttribute('y', at[1]);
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
    chooseScreen.classList.toggle('is-first', history.length === 0);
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
        titleEl.textContent = titleOf(name);
        titleEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, fill: 'forwards' });
      };
      [...fresh.children].forEach((g, i) => g.animate(
        [{ transform: 'translateX(' + (-away) + 'px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 560, delay: 300 + i * 60, easing: 'cubic-bezier(.16,.84,.3,1)', fill: 'backwards' }));
    } else {
      if (old) old.remove();
      titleEl.textContent = titleOf(name);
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
  /* Wide screens (Figma 193:3200): no "remember me" bar. Once an instrument is chosen a small box asks instead:
     x — not this time; the empty box — yes (it ticks: black with a white v, like "remember me" on the upright iPad).
     A click beside the box, or on the arrow, goes back to the instruments. */
  const ask = $('ask');
  let asked = null;
  function openAsk(id) {
    asked = id;
    ask.hidden = false; $('askYes').classList.remove('is-ticked');
    chooseScreen.classList.add('is-asking');
    $('askBox').focus({ preventScroll: true });
  }
  function closeAsk() { asked = null; ask.hidden = true; chooseScreen.classList.remove('is-asking'); }
  function cancelAsk() { closeAsk(); going = false; select(null); }
  function answer(yes) {
    if (!asked) return;
    const id = asked; asked = null;
    if (yes) $('askYes').classList.add('is-ticked');
    setTimeout(() => { finish(id, yes); setTimeout(closeAsk, 320); }, yes ? 420 : 0);
  }
  $('askNo').addEventListener('click', () => answer(false));
  $('askYes').addEventListener('click', () => answer(true));
  ask.addEventListener('click', (e) => { if (e.target === ask && asked) cancelAsk(); });
  ask.addEventListener('keydown', (e) => {                   // the keyboard stays inside the box while it is open
    if (e.key !== 'Tab') return;
    const [no, yes] = [$('askNo'), $('askYes')];
    e.preventDefault(); (document.activeElement === no ? yes : no).focus();
  });
  function finish(id, remember) {                            // an instrument: on to the player
    store.set(PICK, id);
    if (remember) store.set(REMEMBER, '1'); else store.del(REMEMBER);
    setPart();
    leave(chooseScreen, openPlayer);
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
    closeAsk();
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
      if (isWide()) openAsk(id);
      else finish(id, rememberBtn.getAttribute('aria-checked') === 'true');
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
  // On a computer Esc does the same (the MacBook's first question has no x to press)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && asked) { cancelAsk(); return; }
    if (e.key === 'Escape' && !going && isDesk() && !chooseScreen.hidden && chooseScreen.classList.contains('is-ready')) backBtn.click();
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
  // Small versions for the Library header, where the big drawing doesn't read well at 45px:
  // the bassoon without its clip box (which cut its foot) and the tiny reed tip, with a firmer crook.
  const LIB_ICON_SMALL = {
    bassoon: '<path d="M18.4668 104.361L28.431 104.05L35.282 110.531L72.4225 8.541L54.3358 1.57404Z" fill="currentColor"/>'
      + '<path d="M17.0144 111.099L25.3178 110.841L33.7384 114.344L19.7946 146.996L5.54855 143.257Z" fill="currentColor"/>'
      + '<path d="M38.5 126L43.5 114.3L53.8 107.2L59.9 109.2L61.8 120.5L84 126.5" stroke="currentColor" stroke-width="6" '
      + 'stroke-linecap="round" stroke-linejoin="round" fill="none" data-keep-stroke="1"/>',
  };
  function libraryInstrument(o) {
    const icon = document.querySelector('.drawer__icon');
    if (icon) {
      if (!icon._oboe) icon._oboe = icon.innerHTML;          // the Library header's own oboe (Figma 111:1253)
      icon.innerHTML = o.id === 'oboe' ? icon._oboe : '<g>' + (LIB_ICON_SMALL[o.id] || ownIds(o.svg)) + '</g>';
      const g = icon.firstChild;
      if (o.id === 'oboe') {                                   // the Figma reference icon, exactly
        icon.setAttribute('width', 13); icon.setAttribute('height', 45); icon.setAttribute('viewBox', '0 0 13 45');
        icon.style.left = ''; icon.style.top = '';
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
        g.querySelectorAll('[stroke]:not([data-keep-stroke])').forEach((p) => p.setAttribute('vector-effect', 'non-scaling-stroke'));   // lines stay 1px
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
  // the X at the top left: back to choosing the instrument
  $('barBackBtn').addEventListener('click', () => {
    store.del(REMEMBER);
    showChoose();
  });
  $('changeInstrument').addEventListener('click', () => {
    openDrawer(false);
    store.del(REMEMBER);
    showChoose();
  });

  // Run the loading screen, then go on (tap to skip)
  /* Loading (Figma storyboard "load app1", 133:3878 → 135:3951 → 135:4061 → 135:4245 → 135:4464): the Q logo
     sits in the middle and the pattern of instruments reveals itself around it, one icon after another, each
     one appearing instantly — first the ring closest to the logo, then outwards, until the whole page is full.
     The icons are in index.html in the order they appear. */
  // on its side or on a computer the loader has its own landscape pattern
  const isLandNow = () => (document.documentElement.clientWidth || innerWidth) > (document.documentElement.clientHeight || innerHeight);
  const loaders = { land: $('qLoadLand'), port: $('qLoad') };
  const landLoad = $('landLoad');
  let qLoad;                                             // the one on show; both play, so turning the iPad just swaps them
  function pickLoader() {
    const land = isLandNow();
    qLoad = land ? loaders.land : loaders.port;
    landLoad.classList.toggle('is-on', land);
    loaders.port.style.visibility = land ? 'hidden' : '';
  }
  pickLoader();
  // Wide loader (Figma 187:1246): the pattern runs off every edge of the window, no empty margins
  loaders.land.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const box = loaders.land.querySelector('.ld-q__box');           // the MacBook's Q (187:1858): same size, a finer line
    box.setAttribute('d', 'M145.5 233.75H62.75V73H214.75V225'); box.setAttribute('stroke-width', 14);
  }
  const LOAD_ICONS = qLoad.querySelectorAll('.ld-i').length;
  const LOAD_FIRST = 300, LOAD_STEP = 60, LOAD_HOLD = 500;                      // ms
  const LOAD_END = LOAD_FIRST + LOAD_ICONS * LOAD_STEP + LOAD_HOLD;
  function playLoader(svg) {
    if (!svg.animate) return;
    svg.querySelector('.ld-q').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, easing: 'ease-out', fill: 'forwards' });
    svg.querySelectorAll('.ld-i').forEach((g, i) => {
      const at = Math.min(1, (LOAD_FIRST + i * LOAD_STEP) / LOAD_END);
      g.animate([{ opacity: 0 }, { offset: at, opacity: 0 }, { offset: at, opacity: 1 }, { opacity: 1 }],
        { duration: LOAD_END, fill: 'forwards' });
    });
  }
  const SPREAD = 1300, STAR = 500, STARS_OUT = SPREAD + STAR, Q_OUT = 900;            // ms: the exit (see afterLoad)
  let loadDone = false, loaderDone = false;
  turnLoader = () => { if (!loadDone) pickLoader(); };   // (once the exit has begun it finishes as it is)
  function afterLoad() {
    if (loadDone) return; loadDone = true;
    const toPlayer = store.get(REMEMBER) === '1' && !!FINALS[store.get(PICK)];
    /* The question screen comes in under the Q as it rises: first the bottom bars slide up from below;
       once the Q has faded away, the instruments fly in and the title shows. (To the music: once the Q is gone.) */
    const reveal = () => {
      if (toPlayer) { chooseScreen.hidden = true; screensEl.classList.add('is-revealing'); }
      else if (!qLoad.animate) showChoose(450);
      else {
        showChoose(Q_OUT);                                            // instruments: after the Q is gone
        const bottom = chooseScreen.querySelector('.choose__bottom');
        const title = chooseScreen.querySelector('.choose__title');
        const lift = parseFloat(getComputedStyle(screensEl).getPropertyValue('--lift')) || 0;
        bottom.style.opacity = 1;                                     // (normally it waits for the instruments)
        bottom.animate([{ transform: `translateY(${117 - lift}px)` }, { transform: `translateY(${-lift}px)` }],
          { duration: 650, easing: 'cubic-bezier(.16,.84,.3,1)', fill: 'backwards' });
        title.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: Q_OUT, easing: 'ease-out', fill: 'backwards' });
        setTimeout(() => { bottom.style.opacity = ''; }, Q_OUT + 2000);
      }
      loadScreen.style.transition = 'none';
      loadScreen.classList.add('is-blowing');
      landLoad.classList.add('is-blowing');
    };
    if (!qLoad.animate) reveal();
    else setTimeout(reveal, toPlayer ? STARS_OUT + Q_OUT + 150 : STARS_OUT);
    // the instruments fade out one after another, each in its own place; the Q logo fades out last
    let out = 950;
    if (qLoad.animate) {
      const stars = [...qLoad.querySelectorAll('.ld-i')];
      const order = stars.map((g, i) => [((i * 37) % stars.length) / stars.length, g]).sort((x, y) => x[0] - y[0]);
      order.forEach(([, g], i) => {
        const shown = +getComputedStyle(g).opacity > 0.5;          // (tapped early: only those already out)
        g.getAnimations().forEach((an) => an.cancel());
        g.style.opacity = shown ? 1 : 0;
        if (!shown) return;
        g.animate([{ opacity: 1 }, { opacity: 0 }],                    // a soft fade, right where it is
          { duration: STAR, delay: (i / order.length) * SPREAD, easing: 'ease-in-out', fill: 'forwards' });
      });
      const q = qLoad.querySelector('.ld-q');
      q.getAnimations().forEach((an) => an.cancel());
      q.style.opacity = 1;
      q.animate([                                                     // the Q, last, rises a little, then fades away
        { opacity: 1, transform: 'translateY(0)', easing: 'cubic-bezier(.4,0,.2,1)' },
        { offset: 0.4, opacity: 1, transform: 'translateY(-28px)', easing: 'ease-in' },
        { opacity: 0, transform: 'translateY(-40px)' }],
        { duration: Q_OUT, delay: STARS_OUT, fill: 'forwards' });
      out = STARS_OUT + Q_OUT + (toPlayer ? 220 : 60);
    } else qLoad.style.opacity = 0;
    setTimeout(() => {
      loadScreen.hidden = true; loadScreen.classList.remove('is-blowing'); loadScreen.style.transition = '';
      landLoad.classList.remove('is-on', 'is-blowing');
      if (toPlayer) { screensEl.classList.remove('is-revealing'); openPlayer(); }
    }, out);
  }
  // wait for the page (and its fonts); when both it and the animation are done, move on
  let pageReady = false;
  const tryEnd = () => { if (pageReady && loaderDone) setTimeout(afterLoad, 350); };
  const markReady = () => { pageReady = true; tryEnd(); };
  const fontsReady = document.fonts && document.fonts.ready
    ? Promise.all([document.fonts.ready, document.fonts.load('20px "Brygada 1918"').catch(() => {})])
    : Promise.resolve();
  if (document.readyState === 'complete') fontsReady.then(markReady);
  else window.addEventListener('load', () => fontsReady.then(markReady), { once: true });
  setTimeout(markReady, 12000);                     // a stalled network must not keep the loading screen forever
  playLoader(loaders.land); playLoader(loaders.port);
  setTimeout(() => { loaderDone = true; tryEnd(); }, LOAD_END);
  loadScreen.addEventListener('click', afterLoad);  // tap to skip
  landLoad.addEventListener('click', afterLoad);

  /* ---------- Metronome / tuner (from the library) ---------- */
  const metro = $('metro');
  const M = { mode: 'metro', bpm: 92, hz: 442, running: false };
  const PIV = [180, 141.8], R = 47;                       // dial pivot and radius (Figma)
  const NS = SVGNS;
  const needle = $('mNeedle'), baseL = $('mBaseL'), baseR = $('mBaseR'), fan = $('mFan'), trail = $('mTrail');
  const ray = (deg, r = R) => { const a = deg * Math.PI / 180; return [PIV[0] + Math.cos(a) * r, PIV[1] - Math.sin(a) * r]; };
  const line = (deg, cls, op) => {
    const l = document.createElementNS(NS, 'line'), [x, y] = ray(deg);
    l.setAttribute('x1', PIV[0]); l.setAttribute('y1', PIV[1]); l.setAttribute('x2', x.toFixed(1)); l.setAttribute('y2', y.toFixed(1));
    if (op != null) l.style.opacity = op; return l;
  };
  // the fixed fan: metronome — strokes on the left (Figma), tuner — both sides
  const FAN_L = [172, 163, 153, 143, 133, 124, 115, 106, 98], FAN_R = FAN_L.map((d) => 180 - d);
  function drawFan() {
    fan.textContent = ''; fan.setAttribute('class', 'm-fan');
    if (M.running && M.mode === 'metro') return;          // while beating, the trail draws the strokes
    (M.mode === 'tuner' ? FAN_L.concat(FAN_R) : FAN_L).forEach((d) => fan.appendChild(line(d)));
  }
  const setNeedle = (deg) => needle.setAttribute('transform', `rotate(${(90 - deg).toFixed(2)} ${PIV[0]} ${PIV[1]})`);
  function syncMetro() {
    metro.dataset.mode = M.mode;
    $('mBpm').textContent = M.bpm; $('mHz').textContent = M.hz;
    metro.classList.toggle('is-running', M.running);
    drawFan();
    if (!M.running) {
      trail.textContent = ''; setNeedle(90);
      [baseL, baseR, needle].forEach((e) => e.classList.remove('is-red'));
      $('mNote').textContent = 'a';
    }
  }
  // Metronome: the needle swings the full 180°, from one red side to the other, once per beat,
  // drawing a fading fan of strokes behind it; a soft click on every beat.
  let actx = null, raf = 0, t0 = 0, lastBeat = -1, trailPts = [];
  function click(accent) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = accent ? 1500 : 1000; g.gain.setValueAtTime(0.0001, actx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.35, actx.currentTime + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.06);
      o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.07);
    } catch (e) {}
  }
  function beatLoop(now) {
    if (!M.running || M.mode !== 'metro') return;
    const beat = 60000 / M.bpm, t = (now - t0) / beat, n = Math.floor(t), f = t - n;
    const ease = 0.5 - Math.cos(f * Math.PI) / 2;                 // slows at each side, like a pendulum
    const deg = n % 2 === 0 ? 180 - ease * 180 : ease * 180;      // left → right, then back
    setNeedle(deg);
    if (n !== lastBeat) { lastBeat = n; click(n % 4 === 0); }
    // red sides: the side the needle has just reached glows red for a moment
    baseL.classList.toggle('is-red', deg > 160); baseR.classList.toggle('is-red', deg < 20);
    trailPts.push([now, deg]); trailPts = trailPts.filter((p) => now - p[0] < beat * 0.55);
    trail.textContent = ''; trail.setAttribute('class', 'm-trail');
    for (let i = 0; i < trailPts.length; i += 3) trail.appendChild(line(trailPts[i][1], '', (1 - (now - trailPts[i][0]) / (beat * 0.55)).toFixed(2)));
    raf = requestAnimationFrame(beatLoop);
  }
  // Tuner: listens through the microphone, finds the pitch and shows how far it is from the nearest note
  // (A = the hertz shown). The needle leans left (flat) or right (sharp); in tune it and the line turn red.
  const NOTES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
  let mic = null, analyser = null, buf = null, shown = 90, tick = 0, lastF = 0;
  // Pitch from the microphone: normalised autocorrelation, first strong peak after the first dip, refined
  // between samples — steady for a singing voice as well as an instrument (about 60 – 1500 Hz).
  function pitch() {
    analyser.getFloatTimeDomainData(buf);
    const N = buf.length;
    let rms = 0; for (let i = 0; i < N; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / N);
    if (rms < 0.004) return 0;                                    // quiet: nothing to show
    const sr = actx.sampleRate, minL = Math.floor(sr / 1500), maxL = Math.min(Math.floor(sr / 60), N >> 1);
    const W = N - maxL, c = new Float32Array(maxL + 1);
    let e0 = 0; for (let i = 0; i < W; i++) e0 += buf[i] * buf[i];
    for (let L = 0; L <= maxL; L++) {
      let s = 0, e1 = 0;
      for (let i = 0; i < W; i++) { s += buf[i] * buf[i + L]; e1 += buf[i + L] * buf[i + L]; }
      c[L] = s / (Math.sqrt(e0 * e1) || 1);
    }
    let L = minL; while (L < maxL && c[L] > 0.2) L++;              // past the first dip
    let best = -1, bestL = 0;
    for (; L < maxL; L++) { if (c[L] > best) { best = c[L]; bestL = L; } else if (best > 0.85 && c[L] < best - 0.1) break; }
    if (best < 0.6 || !bestL) return 0;                           // not a clear tone
    const a0 = c[bestL - 1], b0 = c[bestL], d0 = c[bestL + 1] || b0;
    const shift = (a0 - d0) / (2 * (a0 - 2 * b0 + d0) || 1);
    return sr / (bestL + (Math.abs(shift) < 1 ? shift : 0));
  }
  function tuneLoop() {
    if (!M.running || M.mode !== 'tuner') return;
    tick = (tick + 1) % 3;                                         // listen ~20 times a second
    if (tick === 0) lastF = analyser ? pitch() : 0;
    const f = lastF;
    let target = 90;
    if (f) {
      const n = 12 * Math.log2(f / M.hz), near = Math.round(n), cents = (n - near) * 100;
      $('mNote').textContent = NOTES[((near + 9) % 12 + 12) % 12];
      target = 90 - Math.max(-50, Math.min(50, cents)) * 1.7;          // ±50 cents → ±85°
      const inTune = Math.abs(cents) < 5;
      [needle, baseL, baseR].forEach((e) => e.classList.toggle('is-red', inTune));
    }
    if (!f) target = shown + (90 - shown) * 0.04;                    // silence: drift gently back to the middle
    shown += (target - shown) * 0.2; setNeedle(shown);
    raf = requestAnimationFrame(tuneLoop);
  }
  async function start() {
    stop(); if (M.mode === 'tuner') toneOff(); M.running = true; syncMetro();
    if (M.mode === 'metro') { t0 = performance.now(); lastBeat = -1; trailPts = []; raf = requestAnimationFrame(beatLoop); return; }
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') await actx.resume();
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } });
      analyser = actx.createAnalyser(); analyser.fftSize = 4096; buf = new Float32Array(analyser.fftSize);
      actx.createMediaStreamSource(mic).connect(analyser);
    } catch (e) { analyser = null; $('mNote').textContent = 'no mic'; }
    shown = 90; raf = requestAnimationFrame(tuneLoop);
  }
  function stop() {
    M.running = false; cancelAnimationFrame(raf); if (M.mode !== 'tuner') toneOff();
    if (mic) { mic.getTracks().forEach((t) => t.stop()); mic = null; analyser = null; }
    syncMetro();
  }
  let repeat = 0;
  function act(m) {
    if (m === 'mode-metro' || m === 'mode-tuner') { const want = m.slice(5); if (M.mode !== want) { stop(); M.mode = want; syncMetro(); } return; }
    if (m === 'bpm+' || m === 'bpm-') { if (M.mode !== 'metro') { stop(); M.mode = 'metro'; } M.bpm = Math.max(30, Math.min(240, M.bpm + (m === 'bpm+' ? 1 : -1))); syncMetro(); return; }
    if (m === 'hz+' || m === 'hz-') { if (M.mode !== 'tuner') { stop(); M.mode = 'tuner'; } M.hz = Math.max(430, Math.min(450, M.hz + (m === 'hz+' ? 1 : -1))); syncMetro(); if (tone) toneOn(); return; }
    if (m === 'play') start();
    if (m === 'stop') stop();
    if (m === 'dial' && M.mode === 'tuner') { if (tone) toneOff(); else toneOn(); }
  }
  // Reference A: tap the dial in the tuner to sound the A (at the hertz shown); tap again to stop it
  let tone = null;
  function toneOn() {
    toneOff();
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine'; o.frequency.value = M.hz;
      g.gain.setValueAtTime(0.0001, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.25, actx.currentTime + 0.08);
      o.connect(g).connect(actx.destination); o.start(); tone = { o, g };
      metro.classList.add('is-sounding');
    } catch (e) {}
  }
  function toneOff() {
    if (!tone) return;
    try { tone.g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.08); tone.o.stop(actx.currentTime + 0.1); } catch (e) {}
    tone = null; metro.classList.remove('is-sounding');
  }
  // Drag the panel anywhere over the sheet; a tap (no drag) presses the button under the finger
  let drag = null;
  metro.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.metro__x')) return;
    e.preventDefault();
    const hit = e.target.closest('.m-hit');
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, l: metro.offsetLeft, t: metro.offsetTop, moved: false, hit };
    try { metro.setPointerCapture(e.pointerId); } catch (err) {}
    const m = hit && hit.dataset.m;
    if (m && /[+-]$/.test(m)) {                       // + / − and the arrows act at once, and repeat while held
      act(m); drag.done = true;
      clearInterval(repeat); drag.hold = setTimeout(() => { if (drag && !drag.moved) repeat = setInterval(() => act(m), 90); }, 450);
    }
  });
  metro.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const z = metro.getBoundingClientRect().width / metro.offsetWidth || 1;
    const dx = (e.clientX - drag.x) / z, dy = (e.clientY - drag.y) / z;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    if (!drag.moved) { drag.moved = true; clearTimeout(drag.hold); clearInterval(repeat); metro.classList.add('is-dragging'); }
    const lift = parseFloat(getComputedStyle(metro).getPropertyValue('--lift')) || 0;
    const W = stage.offsetWidth || 834, H = (parseFloat(ui.style.height) || 1194) - lift, maxL = W - 371, maxT = H - 184;   // stays on the visible sheet (the X sticks out 35px on the left)
    metro.style.left = Math.max(35, Math.min(maxL + 0.8, drag.l + dx)) + 'px';
    metro.style.top = Math.max(0, Math.min(maxT, drag.t + dy)) + 'px';
  });
  const endDrag = (e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    clearTimeout(drag.hold); clearInterval(repeat);
    if (!drag.moved && !drag.done && drag.hit && e && e.type === 'pointerup') act(drag.hit.dataset.m);
    metro.classList.remove('is-dragging'); drag = null;
  };
  metro.addEventListener('pointerup', endDrag);
  metro.addEventListener('pointercancel', endDrag);
  $('metroX').addEventListener('click', () => { stop(); toneOff(); metro.hidden = true; });
  const openMetro = () => {          // opens at the top, beside the pencil box / eraser column
    openDrawer(false); metro.style.left = ''; metro.style.top = ''; metro.hidden = false; syncMetro();
  };
  $('metroBtn').addEventListener('click', openMetro);
  $('barMetroBtn').addEventListener('click', () => { if (metro.hidden) openMetro(); else $('metroX').click(); });   // on its side: in the bar
  syncMetro();

  /* ---------- Init ---------- */
  score.addEventListener('loadedmetadata', fit);
  fit();
})();
