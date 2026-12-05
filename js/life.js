// The living cove: the boatman who brings the boat home, bats, leaping fish, gust fronts and silhouettes in the windows.
// Positions are art px (x right, y down); scene space is y up, so meshes use par(mesh, x, -y, k).
// Anything that is a pure function of the day phase (boatman, bats) is placed in frame(); stateful motion lives in tick().

import { GRADE } from './shaders.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rnd = (a, b) => a + Math.random() * (b - a);

// The lantern's iron frame takes the time of day's light; its glass glows when lit and goes dark (graded) when not.
const LANTERN_FRAG = `
uniform sampler2D map; uniform float uAlpha; uniform float uFrame; uniform float uFrames; uniform float uLit; varying vec2 vUv;
${GRADE}
void main(){
  vec4 c = texture2D(map, vec2((vUv.x + uFrame) / uFrames, vUv.y));
  vec3 col = c.r > 0.5 ? mix(gradeSimple(c.rgb * 0.30), c.rgb, uLit) : gradeSimple(c.rgb);
  gl_FragColor = vec4(col, c.a * uAlpha);
}
`;

// The boatman: painted in the boatman's own greys and graded with the hour like the painting.
// Magenta marks his coat's edge on the lantern side, which glows with the lantern (uRim) and is plain coat otherwise.
const WALKER_FRAG = `
uniform sampler2D map; uniform float uAlpha; uniform float uFrame; uniform float uFrames; uniform float uRim; varying vec2 vUv;
${GRADE}
void main(){
  vec4 c = texture2D(map, vec2((vUv.x + uFrame) / uFrames, vUv.y));
  float rim = step(0.9, c.r) * step(c.g, 0.1) * step(0.9, c.b);
  vec3 coat = gradeSimple(vec3(60.0, 54.0, 52.0) / 255.0);
  vec3 col = rim > 0.5 ? mix(coat, vec3(160.0, 112.0, 62.0) / 255.0, uRim) : gradeSimple(c.rgb);
  gl_FragColor = vec4(col, c.a * uAlpha);
}
`;

// Unlit sprite: frames laid side by side on one texture.
const UNLIT_FRAG = `
uniform sampler2D map; uniform float uAlpha; uniform float uFrame; uniform float uFrames; varying vec2 vUv;
void main(){
  vec4 c = texture2D(map, vec2((vUv.x + uFrame) / uFrames, vUv.y));
  gl_FragColor = vec4(c.rgb, c.a * uAlpha);
}
`;

/* ---------- sprite data ---------- */
const WALKER_A = [
  '..|...............',
  '.|||..............',
  '..|......####.....',
  '..|......####.....',
  '..|..###########..',
  '..|....########...',
  '..|....######oo...',
  '..|....######o....',
  '..|....#######....',
  '..|...#########...',
  '..|..###########..',
  '..|.#############.',
  '..|###########.###',
  '..|##########...##',
  '..|.#########.....',
  '..|.#########.....',
  '..|.##########....',
  '..|.##########....',
  '..|.###########...',
  '..|.###########...',
  '..|.############..',
  '..|.############..',
  '..|.#############.',
  '..|.#############.',
  '..|.##############',
  '..|.##############',
  '..|..############.',
  '..|...##.....##...',
  '..|...##......##..',
  '..|..###......###.',
];
const WALKER_B = WALKER_A.slice(0, 27).concat(['..|.....###.......', '..|.....###.......', '..|....#####......']);
const LANTERN = ['..#..', '.###.', '#ggg#', '#ggg#', '#ggg#', '.###.'];
const BAT_UP = ['#.....#', '##...##', '.#####.', '...#...'];
const BAT_DOWN = ['..###..', '.#####.', '##...##', '#.....#'];
const FISH = ['.###.#', '######', '.###.#'];

const WALK_PATH = [[322, 648], [330, 672], [360, 700], [405, 728], [455, 756], [510, 786], [565, 812], [625, 832], [700, 840], [790, 836], [860, 830], [1000, 828], [1074, 826]];
const WINDOWS = [[222, 458, 0], [408, 458, 0], [205, 541, 1], [280, 541, 1], [348, 552, 1]];

/* ---------- the boatman's day: a pure function of the day phase d ---------- */
function polyLen(pts) { let n = 0; for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return n; }
function polyAt(pts, arc) {                                // point at a distance along a polyline
  let a = clamp(arc, 0, polyLen(pts)), i = 1;
  if (pts.length < 2) return { x: pts[0][0], y: pts[0][1] };
  for (; i < pts.length - 1; i++) { const sl = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (a <= sl) break; a -= sl; }
  const sl = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]), f = a / (sl || 1);
  return { x: lerp(pts[i - 1][0], pts[i][0], f), y: lerp(pts[i - 1][1], pts[i][1], f) };
}
const PATH_LEN = polyLen(WALK_PATH);
const WALK_D = PATH_LEN / (42 * 210);                      // 42 art px/s on a 210 s cycle
const T_OUT = 0.5135, T_HOME = T_OUT + WALK_D;             // night: leaves the pier, reaches the door
const T_UP = 0.742, T_PIER = T_UP + WALK_D;                // dawn: leaves the door, reaches the pier
const DROP = 28;                                           // art px the lantern sinks into the hull

// Boat-local points are sprite px; the boat state bp is the pivot in art px (sway and bob included).
const SEAT = [127, 158], LAMP_SPOT = [98, 158], BOW_IN = [62, 158];
const HOP = [[1117, 828], [1098, 822], [1074, 826]];       // bow, a step down, the pier end
const inBoat = (bp, s) => [bp.x - 125 + s[0], bp.y - 150 + s[1]];
const at = (s) => (bp) => [inBoat(bp, s)];
const hop = (bp) => [inBoat(bp, BOW_IN)].concat(HOP);
const PATH_BACK = WALK_PATH.slice().reverse();
const seg = (a, b, pts, face, o) => Object.assign({ a, b, pts, face, walk: false, drop: () => 0, lit: () => 1, lift: false }, o);
const NIGHT = [                                            // sails in, steps out, walks home
  seg(0.497, 0.499, at(SEAT), -1, { drop: () => DROP, lit: () => 0 }),
  seg(0.499, 0.502, (bp) => [inBoat(bp, SEAT), inBoat(bp, LAMP_SPOT)], -1, { walk: true, drop: () => DROP, lit: () => 0 }),
  seg(0.502, 0.504, at(LAMP_SPOT), -1, { drop: (f) => DROP * (1 - ss(0, 1, f)), lit: () => 0 }),
  seg(0.504, 0.5055, at(LAMP_SPOT), -1, { lit: (f) => ss(0, 1, f) }),
  seg(0.5055, 0.508, at(LAMP_SPOT), -1),
  seg(0.508, 0.5105, (bp) => [inBoat(bp, LAMP_SPOT), inBoat(bp, BOW_IN)], -1, { walk: true }),
  seg(0.5105, T_OUT, hop, -1, { walk: true, lift: true }),
  seg(T_OUT, T_HOME, () => PATH_BACK, -1, { walk: true }),
];
const D1 = T_PIER + 0.003, D2 = D1 + 0.0025, D3 = D2 + 0.002, D4 = D3 + 0.003;
const DAWN = [                                             // leaves the house, steps in, sits down
  seg(T_UP, T_PIER, () => WALK_PATH, 1, { walk: true }),
  seg(T_PIER, D1, (bp) => hop(bp).reverse(), 1, { walk: true, lift: true }),
  seg(D1, D2, (bp) => [inBoat(bp, BOW_IN), inBoat(bp, LAMP_SPOT)], 1, { walk: true }),
  seg(D2, D3, at(LAMP_SPOT), 1, { drop: (f) => DROP * ss(0, 1, f), lit: (f) => 1 - ss(0, 1, f) }),
  seg(D3, D4, (bp) => [inBoat(bp, LAMP_SPOT), inBoat(bp, SEAT)], 1, { walk: true, drop: () => DROP, lit: () => 0 }),
  seg(D4, 0.8467, at(SEAT), 1, { drop: () => DROP, lit: () => 0 }),
];
const depthScale = (y) => lerp(2.0, 2.5, clamp((y - 648) / (830 - 648), 0, 1));   // sprite scale by depth (authored at 2x)

export function walkerAt(d, bp) {
  const night = d < 0.67;
  const alpha = night ? ss(0.497, 0.499, d) * (1 - ss(T_HOME - 0.0035, T_HOME, d)) : ss(T_UP, T_UP + 0.0035, d) * (1 - ss(0.8447, 0.8467, d));
  if (alpha <= 0.0005) return null;
  const table = night ? NIGHT : DAWN;
  let sg = table[0]; for (const q of table) if (d >= q.a) sg = q;
  const f = clamp((d - sg.a) / (sg.b - sg.a), 0, 1), pts = sg.pts(bp), arc = f * polyLen(pts);
  const feet = polyAt(pts, arc);
  if (sg.lift) feet.y -= 3 * Math.sin(Math.PI * f);
  const s = depthScale(feet.y), face = sg.face;
  return {
    alpha, face, walking: sg.walk, feet,
    frame: sg.walk ? Math.floor(arc / 12) % 2 : 1,
    hand: { x: feet.x + face * 15 * s / 2, y: feet.y - 34 * s / 2 },
    inBoat: feet.x >= inBoat(bp, BOW_IN)[0] - 0.5,
    k: 3 + 2 * (1 - ss(1090, 1117, feet.x)),                // 3 in the boat, 5 on land
    lanternDrop: sg.drop(f), lit: sg.lit(f),
  };
}

export function createLife(ctx) {
  const { THREE, U, S, scene, par, plane, glowMesh, shader, rippleAt, waterAt, boatPose } = ctx;

  function canvasTex(rows, palette, frames) {          // frames: list of row arrays, drawn side by side
    const w = rows[0].length * frames.length, h = rows.length;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    frames.forEach((fr, fi) => fr.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const c = palette(row, x, y, fr);
        if (!c) continue;
        g.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        g.fillRect(fi * row.length + x, y, 1, 1);
      }
    }));
    const t = new THREE.CanvasTexture(cv);
    t.minFilter = THREE.NearestFilter; t.magFilter = THREE.NearestFilter; t.generateMipmaps = false;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
    return t;
  }
  const sprite = (w, h, order, k, map, frames, extra, frag) => {
    const mat = shader(frag || UNLIT_FRAG, Object.assign({ map: { value: map }, uAlpha: { value: 1 }, uFrame: { value: 0 }, uFrames: { value: frames } }, extra));
    const mesh = plane(w, h, order, mat);
    return { mesh, mat, part: par(mesh, 0, 0, k) };
  };

  /* ---------- A: the boatman ---------- */
  const BODY = [60, 54, 52], STAFF = [52, 42, 36], FACE = [128, 96, 74], RIM = [255, 0, 255];   // sampled from the painted boatman; RIM is a marker (WALKER_FRAG)
  const walkerTex = canvasTex(WALKER_A, (row, x, y, fr) => {
    const ch = row[x];
    if (ch === '#') return y >= 2 && y <= 26 && (x === row.length - 1 || row[x + 1] === '.') ? RIM : BODY;
    return ch === '|' ? STAFF : ch === 'o' ? FACE : null;
  }, [WALKER_A, WALKER_B]);
  const lanternTex = canvasTex(LANTERN, (row, x) => (row[x] === '#' ? [34, 28, 26] : row[x] === 'g' ? [255, 214, 140] : null), [LANTERN]);
  const walker = sprite(36, 60, 64, 5, walkerTex, 2, { uRim: { value: 0 } }, WALKER_FRAG);
  const lantern = sprite(10, 12, 65, 5, lanternTex, 1, { uLit: { value: 1 } }, LANTERN_FRAG);
  const lamp = glowMesh(48, 0, 0xffc070, 66); lamp.part = par(lamp.mesh, 0, 0, 5);
  const spill = glowMesh(60, 0, 0xffb060, 62); spill.part = par(spill.mesh, 322, -610, 5);

  // Lantern pendulum, pivot at the hand (the rod's pivot sits L above the lantern ring's rest point).
  const G = 340, L = 9, DAMP = 2.4;
  const pend = { on: false, th: 0, om: 0, x1: 0, x2: 0, frame: 0, walking: false, sign: 1 };
  function tickWalker(dt, d) {
    const w = walkerAt(d, boatPose());
    if (!w) { pend.on = false; pend.th = pend.om = 0; return; }
    const hx = w.hand.x;
    if (!pend.on) { pend.on = true; pend.x1 = pend.x2 = hx; pend.frame = w.frame; pend.walking = w.walking; pend.th = pend.om = 0; }
    if (dt <= 0) return;
    const a = clamp((hx - 2 * pend.x1 + pend.x2) / (dt * dt), -400, 400);
    pend.x2 = pend.x1; pend.x1 = hx;
    if (w.walking && pend.walking && w.frame !== pend.frame) { pend.om += 0.35 * pend.sign; pend.sign = -pend.sign; }
    pend.frame = w.frame; pend.walking = w.walking;
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
    for (let i = 0; i < n; i++) {
      pend.om += (-(G / L) * Math.sin(pend.th) - DAMP * pend.om - (a / L) * Math.cos(pend.th)) * h;
      pend.th = clamp(pend.th + pend.om * h, -1.4, 1.4);
    }
  }

  const pulse = (a, b, d) => ss(a, a + 0.0015, d) * (1 - ss(b - 0.0015, b, d));

  let walkerInBoat = false;
  function frameWalker(t, d, bp, night) {
    const w = walkerAt(d, bp);
    walker.mesh.visible = lantern.mesh.visible = lamp.mesh.visible = !!w;
    walkerInBoat = !!w && w.inBoat;
    U.uWalker.value.w = 0;
    const doorI = 0.7 * (pulse(T_HOME - 0.0045, T_HOME + 0.0015, d) + pulse(0.7405, 0.7465, d));
    spill.u.intensity.value = doorI;
    spill.mesh.visible = doorI > 0.001;
    if (!w) return;
    const sc = depthScale(w.feet.y) / 2;
    walker.part.k = lantern.part.k = lamp.part.k = w.k;
    const th = pend.th, sn = Math.sin(th), cs = Math.cos(th);
    walker.part.x = Math.round(w.feet.x); walker.part.y = -Math.round(w.feet.y - 30 * sc);
    walker.mesh.scale.set(w.face * sc, sc, 1);
    walker.mat.uniforms.uFrame.value = w.frame; walker.mat.uniforms.uAlpha.value = w.alpha;
    walker.mat.uniforms.uRim.value = w.lit * ss(0.15, 0.6, night);   // the lantern only rims his coat in the dark
    const ringX = w.hand.x + L * sn, ringY = w.hand.y - L + L * cs;
    const lx = Math.round(ringX + 6 * sn), ly = Math.round(ringY + 6 * cs) + w.lanternDrop;
    lantern.part.x = lx; lantern.part.y = -ly;
    lantern.mesh.rotation.z = -th; lantern.mesh.scale.set(sc, sc, 1);
    lantern.mat.uniforms.uAlpha.value = w.alpha; lantern.mat.uniforms.uLit.value = w.lit;
    const f = 1 + 0.12 * Math.sin(t * 9.1) * Math.sin(t * 3.3);
    lamp.part.x = lx; lamp.part.y = -ly;
    lamp.u.intensity.value = 0.55 * w.alpha * f * w.lit;
    U.uWalker.value.set(lx, w.feet.y - 4, 70, 0.85 * w.alpha * f * w.lit);
  }

  /* ---------- B: bats around the castle ---------- */
  const batTex = canvasTex(BAT_UP, (row, x) => (row[x] === '#' ? [20, 18, 24] : null), [BAT_UP, BAT_DOWN]);
  const bats = [];
  for (let i = 0; i < 6; i++) {
    const b = sprite(7, 4, 33, 2, batTex, 2);
    Object.assign(b, { R: rnd(30, 85), w: rnd(0.9, 1.6), phi: rnd(0, 6.283) });
    bats.push(b);
  }
  function frameBats(t, d) {
    const alpha = ss(0.36, 0.42, d) * (1 - ss(0.70, 0.76, d));
    for (const b of bats) {
      b.mesh.visible = alpha >= 0.01;
      if (!b.mesh.visible) continue;
      const { R, w, phi } = b;
      b.part.x = Math.round(1452 + R * Math.cos(w * t + phi) + 12 * Math.sin(2.7 * w * t + 2 * phi));
      b.part.y = -Math.round(178 + 0.45 * R * Math.sin(1.3 * w * t + phi) + 7 * Math.sin(4.1 * t + phi));
      b.mat.uniforms.uFrame.value = Math.floor(t * 9 + phi * 3) % 2;
      b.mat.uniforms.uAlpha.value = alpha;
    }
  }

  /* ---------- C: leaping fish ---------- */
  const fishTex = canvasTex(FISH, (row, x, y) => (row[x] === '#' ? (y === 0 ? [226, 232, 236] : [196, 206, 214]) : null), [FISH]);
  const fishMesh = plane(6, 3, 44, shader(S.SPRITE_FRAG, { map: { value: fishTex }, uAlpha: { value: 1 } }));
  const fishPart = par(fishMesh, 0, 0, 3);
  fishMesh.visible = false;
  const fish = { on: false, x: 0, y: 0, y0: 0, vx: 0, vy: 0, g: 0, s: 1, dir: 1, next: rnd(4, 9) };
  const drops = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xebf0f5, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    m.renderOrder = 44; m.frustumCulled = false; m.visible = false; scene.add(m);
    drops.push({ m, part: par(m, 0, 0, 3), x: 0, y: 0, vx: 0, vy: 0, g: 0, life: 0 });
  }

  function startFish(x, y) {
    const s = 0.55 + 0.45 * (y - 440) / 440, px = y > 660 ? 2 : 1;
    Object.assign(fish, { on: true, x, y, y0: y, s, dir: Math.random() < 0.5 ? -1 : 1, g: 240 * s });
    fish.vx = fish.dir * rnd(26, 40) * s; fish.vy = -rnd(88, 108) * s;
    fishMesh.scale.set(px * (fish.dir > 0 ? -1 : 1), px, 1);   // the sprite's head points left
    fishMesh.visible = true;
    rippleAt(x, y, 0.55);
  }
  function splash() {
    fish.on = false; fishMesh.visible = false;
    fish.next = rnd(6, 13);
    rippleAt(fish.x, fish.y0, 1.0);
    for (const d of drops) {
      Object.assign(d, { x: fish.x, y: fish.y0, vx: (Math.random() < 0.5 ? -1 : 1) * rnd(10, 35) * fish.s, vy: -rnd(50, 90) * fish.s, g: fish.g, life: 0.55 });
      d.m.visible = true;
    }
  }
  function pickSpot() {
    for (let i = 0; i < 12; i++) {
      const x = rnd(880, 1600), y = rnd(440, 880);
      const b = boatPose();                               // keep clear of the boat wherever it is
      if (waterAt(x, y) > 0.9 && !(x > b.x - 135 && x < b.x + 135 && y > b.y - 160 && y < b.y + 100)) return { x, y };
    }
    return null;
  }
  function tickFish(dt, day) {
    if (fish.on) {
      fish.vy += fish.g * dt; fish.x += fish.vx * dt; fish.y += fish.vy * dt;
      if (fish.vy > 0 && fish.y >= fish.y0) { fish.y = fish.y0; splash(); }
      else {
        fishPart.x = Math.round(fish.x); fishPart.y = -Math.round(fish.y);
        const phi = Math.atan2(-fish.vy, Math.abs(fish.vx));
        fishMesh.rotation.z = fish.dir > 0 ? phi : -phi;
      }
    } else {
      fish.next -= dt;
      if (fish.next <= 0 && day.night < 0.5) {
        const p = pickSpot();
        if (p) startFish(p.x, p.y); else fish.next = 1;
      }
    }
    for (const d of drops) {
      if (d.life <= 0) continue;
      d.life -= dt; d.vy += d.g * dt; d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.life <= 0) { d.m.visible = false; continue; }
      d.part.x = Math.round(d.x); d.part.y = -Math.round(d.y);
      d.m.material.opacity = d.life / 0.55;
    }
  }

  /* ---------- E: gust fronts ---------- */
  const gust = { active: false, fx: 0, age: 0, strength: 0, next: rnd(16, 26) };
  function startGust() { gust.active = true; gust.fx = -300; gust.age = 0; gust.strength = 0; }
  function frontAt(x) {
    if (!gust.active) return 0;
    const q = (x - gust.fx) / 240;
    return gust.strength * Math.exp(-q * q);
  }
  function tickGust(dt) {
    if (!gust.active) { gust.next -= dt; if (gust.next <= 0) startGust(); }
    else {
      gust.age += dt; gust.fx += 280 * dt; gust.strength = ss(0, 0.6, gust.age);
      if (gust.fx > 2000) { gust.active = false; gust.strength = 0; gust.next = rnd(16, 26); }
    }
    U.uGustFront.value.set(gust.active ? gust.fx : -9999, gust.active ? gust.strength : 0);
    U.uFlagGust.value = frontAt(688);
  }

  /* ---------- F: silhouettes in the windows ---------- */
  const shadow = { next: rnd(9, 17), run: null };
  function startShadow(i) { shadow.run = { i, p: 0, dir: Math.random() < 0.5 ? 1 : -1 }; }
  function tickShadow(dt, day) {
    if (shadow.run) {
      shadow.run.p += dt / 2.8;
      if (shadow.run.p >= 1) { shadow.run = null; shadow.next = rnd(9, 17); }
    } else if (day.night > 0.6) {
      shadow.next -= dt;
      if (shadow.next <= 0) {
        const lit = [];
        WINDOWS.forEach((w, i) => { if (day.groups[w[2]] > 0.5) lit.push(i); });
        if (lit.length) startShadow(lit[Math.floor(Math.random() * lit.length)]); else shadow.next = 2;
      }
    }
    const r = shadow.run;
    if (r) { const w = WINDOWS[r.i]; U.uShadow.value.set(w[0], w[1], r.dir > 0 ? r.p : 1 - r.p, 1); }
    else U.uShadow.value.w = 0;
  }

  return {
    tick(dt, t, day) {
      tickWalker(dt, day.d);
      tickFish(dt, day);
      tickGust(dt);
      tickShadow(dt, day);
    },
    frame(t, day, bp) { frameWalker(t, day.d, bp, day.night); frameBats(t, day.d); },
    walkerInBoat() { return walkerInBoat; },
    frontAt,
    debug: {
      leap(x, y) { startFish(x, y); },
      gust: startGust,
      shadow(i) { startShadow(clamp(i | 0, 0, WINDOWS.length - 1)); },
    },
  };
}
