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
     Drawing lives on its own layer above the score video, so the eraser
     only ever removes annotations — never the printed music. */
  const STORE = 'q.annotations.dvorak8.oboe2';
  const PREFS = 'q.pen.prefs';
  const canvas = $('ink'), ctx = canvas.getContext('2d');
  const live = $('inkLive'), lctx = live.getContext('2d');   // stroke in progress
  const editBtn = $('editBtn'), tools = $('tools');
  const RATIO = 2;
  let tool = 'pen', color = '#000000', opacity = 1;
  let drawing = false, last = null, saved = null;

  try { saved = localStorage.getItem(STORE); } catch (e) {}
  try {
    const pr = JSON.parse(localStorage.getItem(PREFS) || '{}');
    if (pr.color) color = pr.color;
    if (pr.opacity) opacity = pr.opacity;
  } catch (e) {}

  function resizeInk() {
    const w = canvas.offsetWidth, h = canvas.offsetHeight;
    if (!w || !h) return;
    if (canvas.width === w * RATIO && canvas.height === h * RATIO) return;
    const snapshot = canvas.width > 300 ? canvas.toDataURL() : saved;
    for (const c of [canvas, live]) {
      c.width = w * RATIO; c.height = h * RATIO;
      c.getContext('2d').setTransform(RATIO, 0, 0, RATIO, 0, 0);
    }
    if (snapshot) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, w, h);
      img.src = snapshot;
    }
  }
  function save() {
    try { localStorage.setItem(STORE, canvas.toDataURL()); } catch (e) {}
  }
  function savePrefs() {
    try { localStorage.setItem(PREFS, JSON.stringify({ color, opacity })); } catch (e) {}
  }

  // Reflect current choices in the tool column
  function syncTools() {
    tools.querySelectorAll('[data-tool]').forEach((x) => x.classList.toggle('is-active', x.dataset.tool === tool));
    tools.querySelectorAll('[data-color]').forEach((x) => x.classList.toggle('is-active', x.dataset.color === color));
    tools.querySelectorAll('[data-opacity]').forEach((x) => {
      x.classList.toggle('is-active', +x.dataset.opacity === opacity);
      x.style.setProperty('--c', color);
    });
    tools.classList.toggle('is-erasing', tool === 'erase');
  }

  editBtn.onclick = () => {
    const on = editBtn.getAttribute('aria-pressed') !== 'true';
    editBtn.setAttribute('aria-pressed', String(on));
    document.body.classList.toggle('is-editing', on);
    tools.hidden = !on;
  };
  tools.querySelectorAll('[data-tool]').forEach((b) => {
    b.onclick = () => { tool = b.dataset.tool; syncTools(); };
  });
  tools.querySelectorAll('[data-color]').forEach((b) => {
    b.onclick = () => { color = b.dataset.color; tool = 'pen'; savePrefs(); syncTools(); };
  });
  tools.querySelectorAll('[data-opacity]').forEach((b) => {
    b.onclick = () => { opacity = +b.dataset.opacity; tool = 'pen'; savePrefs(); syncTools(); };
  });
  $('clearBtn').onclick = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    save();
  };
  syncTools();

  // Convert a pointer event to canvas coordinates (accounts for zoom)
  function pt(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (canvas.offsetWidth / r.width),
      y: (e.clientY - r.top) * (canvas.offsetHeight / r.height),
      p: e.pressure || 0.5,
    };
  }
  function segment(c, a, b, width) {
    c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = width;
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!document.body.classList.contains('is-editing')) return;
    drawing = true; last = pt(e);
    canvas.setPointerCapture(e.pointerId);
    if (tool === 'pen') {
      // A stroke is drawn opaque on the live layer and shown at the chosen
      // opacity, so overlapping segments don't build up darker spots.
      lctx.clearRect(0, 0, live.width, live.height);
      lctx.strokeStyle = color;
      live.style.opacity = opacity;
      segment(lctx, last, { x: last.x + 0.01, y: last.y }, 1.2 + last.p * 2.6);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = pt(e);
    if (tool === 'erase') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 1;
      segment(ctx, last, p, 22);
      ctx.globalCompositeOperation = 'source-over';
    } else {
      segment(lctx, last, p, 1.2 + p.p * 2.6);
    }
    last = p;
  });
  const end = () => {
    if (!drawing) return;
    drawing = false;
    if (tool === 'pen') {
      // Commit the finished stroke onto the annotation layer
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = opacity;
      ctx.drawImage(live, 0, 0);
      ctx.restore();
      lctx.clearRect(0, 0, live.width, live.height);
    }
    save();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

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
