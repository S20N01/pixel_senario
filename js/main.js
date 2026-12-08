// Orchestration: boots the cove, owns time, camera, gestures, story focus and wander; ui.js owns the DOM.
import { createSoundscape } from './audio/audio.js';
import { clamp, lerp } from './core/math.js';
import { clampView, coverScale, screenToArt } from './core/view.js';
import { createCove } from './render/scene.js';
import { createUI } from './ui/ui.js';
import { CYCLE_SECONDS, sampleDay } from './world/daycycle.js';
import { STORIES, byId, variantOf, celestial, storyAt, displayName } from './world/stories.js';

const params = new URLSearchParams(location.search);
const num = (k, d) => {
  const v = parseFloat(params.get(k));
  return Number.isFinite(v) ? v : d;
};
const flag = (k) => params.has(k) && params.get(k) !== '0';
const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const narrowMQ = window.matchMedia('(max-width: 760px), (orientation: portrait)');
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const GLIDE = reduced ? 0 : 1.6; // seconds
const IDLE_MS = 4000;
const TAP_PX = 7,
  TAP_MS = 500;
const MIN_ZOOM = 1,
  MAX_ZOOM = 3;

const coveEl = document.getElementById('cove');
const canvas = document.getElementById('gl');
const W = () => coveEl.clientWidth,
  H = () => coveEl.clientHeight; // the cove is fixed at inset 0, so client coords are local
const baseView = () => ({ cx: narrowMQ.matches ? 760 : 836, cy: 470.5, zoom: 1 });

/* ---------- state ---------- */
let cove = null;
let phase = ((num('phase', 0) % 1) + 1) % 1;
let animT = Math.max(0, num('t', 0));
let playing = !(flag('still') || reduced);
let view = clampView(baseView(), W(), H());
let tween = null; // view glide { from, to, t, dur }
const spot = { x0: 0, y0: 0, r0: 200, a0: 0, x1: 0, y1: 0, r1: 200, a1: 0, layer: 0, t: 0, dur: 0 };
const par = { tx: 0, ty: 0, x: 0, y: 0 }; // parallax target and smoothed value
let focusId = null,
  variant = 'evening';
let followBoat = false,
  boatSeen = null; // the boat card tracks the boat until the visitor pans or zooms by hand
let wanderOn = false,
  wanderTimer = 0;
let wasNarrow = narrowMQ.matches;
let soundOn = false;
let idleTimer = 0,
  variantTimer = 0,
  lastHud = -1e9;
const vel = { x: 0, y: 0 }; // pan inertia, art px / s
const ptrs = new Map(); // active pointers on the scene
let gesture = null,
  pinch = null,
  lastTap = null;

const day = () => (cove ? cove.getDay() : staticDay);
const staticDay = sampleDay(0); // no renderer: the poster stays at golden hour
const shiftOf = (k) => (cove ? cove.layerShift(k) : { x: 0, y: 0 });
const boatPose = () => (cove ? cove.boatPose() : { x: 1350, y: 615 }); // no renderer: the boat stays at its painted mooring
const audio = createSoundscape();

/* ---------- ui ---------- */
const ui = createUI(
  coveEl,
  {
    onPlace: (id) => (focusId === id ? close() : open(id)),
    onPrev: () => step(-1),
    onNext: () => step(1),
    onClose: () => close(),
    onWander: () => (wanderOn ? stopWander() : startWander()),
    onMotion: () => setPlaying(!playing),
    onSound: toggleSound,
    onFullscreen: toggleFullscreen,
    onScrub(d) {
      phase = d;
      if (cove) {
        render();
        updateHud();
      }
      kick();
    },
  },
  { reduced },
);
ui.setPlaying(playing);

/* ---------- rendering loop (runs only while something moves) ---------- */
let raf = 0,
  lastNow = null;

function render() {
  if (cove) {
    cove.setPhase(phase);
    cove.render();
  }
}

function kick() {
  if (cove && !raf) raf = requestAnimationFrame(frame);
}

function frame(now) {
  raf = 0;
  const s = now / 1000;
  const rdt = lastNow === null ? 0 : clamp(s - lastNow, 0, 0.25); // real elapsed time for glides
  lastNow = s;
  const sdt = Math.min(rdt, 0.1); // scene animation step
  update(rdt, playing ? sdt : 0);
  render();
  if (now - lastHud >= 250) updateHud();
  if (busy()) raf = requestAnimationFrame(frame);
  else lastNow = null;
}

function busy() {
  const aim = parallaxAim();
  return (
    playing ||
    !!tween ||
    spot.t < spot.dur ||
    Math.abs(vel.x) > 0.5 ||
    Math.abs(vel.y) > 0.5 ||
    Math.abs(aim.x - par.x) > 0.002 ||
    Math.abs(aim.y - par.y) > 0.002
  );
}

// Where the parallax is heading: the scene follows the pointer like a camera, and drifts slowly while nobody steers.
// The drift moves with animation time, so it holds still while the scene is paused.
function parallaxAim() {
  const idle = 1 - clamp(Math.hypot(par.tx, par.ty), 0, 1);
  return {
    x: par.tx * 1.08 + Math.sin(animT * 0.17) * 0.24 * idle,
    y: par.ty * 1.08 + Math.cos(animT * 0.13) * 0.18 * idle,
  };
}

function update(rdt, adt) {
  const aim = parallaxAim(),
    follow = 1 - Math.exp(-rdt * 7.0);
  par.x += (aim.x - par.x) * follow;
  par.y += (aim.y - par.y) * follow;
  cove.setParallax(par.x, par.y);

  if (focusId === 'boat') {
    // the boat moves: keep its card's subject and spotlight on it
    const b = boatPose();
    if (!boatSeen || b.x !== boatSeen.x || b.y !== boatSeen.y) {
      boatSeen = b;
      if (tween) tween.to = aimAt(byId('boat'));
      else if (followBoat) setView(aimAt(byId('boat')));
    }
    if (spot.layer === 3) {
      const p = subjectOf(byId('boat'));
      spot.x1 = p.x;
      spot.y1 = p.y;
    }
  }

  if (tween) {
    tween.t += rdt;
    const k = tween.dur > 0 ? ease(clamp(tween.t / tween.dur, 0, 1)) : 1;
    setView({
      cx: lerp(tween.from.cx, tween.to.cx, k),
      cy: lerp(tween.from.cy, tween.to.cy, k),
      zoom: Math.exp(lerp(Math.log(tween.from.zoom), Math.log(tween.to.zoom), k)),
    });
    if (tween.t >= tween.dur) tween = null;
  } else if (!gesture?.moved && (Math.abs(vel.x) > 0.5 || Math.abs(vel.y) > 0.5)) {
    setView({ cx: view.cx + vel.x * rdt, cy: view.cy + vel.y * rdt, zoom: view.zoom });
    const decay = Math.exp(-rdt * 5);
    vel.x *= decay;
    vel.y *= decay;
  }

  spot.t += rdt;
  const k = spot.dur > 0 ? ease(clamp(spot.t / spot.dur, 0, 1)) : 1,
    sh = cove.layerShift(spot.layer);
  cove.setSpotlight(
    lerp(spot.x0, spot.x1, k) + sh.x,
    lerp(spot.y0, spot.y1, k) + sh.y,
    lerp(spot.r0, spot.r1, k),
    lerp(spot.a0, spot.a1, k),
  );

  if (adt > 0) {
    cove.tick(adt);
    animT += adt;
    if (!ui.scrubbing) phase = (phase + adt / CYCLE_SECONDS) % 1;
  }
  audio.update(cove.getDay(), focusId);
}

function setPlaying(b) {
  playing = !!b;
  ui.setPlaying(playing);
  lastNow = null;
  kick();
}

function setView(v) {
  view = clampView(v, W(), H());
  if (cove) cove.setView(view);
}

/* ---------- clock and time bar ---------- */
function updateHud() {
  lastHud = performance.now();
  const d = cove ? cove.getDay() : staticDay;
  ui.setHud({ clock: d.clock, period: d.period, d: cove ? phase : 0, night: d.night > 0.5 });
}

/* ---------- story focus ---------- */
function subjectOf(s) {
  if (s.id === 'sun') {
    const c = celestial(day());
    return { x: c.x, y: c.y };
  }
  if (s.id === 'boat') {
    const b = boatPose();
    return { x: b.x + s.rel.focus[0], y: b.y + s.rel.focus[1] };
  }
  return { x: s.focus.x, y: s.focus.y };
}

// View that puts the story's subject in the middle of the area the card leaves free.
function aimAt(s) {
  const w = W(),
    h = H(),
    sub = subjectOf(s),
    zoom = s.focus.zoom,
    sc = coverScale(w, h) * zoom,
    box = ui.cardBox();
  let fx, fy;
  if (box.right > w * 0.7) {
    // card spans the width: use the area above it
    fx = w / 2;
    fy = (60 + box.top) / 2;
  } else {
    // card on the left: use the area to its right
    fx = (box.right + 24 + w) / 2;
    fy = h / 2;
  }
  return clampView({ cx: sub.x - (fx - w / 2) / sc, cy: sub.y - (fy - h / 2) / sc, zoom }, w, h);
}

function glideTo(to) {
  if (GLIDE === 0) {
    tween = null;
    setView(to);
  } else tween = { from: { ...view }, to, t: 0, dur: GLIDE };
}

function spotlightTo(s, amount) {
  // s may be null when fading out in place
  const k = spot.dur > 0 ? ease(clamp(spot.t / spot.dur, 0, 1)) : 1;
  Object.assign(spot, {
    x0: lerp(spot.x0, spot.x1, k),
    y0: lerp(spot.y0, spot.y1, k),
    r0: lerp(spot.r0, spot.r1, k),
    a0: lerp(spot.a0, spot.a1, k),
  });
  if (s) {
    const p = subjectOf(s);
    Object.assign(spot, { x1: p.x, y1: p.y, r1: s.focus.r, layer: s.layer });
  } else {
    spot.x1 = spot.x0;
    spot.y1 = spot.y0;
    spot.r1 = spot.r0;
  }
  // fade in place, do not slide in
  if (spot.a0 < 0.01) {
    spot.x0 = spot.x1;
    spot.y0 = spot.y1;
    spot.r0 = spot.r1;
  }
  spot.a1 = amount;
  spot.t = 0;
  spot.dur = GLIDE;
}

function open(id, { source } = {}) {
  const s = byId(id);
  if (!s) return;
  if (source !== 'wander') stopWander();
  focusId = id;
  followBoat = true;
  boatSeen = null;
  variant = variantOf(day());
  ui.showCard(s, variant);
  ui.setCurrent(id);
  if (cove) {
    glideTo(aimAt(s));
    spotlightTo(s, 1);
    kick();
  }
  clearInterval(variantTimer);
  variantTimer = setInterval(checkVariant, 1000);
  audio.chime(STORIES.indexOf(s));
  if (source === 'wander') scheduleWander(s);
}

function close() {
  stopWander();
  const was = focusId;
  focusId = null;
  followBoat = false;
  clearInterval(variantTimer);
  ui.hideCard(was);
  ui.setCurrent(null);
  if (cove) {
    glideTo(clampView(baseView(), W(), H()));
    spotlightTo(null, 0);
    kick();
  }
}

function step(dir) {
  if (focusId === null) return;
  const i = STORIES.findIndex((s) => s.id === focusId);
  open(STORIES[(i + dir + STORIES.length) % STORIES.length].id);
}

function checkVariant() {
  if (focusId === null) return;
  const v = variantOf(day());
  if (v !== variant) {
    variant = v;
    ui.swapCard(byId(focusId), v);
  }
}

/* ---------- wander ---------- */
function startWander() {
  wanderOn = true;
  ui.setWander(true);
  open(STORIES[Math.floor(Math.random() * STORIES.length)].id, { source: 'wander' });
}

function stopWander() {
  wanderOn = false;
  clearTimeout(wanderTimer);
  ui.setWander(false);
}

function scheduleWander(s) {
  clearTimeout(wanderTimer);
  const hold = 5500 + 45 * s[variantOf(day())].poem.length;
  wanderTimer = setTimeout(
    () => {
      if (!wanderOn) return;
      const i = STORIES.indexOf(s);
      open(STORIES[(i + 1) % STORIES.length].id, { source: 'wander' });
    },
    GLIDE * 1000 + hold,
  );
}

/* ---------- controls ---------- */
let soundBusy = false;
async function toggleSound() {
  if (soundBusy) return;
  if (soundOn) {
    audio.disable();
    soundOn = false;
    ui.setSound(false);
    return;
  }
  soundBusy = true;
  soundOn = !!(await audio.enable()); // only claim "on" once the context really runs
  soundBusy = false;
  ui.setSound(soundOn);
}

function toggleFullscreen() {
  const root = document.documentElement;
  if (document.fullscreenElement) document.exitFullscreen && document.exitFullscreen();
  else if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
}
document.addEventListener('fullscreenchange', () => ui.setFullscreen(!!document.fullscreenElement));
if (!audio.available) ui.hideSound();

/* ---------- idle ---------- */
function wake() {
  ui.setIdle(false);
  clearTimeout(idleTimer);
  if (!coveEl.classList.contains('is-live')) return;
  idleTimer = setTimeout(goIdle, IDLE_MS);
}
function goIdle() {
  if (ui.chromeFocused()) {
    idleTimer = setTimeout(goIdle, IDLE_MS);
    return;
  }
  ui.setIdle(true);
  ui.clearHover();
  ui.setHot(false);
}
for (const t of ['pointermove', 'pointerdown', 'keydown', 'wheel']) window.addEventListener(t, wake, { passive: true });
window.addEventListener('touchstart', wake, { passive: true });

/* ---------- pointer, touch, wheel on the scene ---------- */
const inChrome = (e) => !!(e.target.closest && e.target.closest('.ui, .card, .intro, .rotate'));

function pick(x, y) {
  const p = screenToArt(view, W(), H(), x, y);
  return storyAt(p.x, p.y, day(), shiftOf, boatPose());
}

function hoverAt(x, y) {
  const hit = pick(x, y);
  ui.setHot(!!hit);
  if (hit) ui.setHover(displayName(hit, day()), x + 14, y + 18);
  else ui.clearHover();
}

// Zoom about a screen point, keeping the art point under it fixed.
function zoomAbout(factor, sx, sy) {
  const w = W(),
    h = H(),
    p = screenToArt(view, w, h, sx, sy);
  const zoom = clamp(view.zoom * factor, MIN_ZOOM, MAX_ZOOM),
    sc = coverScale(w, h) * zoom;
  setView({ cx: p.x - (sx - w / 2) / sc, cy: p.y - (sy - h / 2) / sc, zoom });
}

function manualMove() {
  // pan or zoom by hand: stop the glide and wander, keep the card
  tween = null;
  followBoat = false;
  stopWander();
}

const mid = () => {
  const [a, b] = [...ptrs.values()];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
};

coveEl.addEventListener('pointerdown', (e) => {
  if (inChrome(e) || (e.pointerType === 'mouse' && e.button !== 0)) return;
  stopWander();
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try {
    coveEl.setPointerCapture(e.pointerId);
  } catch {
    /* synthetic pointer */
  }
  vel.x = vel.y = 0;
  if (ptrs.size === 1) {
    gesture = {
      x0: e.clientX,
      y0: e.clientY,
      t0: e.timeStamp,
      lastX: e.clientX,
      lastY: e.clientY,
      lastT: e.timeStamp,
      moved: false,
      pinched: false,
      type: e.pointerType,
    };
  } else if (gesture && ptrs.size === 2) {
    gesture.pinched = true;
    if (gesture.moved) {
      gesture.moved = false;
      ui.setDragging(false);
    }
    pinch = mid();
  }
});

coveEl.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') {
    par.tx = clamp((e.clientX / W()) * 2 - 1, -1, 1);
    par.ty = clamp((e.clientY / H()) * 2 - 1, -1, 1);
    if (cove) kick();
    if (inChrome(e)) {
      ui.clearHover();
      ui.setHot(false);
    } else if (!gesture?.moved) hoverAt(e.clientX, e.clientY);
  }
  if (!ptrs.has(e.pointerId) || !gesture) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (gesture.pinched) {
    if (ptrs.size === 2 && pinch && cove) {
      const m = mid();
      manualMove();
      const s = coverScale(W(), H()) * view.zoom;
      setView({ cx: view.cx - (m.x - pinch.x) / s, cy: view.cy - (m.y - pinch.y) / s, zoom: view.zoom });
      if (pinch.d > 0) zoomAbout(m.d / pinch.d, m.x, m.y);
      pinch = m;
      kick();
    }
    return;
  }
  if (!gesture.moved && Math.hypot(e.clientX - gesture.x0, e.clientY - gesture.y0) >= TAP_PX) {
    gesture.moved = true;
    if (cove) {
      manualMove();
      ui.setDragging(true);
      ui.clearHover();
    }
  }
  if (gesture.moved && cove) {
    const s = coverScale(W(), H()) * view.zoom,
      dt = Math.max(0.001, (e.timeStamp - gesture.lastT) / 1000);
    const dx = e.clientX - gesture.lastX,
      dy = e.clientY - gesture.lastY;
    setView({ cx: view.cx - dx / s, cy: view.cy - dy / s, zoom: view.zoom });
    vel.x = vel.x * 0.4 + (-dx / s / dt) * 0.6;
    vel.y = vel.y * 0.4 + (-dy / s / dt) * 0.6;
    gesture.lastX = e.clientX;
    gesture.lastY = e.clientY;
    gesture.lastT = e.timeStamp;
    kick();
  }
});

function endPointer(e) {
  if (!ptrs.delete(e.pointerId)) return;
  try {
    coveEl.releasePointerCapture(e.pointerId);
  } catch {
    /* already released */
  }
  if (ptrs.size > 0 || !gesture) return;
  const g = gesture;
  gesture = null;
  pinch = null;
  ui.setDragging(false);
  if (g.pinched) {
    vel.x = vel.y = 0;
    return;
  }
  if (g.moved) {
    if (e.timeStamp - g.lastT > 80) vel.x = vel.y = 0;
    kick();
  } else if (e.type === 'pointerup' && e.timeStamp - g.t0 < TAP_MS) {
    tapAt(e.clientX, e.clientY, g.type);
  }
}
coveEl.addEventListener('pointerup', endPointer);
coveEl.addEventListener('pointercancel', endPointer);

coveEl.addEventListener('pointerleave', (e) => {
  if (e.pointerType !== 'mouse') return;
  par.tx = 0;
  par.ty = 0;
  ui.clearHover();
  ui.setHot(false);
  if (cove) kick();
});

function tapAt(x, y, type) {
  if (type !== 'mouse') {
    // double-tap: back to the full view
    const now = performance.now();
    if (lastTap && now - lastTap.t < 350 && Math.hypot(x - lastTap.x, y - lastTap.y) < 30) {
      lastTap = null;
      goHome();
      return;
    }
    lastTap = { t: now, x, y };
  }
  const hit = pick(x, y);
  if (hit) {
    if (focusId === hit.id) close();
    else open(hit.id);
    return;
  }
  if (cove) {
    const p = screenToArt(view, W(), H(), x, y),
      sea = cove.layerShift(3),
      sky = cove.layerShift(0);
    if (cove.sampleWater(p.x - sea.x, p.y - sea.y) > 0.5) {
      cove.ripple(p.x - sea.x, p.y - sea.y);
      kick();
      return;
    }
    if (cove.sampleOpenSky(p.x - sky.x, p.y - sky.y) > 0.5 && cove.getDay().stars > 0.3) {
      cove.meteor(p.x - sky.x, p.y - sky.y);
      kick();
      return;
    }
  }
  if (focusId !== null) close();
}

function goHome() {
  close();
}

coveEl.addEventListener('dblclick', (e) => {
  if (!inChrome(e)) goHome();
});

coveEl.addEventListener(
  'wheel',
  (e) => {
    if (inChrome(e)) return;
    e.preventDefault();
    if (!cove) return;
    manualMove();
    zoomAbout(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    kick();
  },
  { passive: false },
);

/* ---------- keyboard ---------- */
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const inRange = e.target && e.target.type === 'range';
  const onControl = e.target && e.target.closest && e.target.closest('button, input');
  switch (e.key) {
    case 'Escape':
      if (focusId !== null || wanderOn) close();
      break;
    case 'ArrowLeft':
      if (!inRange && focusId !== null) step(-1);
      break;
    case 'ArrowRight':
      if (!inRange && focusId !== null) step(1);
      break;
    case ' ':
      if (!onControl) {
        e.preventDefault();
        if (cove) setPlaying(!playing);
      }
      break;
    case 'm':
    case 'M':
      toggleSound();
      break;
    case 'f':
    case 'F':
      toggleFullscreen();
      break;
    default:
      if (/^[1-7]$/.test(e.key)) open(STORIES[+e.key - 1].id);
  }
});

/* ---------- layout ---------- */
function reaim() {
  if (!cove) return;
  if (focusId !== null) {
    tween = null;
    setView(aimAt(byId(focusId)));
  } else if (narrowMQ.matches !== wasNarrow) {
    tween = null;
    setView(baseView());
  } else setView(view);
  wasNarrow = narrowMQ.matches;
  kick();
}
function onResize() {
  if (cove) cove.setSize(W(), H());
  reaim();
}
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(onResize).observe(coveEl);
else window.addEventListener('resize', onResize);
ui.observeDock(() => {
  if (focusId !== null) reaim();
});

/* ---------- boot ---------- */
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function boot() {
  cove = await createCove(canvas, { onProgress: ui.setProgress });
  if (cove) {
    cove.setSize(W(), H());
    cove.setView(view);
    cove.setPhase(phase);
    for (let left = animT; left > 1e-6;) {
      const s = Math.min(0.1, left);
      cove.tick(s);
      left -= s;
    }
    cove.render();
    updateHud();
    requestAnimationFrame(() => ui.markReady());
    kick();
  } else {
    ui.setFallback();
    updateHud();
  }
  await wait(reduced ? 0 : 1200);
  ui.finishIntro();
  wake();
  const story = params.get('story');
  if (story && byId(story)) open(story);
}

if (flag('debug')) {
  window.__cove = {
    get cove() {
      return cove;
    },
    setPhase(d) {
      phase = ((d % 1) + 1) % 1;
      render();
      updateHud();
      kick();
    },
    setPlaying,
    setView(v) {
      tween = null;
      setView(v);
      kick();
    },
    ripple(x, y) {
      cove.ripple(x, y);
      kick();
    },
    meteor(x, y) {
      cove.meteor(x, y);
      kick();
    },
    open,
    close,
    get day() {
      return day();
    },
    get state() {
      return { phase, playing, focusId, view: { ...view } };
    },
  };
}
boot();
