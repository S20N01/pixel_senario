// Records one preview in the page and posts its frames to tools/record_previews.py, which injects this module.
// The site itself carries no recorder code: this drives the scene through the ?debug hooks (window.__cove).
//
// URL: /?debug=1&still=1&record=<name|all>&at=<index>. After each preview the page loads the next one, so every
// recording starts from a fresh scene and the same seeded random sequence.
import { CYCLE_SECONDS } from '../../js/world/daycycle.js';
import { PREVIEWS, WARM_UP } from './previews.js';

const params = new URLSearchParams(location.search);
const wanted = params.get('record');
const names = wanted === 'all' ? Object.keys(PREVIEWS) : wanted.split(',');
const at = Number(params.get('at') || 0);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function post(path, body) {
  const res = await fetch(path, { method: 'POST', body });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
}

async function sceneReady() {
  for (let t = 0; t < 300; t++) {
    if (window.__cove && window.__cove.cove) return window.__cove;
    await wait(100);
  }
  throw new Error('the scene did not start (no WebGL?)');
}

async function record(name) {
  const p = PREVIEWS[name];
  if (!p) throw new Error(`no preview named "${name}"; known: ${Object.keys(PREVIEWS).join(', ')}`);
  const api = await sceneReady(),
    cove = api.cove;
  const [w, h] = p.canvas;

  // the canvas at the preview's size, whatever the window (the server pins devicePixelRatio to 1)
  const box = document.getElementById('cove').style;
  Object.assign(box, { width: `${w}px`, height: `${h}px`, right: 'auto', bottom: 'auto' });
  cove.setSize(w, h);
  api.setView(p.view);
  const gl = document.getElementById('gl');
  if (gl.width !== w || gl.height !== h) throw new Error(`canvas is ${gl.width}x${gl.height}, wanted ${w}x${h}`);

  const sets = p.sets();
  const total = sets.reduce((n, set) => n + set.frames.length, 0);
  await post(
    `/record/${name}/begin`,
    JSON.stringify({
      out: p.out,
      size: p.size,
      colors: p.colors,
      frame: p.frame,
      quality: p.quality,
      sets: sets.map((set) => ({ count: set.frames.length, hold: set.hold })),
    }),
  );

  const copy = document.createElement('canvas');
  copy.width = w;
  copy.height = h;
  const ctx = copy.getContext('2d');
  const phase = (s) => (((s / CYCLE_SECONDS) % 1) + 1) % 1;
  let index = 0;
  for (const { frames } of sets) {
    let s = frames[0].s - WARM_UP;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i],
        ds = f.s - s,
        dt = i === 0 ? WARM_UP : f.dt;
      const n = Math.max(1, Math.ceil(Math.max(dt, Math.abs(ds)) / 0.04)); // small steps, as the live scene ticks
      for (let k = 1; k <= n; k++) {
        cove.setPhase(phase(s + (ds * k) / n));
        cove.tick(dt / n);
      }
      s = f.s;
      cove.setParallax(0, 0);
      api.setPhase(phase(s)); // renders
      ctx.drawImage(gl, 0, 0);
      const png = await new Promise((r) => copy.toBlob(r, 'image/png'));
      await post(`/record/${name}/frame/${index}`, png);
      index += 1;
      document.title = `Recording ${name} ${index} / ${total}`;
    }
  }
  document.title = `Encoding ${name}…`;
  await post(`/record/${name}/end`, '');
}

try {
  await record(names[at]);
  if (at + 1 < names.length) {
    params.set('at', String(at + 1));
    location.search = params.toString();
  } else {
    await post('/record/finish', '');
    document.title = 'Recorded. You can close this tab.';
  }
} catch (err) {
  document.title = 'Recording failed';
  await post('/record/error', String(err && err.stack ? err.stack : err));
}
