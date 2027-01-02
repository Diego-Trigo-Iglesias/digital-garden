import { createGlyphAtlas } from './glyphAtlas.js';
import { FLOWERS, DESKTOP_GLYPHS } from './models.js';
import { createGeometryLoader } from './geometryLoader.js';
import { RoseRenderer } from './renderer.js';

const canvas = document.getElementById('stage');
const params = new URLSearchParams(location.search);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const TOTAL_FRAMES = 450;
const SCENE_DURATION = 15; // 450 fotogramas a 30 fps
const GROW_START = 0.02;
const GROW_SPAN = 0.42; // 0.02 -> 0.44: la flor nace de la tierra
const BLOOM_START = 0.42;
const BLOOM_SPAN = 0.44; // 0.42 -> 0.86: el brote se abre
const BLOOM_END = BLOOM_START + BLOOM_SPAN;
const BASE_PITCH = 0.48;

const ZOOM_MIN = 0.55;
const ZOOM_MAX = 1.55;
const PITCH_MIN = -0.34;
const PITCH_MAX = 0.42;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (x) => x * x * (3 - 2 * x);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SWITCH_FADE_MS = 220;
const SWITCH_START = 0.62; // al cambiar de flor, brota ya crecida y se abre en unos segundos

function fail(err) {
  console.error(err);
  document.body.classList.add('has-error');
  const box = document.getElementById('err');
  const title = document.createElement('strong');
  title.textContent = 'No se pudo iniciar la escena';
  const msg = document.createElement('p');
  msg.textContent = String(err && err.message ? err.message : err);
  box.replaceChildren(title, msg);
  box.hidden = false;
  const boot = document.getElementById('boot');
  if (boot) boot.style.display = 'none';
}

try {
  // -------------------------------------------------------------------------
  // Escena y galería de flores
  // -------------------------------------------------------------------------
  const atlas = createGlyphAtlas();
  const small = Math.min(innerWidth, innerHeight) < 620 || /Mobi|Android/i.test(navigator.userAgent);
  const defaultCount = small ? Math.round(DESKTOP_GLYPHS * 0.56) : DESKTOP_GLYPHS;
  // Un enlace con ?glyphs=abc o =10000000 no debe dejar la escena en negro ni colgar la pestaña.
  const targetCount = clamp(Math.round(Number(params.get('glyphs'))) || defaultCount, 1000, DESKTOP_GLYPHS * 2);

  const roseCfg = {};
  if (params.has('a')) roseCfg.A = Number(params.get('a'));
  if (params.has('thmin')) roseCfg.TH_MIN = Number(params.get('thmin')) * Math.PI;
  if (params.has('thmax')) roseCfg.TH_MAX = Number(params.get('thmax')) * Math.PI;
  if (params.has('ys')) { roseCfg.Y_SCALE = Number(params.get('ys')); roseCfg.SCALE = 1.24; }
  if (params.has('sc')) roseCfg.SCALE = Number(params.get('sc'));

  const requested = params.get('flor');
  const initialId = FLOWERS.some((f) => f.id === requested) ? requested : FLOWERS[0].id;
  let activeId = initialId;
  let activeModel = FLOWERS.find((f) => f.id === activeId);
  // Geometry is built in a worker, so the first frame never blocks the main
  // thread; the loader caches by id and falls back to a sync build.
  const loader = createGeometryLoader({ targetCount, glyphPool: atlas.pool, rose: roseCfg });
  let geometry = await loader.load(activeId);

  const renderer = new RoseRenderer(canvas, atlas, geometry, { palette: activeModel.palette });
  // shortcut: al recuperar el contexto WebGL se recarga la página (la flor vuelve a nacer);
  // reconstruir los recursos de GPU en caliente solo merece la pena si se quiere conservar el estado.
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => location.reload());

  // -------------------------------------------------------------------------
  // Estado de la pieza
  // -------------------------------------------------------------------------
  // Each species brings its own framing and light so the head always fits.
  function framingFor(model) {
    return {
      targetY: model.view?.targetY ?? -1.69,
      zoom: model.view?.zoom ?? 1,
      brightness: model.render?.brightness ?? 1,
      bloomStrength: model.render?.bloomStrength ?? 0.36,
      exposure: model.render?.exposure ?? 1.25,
    };
  }

  const initialLook = framingFor(activeModel);
  const state = {
    timeline: params.has('t') ? Number(params.get('t')) : (reduceMotion ? 0.9 : 0),
    playing: !params.has('pause') && !reduceMotion,
    autoRotate: !reduceMotion,
    userYaw: params.has('yaw') ? Number(params.get('yaw')) : 0,
    userPitch: params.has('pitch') ? Number(params.get('pitch')) : 0,
    zoom: params.has('zoom') ? Number(params.get('zoom')) : initialLook.zoom,
    targetY: params.has('target') ? Number(params.get('target')) : initialLook.targetY,
    brightness: initialLook.brightness,
    bloomStrength: initialLook.bloomStrength,
    exposure: initialLook.exposure,
  };

  // Frame-to-frame state shared by the gallery, the readout and the orbit.
  let switching = false;
  let viewTween = null;
  let lastP = -1;
  let lastPctText = '';

  // -------------------------------------------------------------------------
  // Interfaz
  // -------------------------------------------------------------------------
  const ui = {
    pct: document.getElementById('pctOut'),
    timeline: document.getElementById('timeline'),
    scrub: document.getElementById('scrub'),
    play: document.getElementById('play'),
    fullscreen: document.getElementById('fullscreen'),
    hideHud: document.getElementById('hideHud'),
    showHud: document.getElementById('showHud'),
    hint: document.getElementById('hint'),
    sub: document.querySelector('.brand .sub'),
  };
  const picker = document.getElementById('picker');
  const pickerButtons = new Map();

  if (params.get('ui') === '0') document.body.classList.add('hud-off', 'clean-capture');
  if (window.matchMedia('(hover: none)').matches) {
    ui.hint.classList.add('is-touch');
    ui.hint.innerHTML = 'Desliza para girar · Pellizca para acercar<span>Doble toque para centrar</span>';
  }
  let hintDismissed = false;
  function dismissHint() {
    if (hintDismissed) return;
    hintDismissed = true;
    document.body.classList.add('has-interacted');
  }

  // -------------------------------------------------------------------------
  // Galería: botones, tema y cambio de flor
  // -------------------------------------------------------------------------
  function applyTheme(model) {
    const t = model.theme;
    const s = document.documentElement.style;
    s.setProperty('--pink', t.pink);
    s.setProperty('--pink-hot', t.hot);
    s.setProperty('--pink-pale', t.pale);
    s.setProperty('--a1', t.a1);
    s.setProperty('--a2', t.a2);
    s.setProperty('--a3', t.a3);
    s.setProperty('--accent-glow', t.glow);
    s.setProperty('--accent-glow-soft', t.glowSoft);
    s.setProperty('--on-accent', t.onAccent);
  }

  function syncChrome() {
    const idx = FLOWERS.indexOf(activeModel);
    ui.sub.textContent = 'objeto 00' + (idx + 1) + ' · ' + activeModel.kicker;
    document.title = 'Digital Garden — ' + activeModel.kicker + ' de glifos';
    pickerButtons.forEach((btn, key) => {
      const on = key === activeId;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
    });
    const activeBtn = pickerButtons.get(activeId);
    if (activeBtn && picker.scrollWidth > picker.clientWidth + 4) {
      const left = activeBtn.offsetLeft - (picker.clientWidth - activeBtn.offsetWidth) / 2;
      picker.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
    }
  }

  for (const model of FLOWERS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'flower-btn';
    btn.setAttribute('role', 'tab');
    btn.dataset.flower = model.id;
    btn.innerHTML = model.icon + '<span>' + model.name + '</span>';
    btn.addEventListener('click', () => selectFlower(model.id));
    picker.appendChild(btn);
    pickerButtons.set(model.id, btn);
  }

  function applyFlower(id, next) {
    const model = FLOWERS.find((f) => f.id === id);
    if (!model) return;
    activeId = id;
    activeModel = model;
    geometry = next;
    renderer.setGeometry(next);
    renderer.setPalette(model.palette);
    applyTheme(model);
    syncChrome();
    const look = framingFor(model);
    if (!params.has('target')) state.targetY = look.targetY;
    if (!params.has('zoom')) state.zoom = look.zoom;
    state.userYaw = 0;
    state.userPitch = 0;
    viewTween = null;
    state.brightness = look.brightness;
    state.bloomStrength = look.bloomStrength;
    state.exposure = look.exposure;
    state.timeline = reduceMotion ? 0.9 : SWITCH_START;
    lastP = -1;
    lastPctText = '';
    if (!reduceMotion) setPlaying(true);
    syncReadout(clamp((state.timeline - GROW_START) / (BLOOM_END - GROW_START), 0, 1), true);
  }

  function revealStage() {
    requestAnimationFrame(() => {
      switching = false;
      document.body.classList.remove('is-switching');
    });
  }

  async function selectFlower(id) {
    if (id === activeId || switching) return;
    if (!FLOWERS.some((f) => f.id === id)) return;
    // Cross-fade instead of popping: fade out, swap while hidden, fade in.
    const fade = reduceMotion ? 0 : SWITCH_FADE_MS;
    switching = true;
    document.body.classList.add('is-switching');
    try {
      const cached = loader.peek(id);
      const next = cached || (await Promise.all([loader.load(id), wait(fade)]))[0];
      if (cached) await wait(fade);
      if (id !== activeId) applyFlower(id, next);
    } catch (err) {
      console.error(err);
    } finally {
      revealStage();
    }
  }

  picker.addEventListener('keydown', (event) => {
    if (event.code !== 'ArrowLeft' && event.code !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    const dir = event.code === 'ArrowRight' ? 1 : -1;
    const idx = FLOWERS.findIndex((f) => f.id === activeId);
    const next = FLOWERS[(idx + dir + FLOWERS.length) % FLOWERS.length];
    selectFlower(next.id);
    const btn = pickerButtons.get(next.id);
    if (btn) btn.focus();
  });

  applyTheme(activeModel);
  syncChrome();

  // -------------------------------------------------------------------------
  // Lectura de la floración
  // -------------------------------------------------------------------------
  let scrubbing = false;
  let resumeAfterScrub = false;

  function syncReadout(progressU, force) {
    const pctText = Math.round(progressU * 100) + '%';
    if (force || pctText !== lastPctText) {
      lastPctText = pctText;
      ui.pct.textContent = pctText;
      ui.timeline.setAttribute('aria-valuetext', pctText);
    }
    if (!scrubbing && Math.abs(progressU - lastP) > 0.0003) {
      lastP = progressU;
      ui.timeline.value = String(progressU);
      ui.scrub.style.setProperty('--p', progressU.toFixed(4));
    }
  }

  function setPlaying(next) {
    state.playing = next;
    ui.play.classList.toggle('is-paused', !next);
    ui.play.setAttribute('aria-label', next ? 'Pausar floración' : 'Reanudar floración');
    ui.play.title = next ? 'Pausar (Espacio)' : 'Reproducir (Espacio)';
  }

  function togglePlay() {
    setPlaying(!state.playing);
  }

  function timelineFromProgress(u) {
    return GROW_START + clamp(u, 0, 1) * (BLOOM_END - GROW_START);
  }

  function nudge(delta) {
    state.timeline = (state.timeline + delta + 1) % 1;
  }

  function setHud(off) {
    document.body.classList.toggle('hud-off', off);
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
    } else if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }

  // -------------------------------------------------------------------------
  // Controles del dock
  // -------------------------------------------------------------------------
  ui.play.addEventListener('click', togglePlay);
  setPlaying(state.playing);

  ui.timeline.addEventListener('pointerdown', () => {
    scrubbing = true;
    resumeAfterScrub = state.playing;
    setPlaying(false);
    ui.scrub.classList.add('is-dragging');
  });

  ui.timeline.addEventListener('input', () => {
    const u = Number(ui.timeline.value);
    state.timeline = timelineFromProgress(u);
    lastP = u;
    ui.scrub.style.setProperty('--p', u.toFixed(4));
    syncReadout(u, false);
  });

  function endScrub() {
    if (!scrubbing) return;
    scrubbing = false;
    ui.scrub.classList.remove('is-dragging');
    if (resumeAfterScrub) {
      resumeAfterScrub = false;
      setPlaying(true);
    }
  }
  ui.timeline.addEventListener('pointerup', endScrub);
  ui.timeline.addEventListener('pointercancel', endScrub);
  ui.timeline.addEventListener('blur', endScrub);

  if (!document.documentElement.requestFullscreen || document.fullscreenEnabled === false) ui.fullscreen.hidden = true;
  ui.fullscreen.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement;
    ui.fullscreen.classList.toggle('is-on', on);
    ui.fullscreen.setAttribute('aria-label', on ? 'Salir de pantalla completa' : 'Pantalla completa');
  });

  ui.hideHud.addEventListener('click', () => setHud(true));
  ui.showHud.addEventListener('click', () => setHud(false));

  // -------------------------------------------------------------------------
  // Órbita, zoom y gestos sobre el lienzo
  // -------------------------------------------------------------------------
  const pointers = new Map();
  let pinchDist = 0;
  let lastTap = 0;

  function resetView() {
    dismissHint();
    viewTween = {
      t: 0,
      from: { yaw: state.userYaw, pitch: state.userPitch, zoom: state.zoom },
      toZoom: framingFor(activeModel).zoom,
    };
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(event.pointerId); } catch (err) { /* puntero sintético */ }
    }
    pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      moved: 0,
      t0: performance.now(),
    });
    viewTween = null;
    canvas.classList.add('is-dragging');
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    const p = pointers.get(event.pointerId);
    if (!p) return;
    const dx = event.clientX - p.x;
    const dy = event.clientY - p.y;
    p.x = event.clientX;
    p.y = event.clientY;
    p.moved += Math.abs(dx) + Math.abs(dy);
    if (p.moved > 8 || pointers.size > 1) dismissHint();
    if (pointers.size === 1) {
      state.userYaw -= dx * 0.0055;
      state.userPitch = clamp(state.userPitch + dy * 0.0038, PITCH_MIN, PITCH_MAX);
    } else if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchDist > 0 && d > 0) {
        state.zoom = clamp(state.zoom * (pinchDist / d), ZOOM_MIN, ZOOM_MAX);
      }
      pinchDist = d;
    }
  });

  function endPointer(event) {
    const p = pointers.get(event.pointerId);
    if (!p) return;
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinchDist = 0;
    if (pointers.size === 0) canvas.classList.remove('is-dragging');
    if (event.pointerType === 'touch' && p.moved < 12 && performance.now() - p.t0 < 260) {
      const now = performance.now();
      if (now - lastTap < 340) {
        resetView();
        lastTap = 0;
      } else {
        lastTap = now;
      }
    }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('dblclick', resetView);

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    dismissHint();
    viewTween = null;
    state.zoom = clamp(state.zoom * Math.exp(event.deltaY * 0.0011), ZOOM_MIN, ZOOM_MAX);
  }, { passive: false });

  // -------------------------------------------------------------------------
  // Teclado
  // -------------------------------------------------------------------------
  addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    const tag = event.target && event.target.tagName;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.code === 'Space') {
      if (tag === 'BUTTON' || tag === 'INPUT') return;
      event.preventDefault();
      togglePlay();
    } else if (event.code === 'ArrowLeft') {
      event.preventDefault();
      nudge(-3 / TOTAL_FRAMES);
    } else if (event.code === 'ArrowRight') {
      event.preventDefault();
      nudge(3 / TOTAL_FRAMES);
    } else if (event.code === 'KeyR') {
      resetView();
    } else if (event.code === 'KeyH') {
      setHud(!document.body.classList.contains('hud-off'));
    } else if (event.code === 'KeyF') {
      toggleFullscreen();
    } else if (event.code.indexOf('Digit') === 0 && tag !== 'INPUT') {
      const n = Number(event.code.slice(5));
      if (n >= 1 && n <= FLOWERS.length) selectFlower(FLOWERS[n - 1].id);
    }
  });

  // -------------------------------------------------------------------------
  // Tamaño del lienzo y bandas del HUD
  // -------------------------------------------------------------------------
  // Measured from the real DOM so wrapped selectors and notches never cover
  // the flower.
  let topBand = 130;
  let bottomBand = 86;
  function measureBands() {
    const top = document.querySelector('.top');
    const dock = document.querySelector('.dock');
    if (top) topBand = Math.round(top.getBoundingClientRect().bottom + 8);
    if (dock) bottomBand = Math.round(innerHeight - dock.getBoundingClientRect().top + 8);
  }
  function resize() {
    const cssW = innerWidth;
    const cssH = innerHeight;
    let dpr = Math.min(devicePixelRatio || 1, 2);
    const maxPixels = 2.6e6;
    if (cssW * cssH * dpr * dpr > maxPixels) dpr = Math.sqrt(maxPixels / (cssW * cssH));
    dpr = Math.max(0.6, dpr); // con 1 como suelo, el tope de píxeles no actuaba en 4K
    renderer.resize(cssW, cssH, dpr);
    measureBands();
  }
  addEventListener('resize', resize);
  resize();
  const dockEl = document.querySelector('.dock');
  if (dockEl) dockEl.addEventListener('transitionend', measureBands);
  if (window.ResizeObserver) {
    const bandsObserver = new ResizeObserver(measureBands);
    bandsObserver.observe(document.querySelector('.top'));
    if (dockEl) bandsObserver.observe(dockEl);
  }

  // Warm the other flowers one at a time in the worker after the first bloom
  // has settled, so a click is never queued behind the whole gallery.
  if (!small) {
    const rest = FLOWERS.map((f) => f.id).filter((id) => id !== activeId);
    const warmNext = (index) => {
      if (index >= rest.length) return;
      loader
        .load(rest[index])
        .catch((err) => console.warn(err))
        .finally(() => setTimeout(() => warmNext(index + 1), 700));
    };
    setTimeout(() => warmNext(0), 1200);
  }

  // -------------------------------------------------------------------------
  // Bucle principal
  // -------------------------------------------------------------------------
  let last = performance.now();
  let simTime = 0;
  let ready = false;

  // Reused every frame by the renderer: no per-frame state allocation.
  const frameState = {
    time: 0,
    bloom: 0,
    grow: 0,
    presence: 0,
    pulse: 0,
    breath: 0,
    sway: 0,
    brightness: 1,
    yaw: 0,
    pitch: 0,
    zoom: 1,
    shiftPx: 0,
    targetY: 0,
    bloomStrength: 0.36,
    exposure: 1.25,
    settle: 0,
  };

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (!reduceMotion) simTime += dt; // con movimiento reducido la flor queda quieta de verdad

    if (state.playing) {
      state.timeline += dt / SCENE_DURATION;
      if (state.timeline >= 1) state.timeline -= 1;
    }
    const p = state.timeline;
    const growU = clamp((p - GROW_START) / GROW_SPAN, 0, 1);
    const bloomU = clamp((p - BLOOM_START) / BLOOM_SPAN, 0, 1);
    const progressU = clamp((p - GROW_START) / (BLOOM_END - GROW_START), 0, 1);
    const bloom = ease(bloomU);
    const settle = reduceMotion ? 0 : Math.max(0, p - BLOOM_END);
    const presence = Math.min(1, p / 0.03) * (1 - Math.min(1, Math.max(0, (p - 0.955) / 0.045)));

    if (viewTween) {
      viewTween.t = Math.min(1, viewTween.t + dt / 0.55);
      const k = ease(viewTween.t);
      state.userYaw = viewTween.from.yaw * (1 - k);
      state.userPitch = viewTween.from.pitch * (1 - k);
      state.zoom = viewTween.from.zoom + (viewTween.toZoom - viewTween.from.zoom) * k;
      if (viewTween.t >= 1) viewTween = null;
    }

    // Smooth breathing pulse: a soft swell with zero slope at the start and
    // end of each cycle, so the open flower never snaps from rest to a beat.
    const beat = 0.5 - 0.5 * Math.cos(simTime * 0.9 * Math.PI * 2);
    const pulse = beat * beat;
    const breath = 0.5 + 0.5 * Math.sin(simTime * 0.85);
    const sway = Math.sin(simTime * 0.55) * 0.085 + Math.sin(simTime * 0.21 + 1.0) * 0.04;

    const idleYaw = state.autoRotate ? Math.sin(simTime * 0.22) * 0.26 : 0;
    const pitch = BASE_PITCH + state.userPitch;

    // Reserve the HUD bands (top selector, bottom dock) so the flower head
    // never hides behind the chrome on small screens.
    const avail = Math.max(0.4, (innerHeight - topBand - bottomBand) / innerHeight);
    const fit = Math.max(1, 0.84 / avail);
    const shiftPx = (topBand - bottomBand) / 2;

    frameState.time = simTime;
    frameState.bloom = bloom;
    frameState.grow = growU;
    frameState.presence = presence;
    frameState.pulse = pulse;
    frameState.breath = breath;
    frameState.sway = sway;
    frameState.brightness = state.brightness;
    frameState.yaw = idleYaw + state.userYaw;
    frameState.pitch = pitch;
    frameState.zoom = state.zoom * fit;
    frameState.shiftPx = shiftPx;
    frameState.targetY = state.targetY;
    frameState.bloomStrength = state.bloomStrength;
    frameState.exposure = state.exposure;
    frameState.settle = settle;
    renderer.render(frameState);

    syncReadout(progressU, false);

    if (!ready) {
      ready = true;
      document.body.classList.add('is-ready');
      requestAnimationFrame(measureBands);
    }

    if (params.has('debug')) {
      window.__gardenDebug = {
        state,
        renderer,
        flower: activeId,
        get geometry() { return geometry; },
        get grow() { return growU; },
        get bloom() { return bloom; },
        get presence() { return presence; },
      };
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
} catch (err) {
  fail(err);
}
