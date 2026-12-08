// Three.js renderer for Lantern Cove: layered scene -> 1672x941 target -> bloom -> pixel-crisp composite.
import { clamp, rnd } from '../core/math.js';
import { THREE } from '../core/three.js';
import { ART_W, ART_H, clampView, coverScale } from '../core/view.js';
import { boatAt, PUSH_OFF } from '../world/boatpath.js';
import { sampleDay, phaseAt } from '../world/daycycle.js';
import { DOCKS, upstairsLit } from '../world/schedule.js';
import { createLife } from './life.js';
import * as S from './shaders.js';

const K = [0.85, 1.7, 3.0, 4.6, 6.8, 9.7, 14.0]; // parallax travel by depth
function kOf(i) {
  if (i >= 6) return K[6] * (1 + (i - 6) * 0.1);
  const a = Math.floor(i),
    f = i - a;
  return K[a] * (1 - f) + K[a + 1] * f;
}
const LAYER_KIND = [3, 0, 1, 2, 1, 0, 1];
const LAYER_ORDER = [10, 20, 30, 40, 50, 60, 70];
const LAYER_DEPTH = [0, 1.0, 0.75, 0.6, 0.3, 0.12, 0]; // how far each plate sits in the haze
// The near pier posts (art px rects on the cottage plate) are drawn again over the boatman so he walks behind them.
const POST_CLIP = [
  [836, 800, 23, 100],
  [900, 795, 25, 105],
  [978, 793, 24, 107],
  [1045, 776, 24, 106],
  [1083, 789, 23, 82],
];

function getJSON(url) {
  return fetch(url)
    .then((r) => r.json())
    .catch(() => null);
}
function loadImage(url) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = url;
  });
}
function readPixels(img) {
  if (!img) return null;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  return { w: img.width, h: img.height, data: g.getImageData(0, 0, img.width, img.height).data };
}

export async function createCove(canvas, { onProgress } = {}) {
  if (!THREE) return null;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  renderer.setClearColor(0x2a2018, 1);
  const V2 = THREE.Vector2,
    V3 = THREE.Vector3,
    V4 = THREE.Vector4;

  /* ---------- assets ---------- */
  const [meta, spr] = await Promise.all([getJSON('assets/layers.json'), getJSON('assets/sprites.json')]);
  if (!meta || !spr) return null;
  const urls = new Set([
    'assets/lights.webp',
    'assets/sky-open.webp',
    'assets/flag.webp',
    'assets/boat-layers.webp',
    'assets/flower-mask.webp',
    'assets/layer3-clean.webp',
    'assets/boatman.webp',
    'assets/birds.webp',
  ]);
  const layerFile = (m) => 'assets/' + m.file;
  meta.forEach((m) => {
    urls.add(layerFile(m));
    if (m.mask) urls.add('assets/' + m.mask);
  });
  const total = urls.size;
  let loaded = 0;
  const images = {};
  await Promise.all(
    [...urls].map((u) =>
      loadImage(u).then((img) => {
        images[u] = img;
        loaded++;
        if (onProgress) onProgress(loaded, total);
      }),
    ),
  );
  function mkTex(img) {
    if (!img) return null;
    const t = new THREE.Texture(img);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  }
  const tex = (u) => mkTex(images[u]);
  const boatmanTex = mkTex(images['assets/boatman.webp']); // pixel art: no smoothing between frames or into the light mask
  if (boatmanTex) {
    boatmanTex.minFilter = THREE.NearestFilter;
    boatmanTex.magFilter = THREE.NearestFilter;
  }
  const waterPx = readPixels(images['assets/mask3.webp']);
  const skyPx = readPixels(images['assets/sky-open.webp']);

  /* ---------- shared uniforms ---------- */
  const ripples = [];
  for (let i = 0; i < 6; i++) ripples.push(new V4(0, 0, 0, 0));
  const U = {
    uTime: { value: 0 },
    uGust: { value: 1 },
    uScale: { value: 1 },
    uMul: { value: new V3(1, 1, 1) },
    uAdd: { value: new V3(0, 0, 0) },
    uSat: { value: 1 },
    tLights: { value: tex('assets/lights.webp') },
    uGroups: { value: new V4(1, 1, 1, 1) },
    uGroup5: { value: 1 },
    uPool: { value: 0 },
    uLampColor: { value: new V3(1.0, 0.72, 0.42) },
    uLampTint: { value: new V3(1, 1, 1) },
    uNight: { value: 0 },
    tSkyOpen: { value: tex('assets/sky-open.webp') },
    uStars: { value: 0 },
    uSkyTop: { value: 1 },
    uSkyHz: { value: new V3() },
    uMeteor: { value: new V4(0, 0, -1, 1) },
    uRefl: { value: 1 },
    uMoonPath: { value: new V3() },
    uMoonCol: { value: new V3(0.56, 0.62, 0.76) },
    uRipples: { value: ripples },
    uSmoke: { value: 1 },
    uFogTint: { value: new V3(0.95, 0.92, 0.88) },
    uFogA: { value: 1 },
    uFlies: { value: 0.15 },
    uWalker: { value: new V4(0, 0, 0, 0) },
    uShadow: { value: new V4(0, 0, 0, 0) },
    uGustFront: { value: new V2(-9999, 0) },
    uFlagGust: { value: 0 },
    uHaze: { value: new V4(0, 0, 0, 0) },
    uMoonPos: { value: new V3() },
    uBoatLamp: { value: new V3() },
    uMilky: { value: 0 },
  };
  const uBirdAlpha = { value: 1 };

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, ART_W, 0, -ART_H, -100, 100);

  function shader(frag, own, extra) {
    const o = {
      uniforms: Object.assign({}, U, own),
      vertexShader: S.VERT,
      fragmentShader: frag,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    };
    if (extra) Object.assign(o, extra);
    return new THREE.ShaderMaterial(o);
  }
  // Parallax parts: position is (x, y) in scene space (y up) before the depth shift.
  const parts = [];
  function par(obj, x, y, k) {
    const p = { o: obj, x, y, k };
    obj.position.x = x;
    obj.position.y = y;
    parts.push(p);
    return p;
  }
  function plane(w, h, order, mat) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.renderOrder = order;
    m.frustumCulled = false;
    scene.add(m);
    return m;
  }

  /* ---------- layers ---------- */
  let cottage = null;
  meta.forEach((m) => {
    const map = tex(layerFile(m));
    if (!map) return;
    const mask = m.mask ? tex('assets/' + m.mask) : null;
    const fm = m.i === 6 ? tex('assets/flower-mask.webp') : null;
    const clean = m.i === 3 ? tex('assets/layer3-clean.webp') : null;
    const mat = shader(S.LAYER_FRAG, {
      map: { value: map },
      mask: { value: mask || map },
      hasMask: { value: mask ? 1 : 0 },
      flowerMask: { value: fm || map },
      hasFlowerMask: { value: fm ? 1 : 0 },
      cleanMap: { value: clean || map },
      hasClean: { value: clean ? 1 : 0 },
      size: { value: new V2(m.w, m.h) },
      origin: { value: new V2(m.x, m.y) },
      kind: { value: LAYER_KIND[m.i] },
      uDepth: { value: LAYER_DEPTH[m.i] },
      hasClip: { value: 0 },
      uClip: { value: POST_CLIP.map(() => new V4()) },
    });
    par(plane(m.w, m.h, LAYER_ORDER[m.i], mat), m.x + m.w / 2, -(m.y + m.h / 2), m.i);
    if (m.i === 5) cottage = { m, mat };
  });
  if (cottage) {
    // same plate, same uniforms, clipped to the posts and drawn above the boatman
    const { m, mat } = cottage;
    const clipMat = shader(
      S.LAYER_FRAG,
      Object.assign({}, mat.uniforms, {
        hasClip: { value: 1 },
        uClip: { value: POST_CLIP.map((r) => new V4(r[0], r[1], r[2], r[3])) },
      }),
    );
    par(plane(m.w, m.h, 65.5, clipMat), m.x + m.w / 2, -(m.y + m.h / 2), m.i);
  }

  /* ---------- sun, moon ---------- */
  const sunU = {
    uCore: { value: new V3(0.992, 0.98, 0.89) },
    uRim: { value: new V3(0.99, 0.925, 0.785) },
    uVis: { value: 1 },
  };
  const sunMesh = plane(140, 140, 15, shader(S.SUN_FRAG, sunU));
  const sunPart = par(sunMesh, 1133, -285, 0);
  const moonU = { uVis: { value: 0 }, uCenter: { value: new V2(860, 335) } };
  const moonMesh = plane(96, 96, 15, shader(S.MOON_FRAG, moonU));
  const moonPart = par(moonMesh, 860, -335, 0);

  const glows = [];
  // opt: f flicker speed, group (index into day.groups or -1), na/nb: intensity = base*flicker*on*(na + nb*night)
  function glowMesh(r, intensity, color, order) {
    const u = { color: { value: new THREE.Color(color) }, intensity: { value: intensity } };
    const mesh = plane(r * 2, r * 2, order, shader(S.GLOW_FRAG, u, { blending: THREE.AdditiveBlending }));
    return { mesh, u };
  }
  function addGlow(x, y, r, base, color, order, k, opt) {
    const g = glowMesh(r, base, color, order);
    g.part = par(g.mesh, x, -y, k);
    Object.assign(g, { base, f: 3, group: -1, na: 1, nb: 0, ph: rnd(0, 6.28) }, opt);
    glows.push(g);
    return g;
  }
  const sunGlow = addGlow(1133, 285, 190, 0.26, 0xffdc9a, 25, 1, { f: 0.7 });
  const moonGlows = [
    [110, 0.2],
    [260, 0.07],
  ].map(([r, b]) => {
    const g = glowMesh(r, 0, 0xb8c8f0, 16);
    g.part = par(g.mesh, 860, -335, 0);
    g.base = b;
    return g;
  });

  /* ---------- fog ---------- */
  function addFog(x, y, w, h, order, k, speed, density, seed) {
    const m = plane(
      w,
      h,
      order,
      shader(S.FOG_FRAG, {
        size: { value: new V2(w, h) },
        origin: { value: new V2(x, y) },
        speed: { value: speed },
        density: { value: density },
        seed: { value: seed },
      }),
    );
    par(m, x + w / 2, -(y + h / 2), k);
  }
  addFog(300, 262, 520, 130, 56, 2, 0.027, 0.9, 3.1);
  addFog(330, 370, 640, 145, 56, 4, -0.026, 0.72, 4.2);
  addFog(1150, 395, 522, 100, 31, 2, -0.022, 0.9, 7.7);
  addFog(1250, 600, 422, 230, 48, 3, -0.03, 0.95, 11.2);
  addFog(690, 560, 430, 200, 48, 3, 0.034, 0.95, 5.4);
  addFog(540, 600, 380, 170, 55, 4, 0.028, 0.9, 1.3);

  /* ---------- lights: windows, lanterns, lighthouse ---------- */
  [
    [1454, 193, 16],
    [1424, 234, 18],
    [1438, 234, 16],
    [1468, 234, 18],
    [1453, 271, 22],
  ].forEach((g) => addGlow(g[0], g[1], g[2], 0.22, 0xffc880, 32, 2, { f: 4, group: 4, na: 0.3, nb: 0.9 }));
  const lampGlow = addGlow(688, 240, 62, 0.55, 0xffcf8a, 52, 4, { f: 1.2, group: 3, na: 0.35, nb: 1.0 });
  const beams = [];
  for (let b = 0; b < 2; b++) {
    const bu = { intensity: { value: 0 } };
    const bm = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      shader(S.BEAM_FRAG, bu, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
    );
    bm.geometry.translate(0.5, 0, 0);
    bm.renderOrder = 52;
    bm.frustumCulled = false;
    scene.add(bm);
    par(bm, 688, -240, 4);
    beams.push({ m: bm, u: bu, off: b * Math.PI });
  }
  [
    [222, 458, 40, 1, 2.6],
    [408, 458, 40, 1, 2.6],
    [205, 541, 44, 2, 2.6],
    [280, 541, 44, 2, 2.6],
    [348, 552, 26, 2, 2.6],
    [390, 575, 30, 3, 3.4],
    [468, 559, 28, 3, 3.4],
    [611, 590, 44, 3, 3.9],
  ].forEach((g) => addGlow(g[0], g[1], g[2], 0.3, 0xffc070, 63, 5, { f: g[4], group: g[3] - 1, na: 0.35, nb: 1.0 }));

  /* ---------- flag ---------- */
  if (spr.flag && images['assets/flag.webp']) {
    const fb = spr.flag;
    const fm = shader(
      S.SPRITE_FRAG,
      { map: { value: tex('assets/flag.webp') }, uAlpha: { value: 1 } },
      { vertexShader: S.FLAG_VERT },
    );
    const fmesh = new THREE.Mesh(new THREE.PlaneGeometry(fb[2], fb[3], 29, 1), fm);
    fmesh.geometry.translate(fb[2] / 2, 0, 0);
    fmesh.renderOrder = 53;
    fmesh.frustumCulled = false;
    scene.add(fmesh);
    par(fmesh, fb[0], -(fb[1] + fb[3] / 2), 4);
  }

  /* ---------- boat: sails between mooring and pier, rocks on the swell; its lantern rides along ---------- */
  // Group renderOrder is left at 0: three sorts by group order first, which would lift the whole group above every plate.
  // flipGroup turns the hull about its centre (sprite px 112; the pivot is 125) so the boat can head either way.
  let boatGroup = null,
    boatPart = null,
    flipGroup = null,
    boatFront = null,
    boatGlow = null,
    boatSpark = null;
  const bu = {}; // uniforms shared by the boat's two meshes
  if (images['assets/boat-layers.webp']) {
    const pvx = 1350,
      pvy = 615;
    Object.assign(bu, {
      tBoat: { value: tex('assets/boat-layers.webp') },
      tWater: { value: tex('assets/mask3.webp') },
      uSail: { value: 1 },
      uFurl: { value: 0 },
      uMan: { value: 1 },
      uWake: { value: 0 },
      uLayerOnly: { value: -1 },
      uXf: { value: new V4() },
    });
    boatGroup = new THREE.Group();
    flipGroup = new THREE.Group();
    flipGroup.position.x = -13;
    boatGroup.add(flipGroup);
    const boatPlane = (order, own) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(250, 240), shader(S.BOAT_FRAG, Object.assign({}, bu, own)));
      m.position.set(13, 30, 0);
      m.renderOrder = order;
      m.frustumCulled = false;
      flipGroup.add(m);
      return m;
    };
    boatPlane(45);
    boatFront = boatPlane(65.5, { uLayerOnly: { value: 7 } }); // near hull only, over the boatman's legs while he stands in the boat
    boatFront.visible = false;
    const lx = -54 + 13,
      ly = 18;
    boatGlow = glowMesh(24, 0, 0xffc070, 46);
    scene.remove(boatGlow.mesh);
    boatGlow.mesh.position.set(lx, ly, 0);
    flipGroup.add(boatGlow.mesh);
    boatSpark = new THREE.Mesh(
      new THREE.PlaneGeometry(3, 3),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.0, 0.85, 0.5),
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
      }),
    );
    boatSpark.position.set(lx, ly, 0);
    boatSpark.renderOrder = 46;
    boatSpark.frustumCulled = false;
    flipGroup.add(boatSpark);
    scene.add(boatGroup);
    boatPart = par(boatGroup, pvx, -pvy, 3);
  }

  /* ---------- birds: two wings swing about the body; all seven share one atlas ---------- */
  const birds = [];
  const birdTex = tex('assets/birds.webp'),
    birdImg = images['assets/birds.webp'];
  spr.birds.forEach((box, i) => {
    if (!birdTex) return;
    const w = box[2],
      h = box[3],
      half = w / 2;
    const [ax, ay] = spr.birdAtlas[i],
      AW = birdImg.width,
      AH = birdImg.height;
    const grp = new THREE.Group();
    function wing(u0, u1, left) {
      // u0..u1: the wing's share of the bird, left to right
      const g = new THREE.PlaneGeometry(half, h);
      const uv = g.attributes.uv;
      for (let q = 0; q < uv.count; q++) {
        // into the bird's rect in the atlas (v = 1 is the image's top row)
        const x = u0 + (u1 - u0) * uv.getX(q),
          y = uv.getY(q);
        uv.setXY(q, (ax + x * w) / AW, 1 - (ay + (1 - y) * h) / AH);
      }
      const m = new THREE.Mesh(g, shader(S.SPRITE_FRAG, { map: { value: birdTex }, uAlpha: uBirdAlpha }));
      m.renderOrder = 47;
      m.frustumCulled = false;
      m.position.set(left ? -half / 2 : half / 2, h * 0.15, 0);
      const pivot = new THREE.Group();
      pivot.add(m);
      grp.add(pivot);
      return pivot;
    }
    const L = wing(0, 0.5, true),
      R = wing(0.5, 1, false);
    scene.add(grp);
    const bd = {
      g: grp,
      L,
      R,
      x: box[0] + w / 2,
      y: box[1] + h / 2,
      vx: -rnd(9, 16),
      ph: rnd(0, 6.28),
      fl: rnd(2.6, 3.6),
    };
    bd.part = par(grp, bd.x, -bd.y, 2.5);
    birds.push(bd);
  });

  /* ---------- the living cove: boatman, bats, fish, gusts, window silhouettes ---------- */
  const life = createLife({
    U,
    S,
    scene,
    par,
    plane,
    glowMesh,
    shader,
    rippleAt,
    waterAt,
    kOf,
    boatPose: boatNow,
    boatmanTex,
  });

  /* ---------- points: fireflies, smoke, leaves ---------- */
  function points(n, frag, blending, order, k) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3),
      size = new Float32Array(n),
      alpha = new Float32Array(n),
      phase = new Float32Array(n),
      col = new Float32Array(n * 3);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: Object.assign({}, U),
      vertexShader: S.POINT_VERT,
      fragmentShader: frag,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending,
    });
    const p = new THREE.Points(g, mat);
    p.renderOrder = order;
    p.frustumCulled = false;
    scene.add(p);
    par(p, 0, 0, k);
    const flag = (name) => {
      g.attributes[name].needsUpdate = true;
    };
    return { p, pos, size, alpha, phase, col, n, flag, items: [] };
  }

  const flies = points(34, S.FIREFLY_FRAG, THREE.AdditiveBlending, 72, 6);
  const anchors = [
    [90, 560, 400, 190],
    [30, 790, 230, 120],
    [300, 650, 400, 110],
    [860, 560, 140, 150],
    [600, 470, 190, 80],
    [150, 380, 160, 100],
  ];
  for (let f = 0; f < flies.n; f++) {
    const a = anchors[f % anchors.length];
    const it = {
      ax: a[0] + rnd(0, a[2]),
      ay: a[1] + rnd(0, a[3]),
      rx: rnd(14, 46),
      ry: rnd(8, 26),
      sx: rnd(0.15, 0.4),
      sy: rnd(0.2, 0.5),
      ph: rnd(0, 6.28),
    };
    flies.items.push(it);
    flies.size[f] = 9;
    flies.alpha[f] = 0.95;
    flies.phase[f] = it.ph * 3;
    flies.col[f * 3] = 1.0;
    flies.col[f * 3 + 1] = 0.9;
    flies.col[f * 3 + 2] = 0.5;
  }
  ['aSize', 'aAlpha', 'aPhase', 'aColor'].forEach(flies.flag);

  const SMOKE_LIFE = 4;
  const smoke = points(8, S.SMOKE_FRAG, THREE.NormalBlending, 61, 5);
  for (let s = 0; s < smoke.n; s++) {
    smoke.items.push({ t: (s * SMOKE_LIFE) / smoke.n, ox: rnd(-2, 2), dx: 0 });
    smoke.col[s * 3] = 0.96;
    smoke.col[s * 3 + 1] = 0.94;
    smoke.col[s * 3 + 2] = 0.91;
  }
  smoke.flag('aColor');

  function newLeaf(first) {
    const l = {
      x: rnd(120, 520),
      y: rnd(60, 300),
      vy: rnd(8, 22),
      vx: rnd(18, 42),
      sw: rnd(10, 26),
      sf: rnd(1.0, 2.2),
      ph: rnd(0, 6.28),
      t: 0,
    };
    if (first) {
      l.t = rnd(0, 18);
      l.x += l.vx * l.t * 0.8;
      l.y += l.vy * l.t;
    }
    return l;
  }
  const leaves = points(18, S.LEAF_FRAG, THREE.NormalBlending, 80, 7);
  const LC = [
    [0.76, 0.6, 0.37],
    [0.6, 0.44, 0.25],
    [0.85, 0.72, 0.48],
    [0.66, 0.51, 0.3],
  ];
  for (let l = 0; l < leaves.n; l++) {
    const leaf = newLeaf(true);
    leaves.items.push(leaf);
    leaves.phase[l] = leaf.ph;
    const c = LC[l % 4];
    leaves.col[l * 3] = c[0];
    leaves.col[l * 3 + 1] = c[1];
    leaves.col[l * 3 + 2] = c[2];
  }
  leaves.flag('aColor');
  leaves.flag('aPhase');

  /* ---------- post ---------- */
  const rtOpts = {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
  };
  const BW = 418,
    BH = 235;
  const rtScene = new THREE.WebGLRenderTarget(ART_W, ART_H, rtOpts);
  const rtA = new THREE.WebGLRenderTarget(BW, BH, rtOpts),
    rtB = new THREE.WebGLRenderTarget(BW, BH, rtOpts);
  const postScene = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const postMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  postMesh.frustumCulled = false;
  postScene.add(postMesh);
  const post = (frag, uniforms) =>
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: S.POST_VERT,
      fragmentShader: frag,
      depthTest: false,
      depthWrite: false,
    });
  const brightMat = post(S.BRIGHT_FRAG, {
    tSrc: { value: rtScene.texture },
    uTexel: { value: new V2(1 / ART_W, 1 / ART_H) },
    uThreshold: { value: 0.86 },
    uKnee: { value: 0.12 },
  });
  const blurMat = post(S.BLUR_FRAG, { tSrc: { value: null }, uDir: { value: new V2() } });
  const rtR = new THREE.WebGLRenderTarget(BW, BH, rtOpts);
  const raysMat = post(S.RAYS_FRAG, {
    tSrc: { value: rtScene.texture },
    uLight: { value: new V2(0.68, 0.7) },
    uThr: { value: 0.72 },
    uRadius: { value: 0.16 },
    uAspect: { value: ART_W / ART_H },
  });
  const comp = {
    tRays: { value: rtR.texture },
    uRays: { value: new V4(1, 0.85, 0.6, 0) },
    uRaysAt: { value: new V2(1133, 285) },
    tScene: { value: rtScene.texture },
    tBloom: { value: rtA.texture },
    uStage: { value: new V2(1, 1) },
    uView: { value: new V3(ART_W / 2, ART_H / 2, 1) },
    uRt: { value: new V2(ART_W, ART_H) },
    uRtScale: { value: 1 },
    uBloom: { value: 0.3 },
    uVignette: { value: 0.22 },
    uTime: U.uTime,
    uSpot: { value: new V4(0, 0, 100, 0) },
    uFade: { value: 1 },
  };
  const compMat = post(S.COMPOSITE_FRAG, comp);
  function pass(mat, target) {
    postMesh.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(postScene, postCam);
  }
  function blur(src, dst, dx, dy, spread) {
    blurMat.uniforms.tSrc.value = src.texture;
    blurMat.uniforms.uDir.value.set((dx * spread) / BW, (dy * spread) / BH);
    pass(blurMat, dst);
  }

  /* ---------- state ---------- */
  let t = 0,
    cssW = 0,
    cssH = 0,
    pr = 1;
  let view = { cx: ART_W / 2, cy: ART_H / 2, zoom: 1 };
  const cam = { x: 0, y: 0 };
  let day = sampleDay(0);
  let ripIdx = 0,
    meteorAge = -1,
    nextMeteor = rnd(14, 32);

  function rippleAt(x, y, strength = 1) {
    ripples[ripIdx].set(x, y, t, strength);
    ripIdx = (ripIdx + 1) % ripples.length;
  }

  // Height of the same wave the water shader draws, summed over the live ripples.
  // Returns the signed wave height h and the unsigned envelope e (the ring itself) at a point.
  function waveField(x, y) {
    let h = 0,
      e = 0;
    for (const r of ripples) {
      const age = t - r.z;
      if (r.w <= 0 || age < 0 || age > 4.5) continue;
      const qx = x - r.x,
        qy = (y - r.y) * 3.2,
        dist = Math.hypot(qx, qy),
        front = age * 46;
      const rel = (dist - front) / 18;
      const env = Math.exp(-rel * rel) * Math.exp(-0.85 * age) * r.w;
      h += Math.sin((dist - front) * 0.42) * env;
      e += env;
    }
    return { h, e };
  }
  const boatPhys = { y: 0, vy: 0, th: 0, vth: 0 };
  const boatSwayNow = () => (boatGroup ? 1.5 * Math.sin(t * 0.8) : 0);
  const boatBobNow = () => (boatGroup ? 2.2 * Math.sin(t * 1.3) + boatPhys.y : 0);
  function boatNow() {
    // pivot in art px with the swell's sway and bob: what the boatman rides
    const p = boatAt(day.d);
    return { x: p.x + boatSwayNow(), y: p.y - boatBobNow() };
  }
  function tickBoat(dt) {
    const p = boatAt(day.d),
      py = p.y + 25;
    const mid = waveField(p.x, py),
      r = waveField(p.x + 60, py),
      l = waveField(p.x - 60, py);
    const ty = 5 * mid.e + 4 * mid.h; // the boat rises as a ring passes
    const tth = 0.1 * (r.e - l.e) + 0.05 * (r.h - l.h);
    const n = Math.max(1, Math.ceil(dt * 120)),
      h = dt / n;
    for (let i = 0; i < n; i++) {
      boatPhys.vy += (90 * (ty - boatPhys.y) - 9 * boatPhys.vy) * h;
      boatPhys.y += boatPhys.vy * h;
      boatPhys.vth += (70 * (tth - boatPhys.th) - 8 * boatPhys.vth) * h;
      boatPhys.th += boatPhys.vth * h;
    }
  }

  function launchMeteor(x, y) {
    U.uMeteor.value.set(x, y, 0, Math.random() < 0.5 ? -1 : 1);
    meteorAge = 0;
  }

  function setPhase(d) {
    day = sampleDay(d);
    day.groups[0] *= upstairsLit(day.d); // dark while the boatman sleeps
    U.uMul.value.fromArray(day.mul);
    U.uAdd.value.fromArray(day.add);
    U.uSat.value = day.sat;
    U.uGroups.value.set(day.groups[0], day.groups[1], day.groups[2], day.groups[3]);
    U.uGroup5.value = day.groups[4];
    U.uPool.value = day.pool;
    U.uLampTint.value.fromArray(day.lampTint);
    U.uNight.value = day.night;
    U.uStars.value = day.stars;
    U.uSkyTop.value = day.skyTop;
    U.uSkyHz.value.fromArray(day.skyHz);
    U.uRefl.value = day.refl;
    U.uFogTint.value.fromArray(day.fogTint);
    U.uFogA.value = day.fogA;
    U.uFlies.value = day.flies;
    U.uMoonPath.value.set(day.moon.x, 0, day.moon.path * (0.3 + 0.7 * skyAt(day.moon.x, day.moon.y))); // a clouded moon lays a dimmer path
    U.uHaze.value.set(day.haze[0], day.haze[1], day.haze[2], day.hazeA);
    U.uMoonPos.value.set(day.moon.x, day.moon.y, day.moon.vis);
    U.uMilky.value = day.milky;

    const sun = day.sun,
      moon = day.moon;
    sunU.uCore.value.fromArray(sun.core);
    sunU.uRim.value.fromArray(sun.rim);
    sunU.uVis.value = sun.vis;
    sunMesh.visible = sun.vis > 0.001;
    sunPart.x = sun.x;
    sunPart.y = -sun.y;
    sunGlow.part.x = sun.x;
    sunGlow.part.y = -sun.y;
    sunGlow.base = sun.glow;
    sunGlow.mesh.visible = sun.glow > 0.001;
    moonU.uVis.value = moon.vis;
    moonU.uCenter.value.set(moon.x, moon.y);
    moonMesh.visible = moon.vis > 0.001;
    moonPart.x = moon.x;
    moonPart.y = -moon.y;
    const open = skyAt(moon.x, moon.y);
    moonGlows.forEach((g) => {
      g.part.x = moon.x;
      g.part.y = -moon.y;
      g.u.intensity.value = g.base * moon.vis * (0.25 + 0.75 * open);
      g.mesh.visible = moon.vis > 0.001;
    });
    uBirdAlpha.value = day.birds;
    birds.forEach((b) => {
      b.g.visible = day.birds > 0.001;
    });
  }

  function skyAt(x, y) {
    if (!skyPx) return 1;
    const px = Math.floor((x / ART_W) * skyPx.w),
      py = Math.floor((y / ART_H) * skyPx.h);
    if (px < 0 || py < 0 || px >= skyPx.w || py >= skyPx.h) return 0;
    return skyPx.data[(py * skyPx.w + px) * 4] / 255;
  }
  function waterAt(x, y) {
    if (!waterPx) return 0;
    const px = Math.floor(x - 811),
      py = Math.floor(y - 350);
    if (px < 0 || py < 0 || px >= waterPx.w || py >= waterPx.h) return 0;
    return waterPx.data[(py * waterPx.w + px) * 4] / 255;
  }

  // Stateful motion: particles, birds, meteors. Everything that is a pure function of time lives in updateFrame.
  let torn = false,
    prevD = null;
  const midnight = { t0: 0, left: [] },
    MIDNIGHT = phaseAt(0, 0); // four shooting stars when the clock strikes twelve
  function tickMidnight() {
    if (prevD !== null) {
      const dd = Math.abs(day.d - prevD);
      const fwd = (a) => prevD < a && day.d >= a && Math.min(dd, 1 - dd) < 0.01;
      if (fwd(MIDNIGHT)) {
        midnight.t0 = t;
        midnight.left = [1.0, 4.2, 7.5, 10.5];
      }
      if (fwd(DOCKS)) rippleAt(1113, 840, 0.6); // the boat bumps the pier
      // and pushes off
      if (fwd(PUSH_OFF)) {
        const p = boatAt(day.d);
        rippleAt(p.x, p.y + 22, 0.35);
      }
    }
    prevD = day.d;
    if (midnight.left.length && meteorAge < 0 && t - midnight.t0 >= midnight.left[0]) {
      midnight.left.shift();
      for (let i = 0; i < 10; i++) {
        const x = rnd(700, 1500),
          y = rnd(40, 170);
        if (skyAt(x, y) > 0.5) {
          launchMeteor(x, y);
          break;
        }
      }
    }
  }
  function tick(dt) {
    t += dt;
    tickMidnight();
    life.tick(dt, t, day);
    tickBoat(dt);

    if (birds.length && day.birds > 0.001)
      birds.forEach((b) => {
        b.x += b.vx * dt;
        if (b.x < -60) b.x = ART_W + 60;
      });

    for (let i = 0; i < flies.n; i++) {
      const it = flies.items[i];
      flies.pos[i * 3] = it.ax + Math.sin(t * it.sx + it.ph) * it.rx + Math.sin(t * it.sx * 2.3 + it.ph) * 6;
      flies.pos[i * 3 + 1] = -(it.ay + Math.cos(t * it.sy + it.ph) * it.ry);
    }
    flies.flag('position');

    for (let s = 0; s < smoke.n; s++) {
      const sm = smoke.items[s];
      sm.t += dt;
      if (sm.t > SMOKE_LIFE) {
        sm.t -= SMOKE_LIFE;
        sm.ox = rnd(-2, 2);
        sm.dx = 0;
      }
      sm.dx += 26 * life.frontAt(305) * dt; // a gust pushes the smoke downwind
      const k = sm.t / SMOKE_LIFE;
      smoke.pos[s * 3] = 305 + sm.ox + sm.dx - 3 * sm.t + Math.sin(sm.t * 1.3) * 2;
      smoke.pos[s * 3 + 1] = -(290 - 14 * sm.t);
      smoke.size[s] = 6 + 12 * k;
      smoke.alpha[s] = 0.28 * Math.sin(Math.PI * k);
    }
    smoke.flag('position');
    smoke.flag('aSize');
    smoke.flag('aAlpha');

    const wind = 0.8 + 0.5 * Math.sin(t * 0.5) + 0.3 * Math.sin(t * 1.3 + 2);
    const crown = life.frontAt(325); // the front tears leaves off the oak as it passes
    if (crown > 0.5 && !torn) {
      torn = true;
      for (let l = 0, n = 0; l < leaves.n && n < 4; l++) {
        if (leaves.items[l].t > 6) {
          leaves.items[l] = newLeaf(false);
          leaves.phase[l] = leaves.items[l].ph;
          n++;
        }
      }
    } else if (crown < 0.05) torn = false;
    for (let l = 0; l < leaves.n; l++) {
      let lf = leaves.items[l];
      lf.t += dt;
      lf.y += (lf.vy + Math.sin(lf.t * lf.sf * 1.7 + lf.ph) * 8) * dt;
      lf.x += (lf.vx * (wind + 2.2 * life.frontAt(lf.x)) + Math.cos(lf.t * lf.sf + lf.ph) * lf.sw) * dt;
      if (lf.y > 900 || lf.x > 1720) {
        leaves.items[l] = lf = newLeaf(false);
        leaves.phase[l] = lf.ph;
      }
      leaves.pos[l * 3] = lf.x;
      leaves.pos[l * 3 + 1] = -lf.y;
      leaves.size[l] = 8 + 5 * Math.abs(Math.sin(lf.t * 3.0 + lf.ph));
      leaves.alpha[l] = clamp(Math.min(lf.t * 1.5, (1700 - lf.x) / 120), 0, 1);
    }
    leaves.flag('position');
    leaves.flag('aSize');
    leaves.flag('aAlpha');
    leaves.flag('aPhase');

    if (meteorAge >= 0) {
      meteorAge += dt;
      if (meteorAge > 1.1) meteorAge = -1;
    } else if (day.stars > 0.6) {
      nextMeteor -= dt;
      if (nextMeteor <= 0) {
        launchMeteor(rnd(300, 1400), rnd(30, 160));
        nextMeteor = rnd(14, 32);
      }
    }
    U.uMeteor.value.z = meteorAge;
  }

  function updateFrame() {
    U.uTime.value = t;
    U.uGust.value = 0.8 + 0.2 * Math.sin(t * 0.45) + 0.1 * Math.sin(t * 1.1 + 1);
    const night = day.night;

    const pose = boatAt(day.d),
      boatBob = boatBobNow(),
      boatSway = boatSwayNow();
    const flip = Math.abs(pose.flip) < 0.22 ? (pose.flip < 0 ? -0.22 : 0.22) : pose.flip; // mid-turn the hull is seen end-on: narrow, never a bare mast
    if (boatGroup) {
      boatGroup.rotation.z = 0.018 * Math.sin(t * 1.05) + 0.006 * Math.sin(t * 2.3) + boatPhys.th;
      boatPart.x = pose.x;
      boatPart.y = -pose.y;
      flipGroup.scale.x = flip;
      bu.uSail.value = pose.sail;
      bu.uFurl.value = pose.furl;
      bu.uMan.value = pose.man;
      bu.uWake.value = pose.wake;
      bu.uXf.value.set(pose.x - 13 + boatSway, pose.y - 150 - boatBob, flip, 0);
      boatGlow.u.intensity.value = 0.45 * night * pose.lampOn;
      boatSpark.material.opacity = night * pose.lampOn;
    }

    if (day.birds > 0.001)
      birds.forEach((b) => {
        const by = b.y + Math.sin(t * 0.8 + b.ph) * 5;
        const ang = 0.34 * Math.sin(t * b.fl * 2.0 + b.ph) + 0.04;
        b.L.rotation.z = -ang;
        b.R.rotation.z = ang;
        b.part.x = b.x;
        b.part.y = -by;
      });

    // two opposite beams turning; the lamp flares when a beam points at the viewer
    const phi = t * 0.5;
    beams.forEach((bm) => {
      const c = Math.cos(phi + bm.off);
      bm.m.scale.set(760 * c, 80, 1);
      bm.u.intensity.value = (0.1 + 0.32 * night) * Math.pow(Math.abs(c), 1.6) * day.groups[3]; // out with the lighthouse lamp
    });

    glows.forEach((g) => {
      const f = 1 + 0.18 * Math.sin(t * g.f + g.ph) + 0.08 * Math.sin(t * g.f * 2.7 + g.ph * 2.0);
      let v = g.base * f;
      if (g.group >= 0) v *= day.groups[g.group] * (g.na + g.nb * night);
      if (g === lampGlow) v += night * 1.2 * Math.pow(Math.max(Math.sin(phi), 0), 30);
      g.u.intensity.value = v;
    });

    // lantern in art px for its reflection
    U.uBoatLamp.value.set(
      pose.x + (-13 - 41 * flip) + boatSway,
      pose.y - 18 - boatBob,
      boatGroup ? night * pose.lampOn : 0,
    );
    day.gust = life.frontAt(view.cx); // the wind in the soundscape follows the front
    life.frame(t, day, { x: pose.x + boatSway, y: pose.y - boatBob });
    if (boatFront) boatFront.visible = life.walkerInBoat();
    parts.forEach((p) => {
      const k = kOf(p.k);
      p.o.position.x = p.x - cam.x * k + (p.o === boatGroup ? boatSway : 0);
      p.o.position.y = p.y + cam.y * k * 0.82 + (p.o === boatGroup ? boatBob : 0);
    });
  }

  function render() {
    updateFrame();
    renderer.setRenderTarget(rtScene);
    renderer.render(scene, camera);

    brightMat.uniforms.uThreshold.value = day.bloomThr;
    pass(brightMat, rtA);
    blur(rtA, rtB, 1, 0, 1);
    blur(rtB, rtA, 0, 1, 1);
    blur(rtA, rtB, 1, 0, 2);
    blur(rtB, rtA, 0, 1, 2);

    const rays = day.rays || { amt: 0 };
    if (rays.amt > 0.001) {
      raysMat.uniforms.uLight.value.set(rays.x / ART_W, 1 - rays.y / ART_H);
      raysMat.uniforms.uThr.value = rays.thr;
      raysMat.uniforms.uRadius.value = 0.22;
      pass(raysMat, rtR);
      comp.uRaysAt.value.set(rays.x, rays.y);
    }
    comp.uRays.value.set(rays.col ? rays.col[0] : 1, rays.col ? rays.col[1] : 1, rays.col ? rays.col[2] : 1, rays.amt);

    const sdb = renderer.getDrawingBufferSize(new V2());
    comp.uStage.value.copy(sdb);
    comp.uView.value.set(view.cx, view.cy, coverScale(cssW, cssH) * view.zoom * pr);
    comp.uBloom.value = day.bloomAmt;
    comp.uVignette.value = day.vignette;
    pass(compMat, null);
  }

  const cove = {
    ART_W,
    ART_H,
    setSize(w, h) {
      cssW = Math.max(1, w);
      cssH = Math.max(1, h);
      pr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(pr);
      renderer.setSize(cssW, cssH, false);
      view = clampView(view, cssW, cssH);
    },
    setView(v) {
      view = clampView(v, cssW || 1, cssH || 1);
    },
    getView() {
      return view;
    },
    setParallax(x, y) {
      cam.x = x;
      cam.y = y;
    },
    layerShift(k) {
      return { x: -cam.x * kOf(k), y: -cam.y * kOf(k) * 0.82 };
    },
    setPhase,
    getDay() {
      return day;
    },
    tick,
    setSpotlight(x, y, r, amount) {
      comp.uSpot.value.set(x, y, r, amount);
    },
    setFade(f) {
      comp.uFade.value = f;
    },
    ripple: rippleAt,
    meteor: launchMeteor,
    leap: life.debug.leap,
    gust: life.debug.gust,
    shadow: life.debug.shadow,
    boatState() {
      return { y: boatPhys.y, theta: boatPhys.th };
    },
    boatPose() {
      const p = boatAt(day.d);
      return { x: p.x, y: p.y, flip: p.flip, sail: p.sail };
    },
    sampleWater: waterAt,
    sampleOpenSky: skyAt,
    render,
  };
  cssW = canvas.clientWidth || 1;
  cssH = canvas.clientHeight || 1;
  setPhase(0);
  return cove;
}
