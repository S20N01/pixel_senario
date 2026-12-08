// Procedural medieval soundscape (WebAudio, no files): sea, wind, crickets, owl, gulls, castle bell,
// a generative Karplus-Strong lute, and local colour for the focused story.
// Contract used by main.js: { available, isOn(), enable(), disable(), update(day, focusId), chime(i) }.
import { clamp, rint, rnd, smoothstep } from '../core/math.js';

const AC = window.AudioContext || window.webkitAudioContext;

const HORIZON = 0.12; // s of audio clock scheduled ahead of each 50 ms tick
const QUARTER = 0.62,
  BAR = QUARTER * 3;
const DORIAN = [0, 2, 3, 5, 7, 9, 10]; // D E F G A B C
const D4 = 293.66;
const degFreq = (d) => D4 * Math.pow(2, (12 * Math.floor(d / 7) + DORIAN[((d % 7) + 7) % 7]) / 12);
const BASS = [73.42, 130.81, 110, 73.42]; // D2 C3 A2 D2: each phrase resolves home
const RHYTHMS = [[1, 1, 1], [2, 1], [1, 0.5, 0.5, 1], [3], [0.5, 0.5, 1, 1]];
const STEPS = [
  [1, 0.275],
  [-1, 0.275],
  [2, 0.125],
  [-2, 0.125],
  [0, 0.08],
  [3, 0.04],
  [-3, 0.04],
  [4, 0.02],
  [-4, 0.02],
];
const BELL_RATIO = [0.5, 1, 1.19, 1.5, 2.0, 2.52, 2.66, 3.01, 4.1];
const BELL_AMP = [0.5, 1, 0.55, 0.35, 0.6, 0.25, 0.2, 0.15, 0.08];
const BELL_DECAY = [6.5, 5, 3.8, 3.2, 3, 2.2, 1.9, 1.6, 1];

function pickStep() {
  let r = Math.random();
  for (const [s, w] of STEPS) {
    r -= w;
    if (r <= 0) return s;
  }
  return 1;
}

export function createSoundscape() {
  const debug = new URLSearchParams(location.search).has('debug');
  const events = [];
  let ctx = null,
    master,
    verbIn,
    white,
    brown;
  let on = false,
    timer = 0,
    suspendTimer = 0;
  let day = null,
    focusId = null;
  let sea, foam, wind, cricketBus, crickets, colour;
  const lute = { cache: new Map() };
  const st = {
    wave: 0,
    owl: 0,
    gull: 0,
    bar: 0,
    phraseBar: 0,
    rest: 0,
    pitch: 4,
    crackle: null,
    creak: null,
    lap: null,
    tolls: [],
  };
  const bell = { hour: null, d: null, lastStart: -1e9 };

  const log = (name) => {
    if (!debug) return;
    events.push({ name, t: ctx.currentTime });
    if (events.length > 500) events.shift();
  };
  if (debug)
    window.__audio = {
      get ctx() {
        return ctx;
      },
      events,
    };

  /* ---------- graph helpers ---------- */
  const gainNode = (v) => {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  };
  const panNode = (v) => {
    if (!ctx.createStereoPanner) return gainNode(1);
    const p = ctx.createStereoPanner();
    p.pan.value = v;
    return p;
  };
  const filter = (type, f, q) => {
    const n = ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    if (q !== undefined) n.Q.value = q;
    return n;
  };
  const osc = (type, f) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    return o;
  };
  const noiseSrc = (buf, loop) => {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = !!loop;
    return s;
  };

  // Connect a voice to a bus (default master) and send some of it to the shared reverb. Returns the nodes to dispose.
  function route(node, send, dest) {
    const made = [];
    node.connect(dest || master);
    if (send > 0) {
      const s = gainNode(send);
      node.connect(s);
      s.connect(verbIn);
      made.push(s);
    }
    return made;
  }
  function dispose(src, nodes) {
    src.onended = () => {
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          /* gone */
        }
      }
      try {
        src.disconnect();
      } catch {
        /* gone */
      }
    };
  }

  function makeBuffers() {
    const sr = ctx.sampleRate;
    white = ctx.createBuffer(1, sr * 4, sr);
    const w = white.getChannelData(0);
    for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;

    brown = ctx.createBuffer(1, sr * 6, sr);
    const b = brown.getChannelData(0);
    let acc = 0;
    for (let i = 0; i < b.length; i++) {
      acc = (acc + (Math.random() * 2 - 1) * 0.04) * 0.998;
      b[i] = acc;
    }
    const drift = b[b.length - 1] - b[0]; // make the loop seam continuous
    let peak = 1e-6;
    for (let i = 0; i < b.length; i++) {
      b[i] -= drift * (i / b.length);
      peak = Math.max(peak, Math.abs(b[i]));
    }
    for (let i = 0; i < b.length; i++) b[i] /= peak;
  }

  function makeReverb() {
    const sr = ctx.sampleRate,
      len = Math.floor(sr * 2.6),
      pre = Math.floor(sr * 0.02);
    const ir = ctx.createBuffer(2, len, sr);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = pre; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-((i - pre) / sr) / 0.55);
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    verbIn = gainNode(1);
    const ret = gainNode(0.28);
    verbIn.connect(conv);
    conv.connect(ret);
    ret.connect(master);
  }

  function build() {
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    master = gainNode(0);
    master.connect(comp);
    comp.connect(ctx.destination);
    makeReverb();
    makeBuffers();
    const now = ctx.currentTime;

    // sea: brown noise through a lowpass, swelled wave by wave; foam rides the crests
    const seaSrc = noiseSrc(brown, true);
    sea = gainNode(0.05);
    const seaPan = panNode(0.25);
    const seaLp = filter('lowpass', 420);
    seaSrc.connect(seaLp);
    seaLp.connect(sea);
    sea.connect(seaPan);
    seaPan.connect(master);
    seaSrc.start(now, rnd(0, 4));

    const foamSrc = noiseSrc(white, true);
    foam = gainNode(0.0001);
    const foamBp = filter('bandpass', 1800, 0.7);
    foamSrc.connect(foamBp);
    foamBp.connect(foam);
    foam.connect(seaPan);
    foamSrc.start(now, rnd(0, 3));
    st.wave = now;

    // wind
    const windSrc = noiseSrc(white, true);
    const windBp = filter('bandpass', 600, 0.9);
    const windGain = gainNode(0.05);
    windSrc.connect(windBp);
    windBp.connect(windGain);
    windGain.connect(master);
    windSrc.start(now, rnd(0, 3));
    wind = { bp: windBp, gain: windGain };

    // crickets
    cricketBus = gainNode(0);
    cricketBus.connect(master);
    crickets = [0, 1, 2].map(() => {
      const pan = panNode(rnd(-0.7, 0.7));
      pan.connect(cricketBus);
      return { f: rnd(4300, 4900), pan, next: now + rnd(0, 1) };
    });

    // local colour buses (one per focused story), faded in and out
    colour = {};
    for (const id of ['house', 'boat', 'dock']) {
      const g = gainNode(0);
      g.connect(master);
      colour[id] = { g, target: 0 };
    }

    // music buses (lowered while a card is open)
    lute.dry = gainNode(1);
    lute.dry.connect(master);
    lute.send = gainNode(1);
    lute.send.connect(verbIn);
    lute.level = 1;

    const t0 = now;
    st.owl = t0 + rnd(5, 15);
    st.gull = t0 + rnd(2, 8);
    st.bar = t0 + 1;
    st.phraseBar = 0;
    st.rest = 0;
  }

  /* ---------- voices ---------- */
  function wave(t) {
    const p = rnd(6.5, 10.5),
      crest = t + 0.4 * p;
    sea.gain.setValueAtTime(0.05, t);
    sea.gain.linearRampToValueAtTime(0.32, crest);
    sea.gain.linearRampToValueAtTime(0.05, t + p);
    foam.gain.setValueAtTime(0.0001, t);
    foam.gain.linearRampToValueAtTime(0.06, crest);
    foam.gain.exponentialRampToValueAtTime(0.0001, crest + 1.8);
    log('wave');
    return t + p;
  }

  function chirp(v, t) {
    const n = rint(3, 4),
      o = osc('sine', v.f),
      g = gainNode(0);
    for (let i = 0; i < n; i++) {
      const s = t + i * 0.032;
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.018, s + 0.004);
      g.gain.linearRampToValueAtTime(0, s + 0.018);
    }
    o.connect(g);
    g.connect(v.pan);
    o.start(t);
    o.stop(t + (n - 1) * 0.032 + 0.025);
    dispose(o, [g]);
    log('cricket');
  }

  function owl(t) {
    const notes = [
      [0.38, 0.32],
      [0.22, 0.06],
      [0.5, 0],
    ];
    let at = t;
    for (const [len, gap] of notes) {
      const o = osc('sine', 392),
        g = gainNode(0),
        lp = filter('lowpass', 900);
      o.frequency.setValueAtTime(392, at);
      o.frequency.linearRampToValueAtTime(349, at + len);
      const rel = Math.max(at + 0.06, at + len - 0.18);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.06, at + 0.06);
      g.gain.setValueAtTime(0.06, rel);
      g.gain.linearRampToValueAtTime(0, at + len);
      const pan = panNode(-0.5);
      o.connect(g);
      g.connect(lp);
      lp.connect(pan);
      const made = route(pan, 0.5);
      o.start(at);
      o.stop(at + len + 0.02);
      dispose(o, [g, lp, pan, ...made]);
      at += len + gap;
    }
    log('owl');
  }

  function gull(t) {
    const n = rint(2, 3),
      pan = rnd(0.2, 0.9);
    let at = t;
    for (let i = 0; i < n; i++) {
      const o = osc('sawtooth', 1250),
        lfo = osc('sine', 22),
        lg = gainNode(40);
      o.frequency.setValueAtTime(1250, at);
      o.frequency.linearRampToValueAtTime(1700, at + 0.07);
      o.frequency.linearRampToValueAtTime(900, at + 0.33);
      lfo.connect(lg);
      lg.connect(o.frequency);
      const bp = filter('bandpass', 1400, 3),
        g = gainNode(0),
        p = panNode(pan);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.03, at + 0.015);
      g.gain.linearRampToValueAtTime(0, at + 0.35);
      o.connect(bp);
      bp.connect(g);
      g.connect(p);
      const made = route(p, 0.15);
      o.start(at);
      lfo.start(at);
      o.stop(at + 0.36);
      lfo.stop(at + 0.36);
      dispose(o, [lfo, lg, bp, g, p, ...made]);
      log('gull');
      at += rnd(0.55, 0.8);
    }
  }

  function strike(t, castle) {
    const scale = 0.11 * (castle ? 1.6 : 1);
    const out = gainNode(scale),
      lp = filter('lowpass', castle ? 4000 : 2400),
      pan = panNode(0.75);
    out.connect(lp);
    lp.connect(pan);
    const made = route(pan, 0.45);
    const nodes = [out, lp, pan, ...made];
    let longest = null;
    BELL_RATIO.forEach((r, i) => {
      const o = osc('sine', 196 * r),
        g = gainNode(0);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(BELL_AMP[i], t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.008 + BELL_DECAY[i]);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 0.008 + BELL_DECAY[i] + 0.05);
      nodes.push(g);
      if (i === 0) longest = o;
      else
        o.onended = () => {
          try {
            o.disconnect();
          } catch {
            /* gone */
          }
        };
    });
    dispose(longest, nodes);
    log('bell');
  }

  function pluckBuffer(freq) {
    let buf = lute.cache.get(freq);
    if (buf) return buf;
    const sr = ctx.sampleRate,
      N = Math.max(2, Math.round(sr / freq)),
      len = Math.floor(sr * 2.6);
    buf = ctx.createBuffer(1, len, sr);
    const y = buf.getChannelData(0);
    let prev = 0;
    for (let i = 0; i < N; i++) {
      const w = Math.random() * 2 - 1;
      y[i] = (w + prev) / 2;
      prev = w;
    }
    for (let i = N; i < len; i++) y[i] = 0.996 * 0.5 * (y[i - N] + (i - N - 1 >= 0 ? y[i - N - 1] : 0));
    let peak = 1e-6;
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(y[i]));
    for (let i = 0; i < len; i++) y[i] *= 0.8 / peak;
    lute.cache.set(freq, buf);
    return buf;
  }

  function pluck(freq, vel, t, send, name) {
    const src = noiseSrc(pluckBuffer(freq), false),
      g = gainNode(vel),
      lp = filter('lowpass', 3200),
      pan = panNode(rnd(-0.2, 0.2));
    src.connect(g);
    g.connect(lp);
    lp.connect(pan);
    pan.connect(lute.dry);
    const s = gainNode(send);
    pan.connect(s);
    s.connect(lute.send);
    src.start(t);
    dispose(src, [g, lp, pan, s]);
    log(name);
  }

  function bar(t) {
    if (st.rest > 0) {
      st.rest--;
      return;
    }
    const night = day && day.night > 0.6,
      oct = night ? 0.5 : 1,
      vm = night ? 0.8 : 1;
    const last = st.phraseBar === 3;
    pluck(BASS[st.phraseBar], 0.12, t, 0.3, 'lute');
    let rhythm = RHYTHMS[rint(0, RHYTHMS.length - 1)];
    if (last) {
      const multi = RHYTHMS.filter((r) => r.length >= 2);
      rhythm = multi[rint(0, multi.length - 1)];
    }
    const end = last ? (Math.random() < 0.5 ? 7 : 4) : -1; // D5 (approached from C5) or A4
    let beat = 0;
    rhythm.forEach((len, i) => {
      let deg;
      if (last && i === rhythm.length - 1) deg = end;
      else if (last && end === 7 && i === rhythm.length - 2) deg = 6;
      else {
        do {
          deg = st.pitch + pickStep();
        } while (deg < 0 || deg > 7);
      }
      st.pitch = deg;
      pluck(degFreq(deg) * oct, rnd(0.1, 0.16) * vm, t + beat * QUARTER, 0.3, 'lute');
      beat += len;
    });
    if (last) st.rest = night ? rint(3, 6) : rint(1, 2);
    st.phraseBar = (st.phraseBar + 1) % 4;
  }

  function chimeNotes(i) {
    const t = ctx.currentTime + 0.02;
    [i, i + 2, i + 4, i + 7].forEach((d, k) => pluck(degFreq(d), 0.14, t + k * 0.09, 0.4, 'chime'));
  }

  /* ---------- local colour ---------- */
  function crackle(t) {
    const src = noiseSrc(white, true),
      hp = filter('highpass', 2500),
      g = gainNode(rnd(0.02, 0.05)),
      pan = panNode(-0.45);
    src.connect(hp);
    hp.connect(g);
    g.connect(pan);
    pan.connect(colour.house.g);
    src.start(t, rnd(0, 3.9), 0.003);
    dispose(src, [hp, g, pan]);
    log('crackle');
  }
  function creak(t) {
    const src = noiseSrc(white, true),
      bp = filter('bandpass', 320, 9),
      g = gainNode(0),
      pan = panNode(0.35);
    bp.frequency.setValueAtTime(320, t);
    bp.frequency.exponentialRampToValueAtTime(210, t + 0.45);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.05);
    g.gain.linearRampToValueAtTime(0, t + 0.45);
    src.connect(bp);
    bp.connect(g);
    g.connect(pan);
    pan.connect(colour.boat.g);
    src.start(t, rnd(0, 3.5), 0.5);
    dispose(src, [bp, g, pan]);
    log('creak');
  }
  function lap(t, id) {
    const src = noiseSrc(brown, true),
      bp = filter('bandpass', 600, 1.2),
      g = gainNode(0),
      pan = panNode(id === 'boat' ? 0.35 : 0.1);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.35);
    g.gain.linearRampToValueAtTime(0, t + 1.1);
    src.connect(bp);
    bp.connect(g);
    g.connect(pan);
    pan.connect(colour[id].g);
    src.start(t, rnd(0, 4.5), 1.2);
    dispose(src, [bp, g, pan]);
    log('lap');
  }

  /* ---------- scheduler ---------- */
  function tick() {
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime,
      until = now + HORIZON;
    const d = day || { d: 0, night: 0, birds: 0 };

    // wind
    let g = clamp(0.5 + 0.3 * Math.sin(now * 0.45) + 0.2 * Math.sin(now * 0.13 + 1), 0, 1);
    if (typeof d.gust === 'number') g = Math.max(g, d.gust); // gust fronts from the scene
    const boost = focusId === 'lighthouse' || focusId === 'oak' ? 1.6 : 1;
    wind.bp.frequency.setTargetAtTime(320 + 520 * g, now, 0.3);
    wind.gain.gain.setTargetAtTime((0.03 + 0.1 * g) * boost, now, 0.3);

    // sea
    while (st.wave < until) st.wave = wave(Math.max(st.wave, now));

    // crickets
    cricketBus.gain.setTargetAtTime(d.night > 0.35 ? smoothstep(0.35, 0.8, d.night) : 0, now, 0.3);
    if (d.night > 0.35)
      for (const v of crickets)
        if (v.next < until) {
          const t = Math.max(v.next, now);
          chirp(v, t);
          v.next = t + rnd(0.7, 1.4);
        }

    // owl and gulls
    if (st.owl < until) {
      if (d.d >= 0.42 && d.d <= 0.7) {
        const t = Math.max(st.owl, now);
        owl(t);
        st.owl = t + rnd(22, 45);
      } else st.owl = Math.max(st.owl, now);
    }
    if (st.gull < until) {
      if (d.birds > 0.5) {
        const t = Math.max(st.gull, now);
        gull(t);
        st.gull = t + rnd(14, 30);
      } else st.gull = Math.max(st.gull, now);
    }

    // bell tolls queued by update()
    while (st.tolls.length && st.tolls[0] < until) strike(Math.max(st.tolls.shift(), now), focusId === 'castle');

    // lute
    if (st.bar < now - 1) st.bar = now + 0.1;
    while (st.bar < until) {
      bar(Math.max(st.bar, now));
      st.bar += BAR;
    }
    const level = focusId != null ? 0.7 : 1;
    if (level !== lute.level) {
      lute.level = level;
      lute.dry.gain.setTargetAtTime(level, now, 0.3);
      lute.send.gain.setTargetAtTime(level, now, 0.3);
    }

    // local colour: fade buses, schedule only for the active story
    for (const id of Object.keys(colour)) {
      const c = colour[id],
        target = focusId === id ? 1 : 0;
      if (c.target !== target) {
        c.target = target;
        c.g.gain.setTargetAtTime(target, now, 0.27);
      }
    }
    if (focusId === 'house') {
      if (st.crackle === null) st.crackle = now;
      while (st.crackle < until) {
        const t = Math.max(st.crackle, now);
        crackle(t);
        st.crackle = t - Math.log(1 - Math.random()) / 7;
      }
    } else st.crackle = null;
    if (focusId === 'boat') {
      if (st.creak === null) st.creak = now + rnd(1.5, 4);
      if (st.creak < until) {
        const t = Math.max(st.creak, now);
        creak(t);
        st.creak = t + rnd(6, 12);
      }
    } else st.creak = null;
    if (focusId === 'boat' || focusId === 'dock') {
      if (st.lap === null) st.lap = now + rnd(0.2, 1);
      if (st.lap < until) {
        const t = Math.max(st.lap, now);
        lap(t, focusId);
        st.lap = t + rnd(1.2, 2);
      }
    } else st.lap = null;
  }

  function parseHour(clock) {
    const m = /^\s*(\d+):(\d+)\s*(AM|PM)/i.exec(clock || '');
    if (!m) return null;
    return (parseInt(m[1], 10) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0);
  }

  /* ---------- public ---------- */
  return {
    available: !!AC,
    isOn() {
      return on;
    },
    enable() {
      // resolves to isOn() once the context runs, false if it cannot start
      if (!AC) return Promise.resolve(false);
      clearTimeout(suspendTimer);
      try {
        if (!ctx) build();
        on = true;
        const now = ctx.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(master.gain.value, now);
        master.gain.linearRampToValueAtTime(0.9, now + 1.5);
        if (!timer) timer = setInterval(tick, 50);
        return ctx
          .resume()
          .then(
            () => on && ctx.state === 'running',
            () => false,
          )
          .then((ok) => {
            if (!ok && on) {
              on = false;
              clearInterval(timer);
              timer = 0;
            }
            return ok;
          });
      } catch {
        on = false;
        clearInterval(timer);
        timer = 0;
        return Promise.resolve(false);
      }
    },
    disable() {
      if (!ctx || !on) return;
      on = false;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + 0.6);
      suspendTimer = setTimeout(() => {
        if (on) return;
        clearInterval(timer);
        timer = 0;
        st.tolls.length = 0;
        ctx.suspend();
      }, 650);
    },
    update(newDay, newFocus) {
      if (newDay) day = newDay;
      focusId = newFocus || null;
      if (!newDay) return;
      const hour = parseHour(newDay.clock);
      if (hour === null) return;
      if (on && ctx && ctx.state === 'running' && bell.hour !== null) {
        const dd = Math.abs(newDay.d - bell.d),
          dist = Math.min(dd, 1 - dd),
          nowS = performance.now() / 1000;
        if (hour === (bell.hour + 1) % 24 && dist < 0.01 && hour % 3 === 0 && nowS - bell.lastStart >= 16) {
          bell.lastStart = nowS;
          const n = hour % 12 === 0 ? 12 : hour % 12,
            t0 = ctx.currentTime + 0.05;
          for (let i = 0; i < n; i++) st.tolls.push(t0 + i * 1.9);
        }
      }
      bell.hour = hour;
      bell.d = newDay.d;
    },
    chime(i) {
      if (!on || !ctx || ctx.state !== 'running') return;
      chimeNotes(i);
    },
  };
}
