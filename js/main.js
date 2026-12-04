// Temporary shell: boots the cove, runs the loop, pointer parallax and click effects. Phase 3 builds the UI on top.
import { createCove } from './scene.js';
import { CYCLE_SECONDS } from './daycycle.js';
import { screenToArt } from './view.js';

const params = new URLSearchParams(location.search);
const num = (k, d) => { const v = parseFloat(params.get(k)); return Number.isFinite(v) ? v : d; };
const flag = (k) => params.has(k) && params.get(k) !== '0';
const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

const coveEl = document.getElementById('cove');
const canvas = document.getElementById('gl');
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

let phase = ((num('phase', 0) % 1) + 1) % 1;
let animT = Math.max(0, num('t', 0));
let playing = !(flag('still') || reduced);
let view = { cx: 836, cy: 470.5, zoom: 1 };
let cove = null;

const target = { x: 0, y: 0 }, cam = { x: 0, y: 0 };

function render() { if (cove) { cove.setPhase(phase); cove.render(); } }

function step(dt) {
  // The scene follows the pointer like a camera; idle drift fades while the visitor steers.
  const amount = clamp(Math.hypot(target.x, target.y), 0, 1), idle = 1 - amount;
  const desiredX = target.x * 1.08 + Math.sin(animT * 0.17) * 0.24 * idle;
  const desiredY = target.y * 1.08 + Math.cos(animT * 0.13) * 0.18 * idle;
  const follow = 1 - Math.exp(-dt * 7.0);
  cam.x += (desiredX - cam.x) * follow;
  cam.y += (desiredY - cam.y) * follow;
  cove.setParallax(cam.x, cam.y);
  cove.tick(dt);
  animT += dt;
  phase = (phase + dt / CYCLE_SECONDS) % 1;
}

let last = null, raf = 0;
function loop(now) {
  raf = 0;
  if (!playing) return;
  const s = now / 1000;
  const dt = last === null ? 0 : Math.min(0.1, Math.max(0, s - last));
  last = s;
  step(dt);
  render();
  raf = requestAnimationFrame(loop);
}
function setPlaying(b) {
  playing = !!b;
  if (playing) { last = null; if (!raf) raf = requestAnimationFrame(loop); }
  else render();
}

function sizeToCove() {
  if (!cove) return;
  cove.setSize(coveEl.clientWidth, coveEl.clientHeight);
  if (!playing) render();
}

async function boot() {
  cove = await createCove(canvas);
  if (!cove) return;                          // the poster stays
  cove.setSize(coveEl.clientWidth, coveEl.clientHeight);
  cove.setView(view);
  cove.setPhase(phase);
  for (let left = animT, s = 0; left > 1e-6; left -= s) { s = Math.min(0.1, left); cove.tick(s); }
  cove.render();
  requestAnimationFrame(() => coveEl.classList.add('ready'));

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(sizeToCove).observe(coveEl);
  else window.addEventListener('resize', sizeToCove);

  coveEl.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = coveEl.getBoundingClientRect();
    target.x = clamp(((e.clientX - r.left) / r.width - 0.5) * 2, -1, 1);
    target.y = clamp(((e.clientY - r.top) / r.height - 0.5) * 2, -1, 1);
  });
  coveEl.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { target.x = 0; target.y = 0; } });

  coveEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const r = coveEl.getBoundingClientRect();
    const p = screenToArt(cove.getView(), r.width, r.height, e.clientX - r.left, e.clientY - r.top);
    const sea = cove.layerShift(3), sky = cove.layerShift(0);   // layers sit shifted by parallax
    const wx = p.x - sea.x, wy = p.y - sea.y;
    if (cove.sampleWater(wx, wy) > 0.5) cove.ripple(wx, wy);
    else {
      const sx = p.x - sky.x, sy = p.y - sky.y;
      if (cove.sampleOpenSky(sx, sy) > 0.5 && cove.getDay().stars > 0.3) cove.meteor(sx, sy);
    }
    if (!playing) render();
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); setPlaying(!playing); }
  });

  if (debug) {
    window.__cove = {
      cove,
      setPhase(d) { phase = ((d % 1) + 1) % 1; render(); },
      setPlaying,
      setView(v) { view = v; cove.setView(v); if (!playing) render(); },
      ripple(x, y) { cove.ripple(x, y); if (!playing) render(); },
      meteor(x, y) { cove.meteor(x, y); if (!playing) render(); },
      get day() { return cove.getDay(); },
    };
  }
  if (playing) setPlaying(true);
}
const debug = flag('debug');
boot();
