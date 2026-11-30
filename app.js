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

  /* ---------- Annotation (pencil) ---------- */
  const STORE = 'q.annotations.dvorak8.oboe2';
  const canvas = $('ink'), ctx = canvas.getContext('2d');
  const editBtn = $('editBtn'), tools = $('tools');
  let tool = 'pen', drawing = false, last = null, saved = null;

  try { saved = localStorage.getItem(STORE); } catch (e) {}

  function resizeInk() {
    const w = canvas.offsetWidth, h = canvas.offsetHeight;
    if (!w || !h) return;
    const ratio = 2;
    if (canvas.width === w * ratio && canvas.height === h * ratio) return;
    const snapshot = canvas.width ? canvas.toDataURL() : saved;
    canvas.width = w * ratio; canvas.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (snapshot) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, w, h);
      img.src = snapshot;
    }
  }
  function save() {
    try { localStorage.setItem(STORE, canvas.toDataURL()); } catch (e) {}
  }

  editBtn.onclick = () => {
    const on = editBtn.getAttribute('aria-pressed') !== 'true';
    editBtn.setAttribute('aria-pressed', String(on));
    document.body.classList.toggle('is-editing', on);
    tools.hidden = !on;
  };
  tools.querySelectorAll('[data-tool]').forEach((b) => {
    b.onclick = () => {
      tool = b.dataset.tool;
      tools.querySelectorAll('[data-tool]').forEach((x) => x.classList.toggle('is-active', x === b));
    };
  });
  $('clearBtn').onclick = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    save();
  };

  // Convert a pointer event to canvas coordinates (accounts for zoom)
  function pt(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (canvas.offsetWidth / r.width),
      y: (e.clientY - r.top) * (canvas.offsetHeight / r.height),
      p: e.pressure || 0.5,
    };
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!document.body.classList.contains('is-editing')) return;
    drawing = true; last = pt(e);
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = pt(e);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (tool === 'erase') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = 22;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = '#1a3cff';
      ctx.lineWidth = 1.2 + p.p * 2.6;
    }
    ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last = p;
  });
  const end = () => { if (drawing) { drawing = false; save(); } };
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
