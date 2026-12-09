// All GLSL for Lantern Cove. Scene materials share the GRADE uniforms so one update per frame grades everything.

export const NOISE = `
float hh(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hh(i), hh(i + vec2(1.0, 0.0)), f.x), mix(hh(i + vec2(0.0, 1.0)), hh(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn(p); p *= 2.03; a *= 0.5; } return s; }
`;

export const GRADE = `
uniform vec3 uMul; uniform vec3 uAdd; uniform float uSat;
uniform sampler2D tLights; uniform vec4 uGroups; uniform float uGroup5;
uniform float uPool; uniform vec3 uLampColor; uniform vec3 uLampTint; uniform float uNight; uniform float uTime;
uniform vec4 uHaze;                             // aerial perspective: rgb colour, a amount (times each plate's depth)
uniform vec4 uWalker;                           // night watchman's lantern pool: x, y, radius, strength
uniform vec4 uShadow;                           // a figure passing a window: x, y, progress 0..1, on
float gEmis;                                    // set by gradeLit: how much of this pixel is a lit window
vec3 gradeSimple(vec3 c){ float l = dot(c, vec3(0.299, 0.587, 0.114)); return mix(vec3(l), c, uSat) * uMul + uAdd; }
float windowShadow(vec2 w){               // head and shoulders crossing a lit window
  if (uShadow.w <= 0.0) return 0.0;
  float sx = uShadow.x + (uShadow.z - 0.5) * 46.0;
  vec2 hd = (w - vec2(sx, uShadow.y - 7.0)) / vec2(5.0, 6.0);
  vec2 sh = (w - vec2(sx, uShadow.y + 9.0)) / vec2(12.0, 9.0);
  float m = max(1.0 - smoothstep(0.8, 1.0, length(hd)), 1.0 - smoothstep(0.8, 1.0, length(sh)));
  return m * smoothstep(0.0, 0.15, uShadow.z) * (1.0 - smoothstep(0.85, 1.0, uShadow.z));
}
vec3 gradeLit(vec3 c, vec2 w){            // w = world/art px, x right, y down
  vec3 L = texture2D(tLights, vec2(w.x / 1672.0, 1.0 - w.y / 941.0)).rgb;
  float gid = floor(L.b * 255.0 / 40.0 + 0.5);
  float on = gid < 0.5 ? 0.0 : gid < 1.5 ? uGroups.x : gid < 2.5 ? uGroups.y : gid < 3.5 ? uGroups.z : gid < 4.5 ? uGroups.w : uGroup5;
  on *= 0.94 + 0.06 * sin(uTime * 7.3 + gid * 2.1) * sin(uTime * 3.1 + gid * 1.3);
  vec3 g = gradeSimple(c);
  float ws = windowShadow(w);
  g += c * uLampColor * L.g * uPool * (1.0 - 0.85 * ws);   // warm light pooled around lamps (a passing figure blocks it too)
  if (uWalker.w > 0.0) { vec2 dw = (w - uWalker.xy) / vec2(uWalker.z, uWalker.z * 0.5); g += c * uLampColor * exp(-dot(dw, dw) * 2.0) * uWalker.w; }
  float e = L.r * on;
  e *= 1.0 - 0.85 * ws;
  gEmis = e;
  g = mix(g, c * uLampTint, e);                      // lit windows keep their painted glow
  g *= 1.0 - L.r * (1.0 - on) * mix(0.45, 0.55, uNight);   // unlit windows look unlit by day too, not painted gold
  g *= 1.0 - 0.6 * ws * L.r;                         // a figure at a window is a dark shape, not a grey one
  return g;
}
`;

export const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// kind: 0 still, 1 wind, 2 water, 3 sky
export const LAYER_FRAG = `
uniform sampler2D map; uniform sampler2D mask; uniform float hasMask; uniform sampler2D flowerMask; uniform float hasFlowerMask;
uniform sampler2D cleanMap; uniform float hasClean; uniform vec2 size; uniform vec2 origin; uniform float kind;
uniform float uGust; uniform sampler2D tSkyOpen; uniform float uStars; uniform float uSkyTop; uniform vec3 uSkyHz;
uniform vec4 uMeteor; uniform float uRefl; uniform vec3 uMoonPath; uniform vec3 uMoonCol; uniform vec4 uRipples[6];
uniform float uDepth; uniform vec3 uMoonPos; uniform vec3 uBoatLamp; uniform float uMilky; uniform vec2 uGustFront;
uniform vec4 uClip[5]; uniform float hasClip;      // hasClip: draw only inside these art-px rects (x, y, w, h), as a copy over the sprites
varying vec2 vUv;
${NOISE}
${GRADE}
float starField(vec2 w){
  float s = 0.0;
  vec2 cell = floor(w / 4.0); float h = hh(cell);
  if (h > 0.9935) {
    vec2 f = w - cell * 4.0; vec2 o = floor(vec2(hh(cell + 1.7), hh(cell + 4.3)) * 3.0);
    float dotm = step(o.x, f.x) * step(f.x, o.x + 1.99) * step(o.y, f.y) * step(f.y, o.y + 1.99);
    float tw = 0.55 + 0.45 * sin(uTime * (0.8 + 2.4 * hh(cell + 9.1)) + h * 60.0);
    s = dotm * tw * mix(0.45, 1.0, hh(cell + 2.9));
  }
  vec2 bc = floor(w / 16.0); float bh = hh(bc + 31.0);
  if (bh > 0.988) {
    vec2 a = abs(w - bc * 16.0 - 8.0);
    float plus = min(step(a.x, 1.0) * step(a.y, 3.0) + step(a.y, 1.0) * step(a.x, 3.0), 1.0);
    float core = step(a.x, 1.0) * step(a.y, 1.0);
    float tw = 0.6 + 0.4 * sin(uTime * (0.5 + hh(bc) * 1.5) + bh * 40.0);
    s = max(s, (plus * 0.55 + core * 0.45) * tw);
  }
  return s * uStars;
}
float meteor(vec2 w){                  // uMeteor = (x0, y0, age seconds, direction +-1); inactive outside age 0..1.1
  float age = uMeteor.z;
  if (age < 0.0 || age > 1.1) return 0.0;
  vec2 dir = normalize(vec2(-0.86 * uMeteor.w, 0.5));
  vec2 head = uMeteor.xy + dir * age * 420.0;
  vec2 q = floor(w / 2.0) * 2.0 + 1.0 - head;
  float along = dot(q, -dir), across = abs(dot(q, vec2(-dir.y, dir.x)));
  float m = step(0.0, along) * (1.0 - smoothstep(0.0, 90.0, along)) * (1.0 - smoothstep(0.8, 2.2, across));
  return m * (1.0 - smoothstep(0.75, 1.1, age)) * smoothstep(0.0, 0.08, age);
}
float moonPath(vec2 w, float dx){
  if (uMoonPath.z <= 0.0) return 0.0;
  float depth = w.y - 354.0;
  if (depth < 0.0) return 0.0;
  float row = floor(w.y / 3.0);
  float bend = sin(depth * 0.03 - uTime * 0.6) * 4.0 + sin(depth * 0.08 + uTime * 0.9) * 2.0 + dx * 0.4;
  float spread = 5.0 + depth * 0.085;
  float core = 1.0 - smoothstep(spread * 0.25, spread, abs(w.x - uMoonPath.x - bend));
  float dash = smoothstep(0.38, 0.78, vn(vec2(w.x * 0.07 + hh(vec2(row, 3.0)) * 17.0, row * 0.9 + uTime * 0.7)));
  return core * (0.25 + 0.75 * dash) * smoothstep(0.0, 24.0, depth) * uMoonPath.z;
}
float milkyWay(vec2 w){               // faint band of dust and tiny stars across the deep-night sky
  if (uMilky <= 0.0) return 0.0;
  vec2 a = vec2(240.0, -40.0), ab = normalize(vec2(1640.0, 330.0) - a), n = vec2(-ab.y, ab.x);
  vec2 p = floor(w / 2.0) * 2.0;
  float along = dot(p - a, ab);
  float across = dot(p - a, n) + (fbm(vec2(along * 0.003, 1.7)) - 0.5) * 120.0;
  float band = exp(-across * across / 9800.0);
  float cloud = smoothstep(0.22, 0.70, fbm(vec2(along * 0.011, across * 0.024) + 3.0));
  float lx = (across - 10.0 + (vn(vec2(along * 0.008, 9.0)) - 0.5) * 46.0) / 15.0;
  float lane = 1.0 - 0.8 * exp(-lx * lx);
  vec2 cell = floor(w / 3.0), f = w - cell * 3.0;
  vec2 o = floor(vec2(hh(cell + 1.3), hh(cell + 5.1)) * 3.0);
  float dotm = step(o.x, f.x) * step(f.x, o.x + 0.99) * step(o.y, f.y) * step(f.y, o.y + 0.99);
  float st = dotm * step(1.0 - 0.32 * band * (0.4 + 0.6 * cloud), hh(cell + 71.0)) * (0.35 + 0.65 * hh(cell + 13.0));
  vec2 md = (w - uMoonPos.xy) / 260.0;
  float moonWash = 1.0 - 0.45 * exp(-dot(md, md)) * uMoonPos.z;
  return (band * cloud * lane * 0.17 + st * band * lane * 0.55) * moonWash * uMilky;
}
float streak(vec2 w, float x0, float top, float len, float wid, float dx, float seed){   // a light broken into dashes on the swell
  float depth = w.y - top;
  if (depth < 0.0 || depth > len) return 0.0;
  float row = floor(w.y / 2.0);
  float jit = (vn(vec2(row * 0.7, uTime * 1.3 + seed)) - 0.5) * (3.0 + depth * 0.06) + dx * 0.5;   // each dash slides a little
  float hw = wid * (0.45 + 1.2 * vn(vec2(row * 1.3 + seed, uTime * 0.8))) * (1.0 + depth * 0.012);
  float core = 1.0 - smoothstep(hw * 0.55, hw, abs(w.x - x0 - jit));
  float gap = smoothstep(0.28, 0.55, vn(vec2(row * 0.9 + seed * 3.0, uTime * 1.6)));               // some rows go dark
  return core * gap * smoothstep(0.0, 4.0, depth) * (1.0 - smoothstep(len * 0.35, len, depth));
}
void main(){
  vec2 px = vUv * size;
  vec2 w = vec2(origin.x + px.x, origin.y + size.y - px.y);
  float wm = 1.0; if (hasMask > 0.5) wm = texture2D(mask, vUv).r;
  float flowers = 0.0; if (hasFlowerMask > 0.5) flowers = texture2D(flowerMask, vUv).r;
  float gq = (w.x - uGustFront.x) / 240.0;
  float front = uGustFront.y * exp(-gq * gq);                  // a gust front sweeping left to right
  vec2 d = vec2(0.0); float rippleLight = 0.0, rippleDark = 0.0;
  if (kind > 0.5 && kind < 1.5) {
    float a = (1.5 * uGust * wm + 3.1 * uGust * flowers) * (1.0 + 1.5 * front);
    float billow = sin(uTime * 0.85 + px.x * 0.011 + px.y * 0.016);
    float flutter = sin(uTime * 1.7 + px.x * 0.085 + px.y * 0.07) * 0.22;
    d.x = (billow + flutter) * a + 3.0 * front * wm;
    d.y = cos(uTime * 0.75 + px.x * 0.014 + px.y * 0.01) * a * 0.28 + sin(uTime * 0.82 + px.x * 0.014) * flowers * 1.1;
  } else if (kind > 1.5 && kind < 2.5) {
    float row = floor(px.y / 3.0);
    d.x = (sin(uTime * 1.2 + row * 0.9 + px.x * 0.01) * 1.9 + sin(uTime * 0.7 + row * 0.37 + px.x * 0.004) * 1.3) * wm;
    d.y = sin(uTime * 0.9 + px.x * 0.02 + row * 0.5) * 0.5 * wm;
    d.x += front * 1.4 * sin(uTime * 3.1 + px.y * 0.21) * wm;
    for (int i = 0; i < 6; i++) {
      vec4 r = uRipples[i];
      float age = uTime - r.z;
      if (r.w <= 0.0 || age < 0.0 || age > 4.5) continue;
      vec2 q = vec2(w.x - r.x, (w.y - r.y) * 3.2);
      float dist = length(q), front = age * 46.0;
      float rel = (dist - front) / 18.0;               // squared by hand: pow() of a negative base is undefined
      float env = exp(-rel * rel) * exp(-age * 0.85) * r.w;
      float wave = sin((dist - front) * 0.42) * env;
      vec2 dir = q / max(dist, 1.0);
      d += vec2(dir.x, dir.y / 3.2) * wave * 3.6 * wm;
      rippleLight += max(wave, 0.0) * 0.32 * wm;
      rippleDark += max(-wave, 0.0) * 0.16 * wm;
    }
  } else if (kind > 2.5) {
    d.x = (sin(uTime * 0.25 + px.x * 0.004 + px.y * 0.02) * 4.0 + sin(uTime * 0.11 + px.y * 0.01) * 2.0) * wm;
  }
  vec2 uv = vUv + vec2(d.x, -d.y) / size;
  vec4 c = texture2D(map, uv);
  vec3 light = vec3(0.0);
  if (kind > 1.5 && kind < 2.5) {
    if (hasClean > 0.5) {
      vec3 clean = texture2D(cleanMap, uv).rgb;
      vec3 refl = max(c.rgb - clean, 0.0);
      float shimmer = 0.70 + 0.60 * vn(vec2(w.x * 0.09, w.y * 0.34 - uTime * 1.3));
      float glint = smoothstep(0.05, 0.16, dot(refl, vec3(0.3333)));
      float spark = step(0.965, hh(floor(vec2(w.x / 4.0, w.y / 3.0)) + floor(uTime * 3.0))) * glint;
      c.rgb = clean + refl * uRefl * shimmer;
      light += vec3(1.0, 0.92, 0.75) * spark * uRefl * 0.35;
    }
    light += uMoonCol * moonPath(w, d.x) * wm;
    // the boat lantern and the castle windows lay broken warm columns on the water (kept off the rocks and pier by the wave mask)
    light += vec3(1.0, 0.70, 0.38) * streak(w, uBoatLamp.x, uBoatLamp.y + 32.0, 84.0, 3.5, d.x, 7.0) * uBoatLamp.z * wm;
    light += vec3(1.0, 0.74, 0.45) * streak(w, 1446.0, 468.0, 190.0, 13.0, d.x, 3.0) * uGroup5 * uNight * 0.5 * wm;
    light += vec3(1.0, 0.94, 0.84) * rippleLight * mix(1.0, 0.45, uNight);
  }
  vec3 g = gradeLit(c.rgb, w);
  float depth = uDepth;
  if (kind > 1.5 && kind < 2.5) depth *= 1.0 - 0.75 * smoothstep(360.0, 820.0, w.y);   // far sea hazes more than near sea
  g = mix(g, uHaze.rgb, uHaze.a * depth * (1.0 - gEmis));
  g *= 1.0 - rippleDark;
  if (kind > 1.5 && kind < 2.5) g *= 1.0 - 0.06 * front * wm;   // a darker cat's-paw band crosses the sea
  if (kind > 2.5) {
    float hz = smoothstep(120.0, 352.0, w.y);
    g *= mix(uSkyTop, 1.0, hz);
    // Below the horizon the sky plate only fills gaps between other plates (misty sea); keep it untinted there.
    g += uSkyHz * hz * (1.0 - smoothstep(344.0, 358.0, w.y));
    float open = texture2D(tSkyOpen, vec2(w.x / 1672.0, 1.0 - w.y / 941.0)).r;
    light += vec3(1.0, 0.96, 0.88) * (starField(w) + meteor(w)) * open;
    light += vec3(0.74, 0.80, 0.98) * milkyWay(w) * open;
    if (uMoonPos.z > 0.0) {                 // moonlight silvers the bright cloud edges near the moon
      vec2 md = (w - uMoonPos.xy) / vec2(240.0, 170.0);
      float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float silver = exp(-dot(md, md)) * (1.0 - open) * smoothstep(0.55, 0.92, lum) * (1.0 - smoothstep(318.0, 342.0, w.y));
      light += uMoonCol * silver * 0.55 * uMoonPos.z;
    }
  }
  float ca = c.a;
  if (hasClip > 0.5) {
    float inside = 0.0;
    for (int i = 0; i < 5; i++) { vec4 r = uClip[i]; if (w.x >= r.x && w.x < r.x + r.z && w.y >= r.y && w.y < r.y + r.w) inside = 1.0; }
    ca *= inside;
  }
  gl_FragColor = vec4(g + light * c.a, ca);
}
`;

export const SUN_FRAG = `
uniform vec3 uCore; uniform vec3 uRim; uniform float uVis; varying vec2 vUv;
void main(){
  vec2 cell = floor(vUv * 70.0);
  float r = length((cell + 0.5) / 70.0 - 0.5) * 140.0;
  if (r > 50.0) discard;
  float t = r / 50.0;
  float checker = mod(cell.x + cell.y, 2.0);
  float band = t > 0.92 ? 1.0 : (t > 0.83 ? checker : 0.0);
  gl_FragColor = vec4(mix(uCore, uRim, band * 0.85), uVis);
}
`;

export const MOON_FRAG = `
uniform float uVis; uniform vec2 uCenter; uniform sampler2D tSkyOpen; varying vec2 vUv;
${NOISE}
void main(){
  vec2 cell = floor(vUv * 48.0);
  vec2 p = (cell + 0.5) / 48.0 - 0.5;
  float r = length(p) * 96.0;
  if (r > 27.0) discard;
  float n = fbm(cell * 0.16 + 3.0);
  float crater = smoothstep(0.62, 0.70, vn(cell * 0.5 + 11.0));
  vec3 col = mix(vec3(0.96, 0.94, 0.87), vec3(0.80, 0.80, 0.77), smoothstep(0.50, 0.60, n) * 0.8);
  col = mix(col, vec3(0.74, 0.74, 0.72), crater * 0.55);
  col *= 1.0 - 0.16 * smoothstep(0.62, 1.0, r / 27.0);
  col = floor(col * 12.0 + 0.5) / 12.0;
  vec2 w = uCenter + vec2(p.x, -p.y) * 96.0;
  float open = texture2D(tSkyOpen, vec2(w.x / 1672.0, 1.0 - w.y / 941.0)).r;
  gl_FragColor = vec4(col, uVis * mix(0.18, 1.0, open));
}
`;

export const GLOW_FRAG = `
uniform vec3 color; uniform float intensity; varying vec2 vUv;
${NOISE}
void main(){
  float r = length(vUv - 0.5) * 2.0;
  float g = pow(max(1.0 - r, 0.0), 2.2);
  float dth = (hh(gl_FragCoord.xy) - 0.5) * 0.012 * step(0.0005, g);
  gl_FragColor = vec4(color, clamp(g * intensity + dth, 0.0, 1.0));
}
`;

export const BEAM_FRAG = `
uniform float intensity; uniform float uTime; varying vec2 vUv;
${NOISE}
void main(){
  float u = vUv.x; float v = (vUv.y - 0.5) * 2.0;
  float a = pow(max(1.0 - u, 0.0), 1.5) * (1.0 - smoothstep(0.0, 1.0, abs(v) / (0.06 + 0.9 * u)));
  float haze = 0.55 + 0.45 * fbm(vec2(u * 7.0 - uTime * 0.18, v * 1.7 + uTime * 0.05));
  gl_FragColor = vec4(1.0, 0.88, 0.62, a * haze * intensity);
}
`;

export const FOG_FRAG = `
uniform float uTime; uniform vec2 size; uniform float speed; uniform float density; uniform float seed;
uniform vec3 uFogTint; uniform float uFogA; uniform vec2 origin; varying vec2 vUv;
uniform sampler2D tLights; uniform float uPool; uniform vec3 uLampColor;
${NOISE}
void main(){
  vec2 q = (vUv - 0.5) * 2.0;
  float edge = 1.0 - smoothstep(0.0, 1.0, length(q * vec2(1.0, 1.5)));
  edge = edge * edge;
  vec2 px = floor(vUv * size / 5.0) * 5.0;
  float flow = px.x * 0.0042 - uTime * speed;
  float curl = fbm(vec2(px.x * 0.0024 + uTime * speed * 0.22, px.y * 0.009 - uTime * 0.012) + seed);
  float n = fbm(vec2(flow + (curl - 0.5) * 0.7, px.y * 0.012 - uTime * 0.004) + seed);
  float a = smoothstep(0.39, 0.84, n) * edge * density;
  a = floor(a * 5.0 + 0.5) / 5.0;
  vec2 w = origin + vec2(vUv.x, 1.0 - vUv.y) * size;     // fog near a lamp glows with its light
  float lit = clamp(texture2D(tLights, vec2(w.x / 1672.0, 1.0 - w.y / 941.0)).g * uPool * 1.8, 0.0, 1.0);
  gl_FragColor = vec4(mix(uFogTint, uLampColor * 0.95, lit * 0.8), a * 0.58 * uFogA * (1.0 + 0.6 * lit));
}
`;

export const SPRITE_FRAG = `
uniform sampler2D map; uniform float uAlpha; varying vec2 vUv;
${GRADE}
void main(){ vec4 c = texture2D(map, vUv); gl_FragColor = vec4(gradeSimple(c.rgb), c.a * uAlpha); }
`;

// The boat: eight 250x240 frames side by side (wake, refl, sail, furl, base, lamp, man, front), composited here so the sail can fold.
// uXf = (hull-centre art x, sprite-top art y, flip, 0): finds the water mask under each fragment so foam and reflection stay on the sea.
export const BOAT_FRAG = `
uniform sampler2D tBoat; uniform sampler2D tWater; uniform float uSail; uniform float uFurl; uniform float uMan; uniform float uWake;
uniform float uLayerOnly; uniform vec4 uXf; varying vec2 vUv;
${GRADE}
vec4 fr(float i, vec2 sp){               // sp = sprite px, y down; the clamp keeps linear filtering inside the frame
  return texture2D(tBoat, vec2((i * 250.0 + clamp(sp.x, 0.5, 249.5)) / 2000.0, 1.0 - sp.y / 240.0));
}
vec4 over(vec4 t, vec4 b){
  float a = t.a + b.a * (1.0 - t.a);
  return vec4(a > 0.0 ? (t.rgb * t.a + b.rgb * b.a * (1.0 - t.a)) / a : vec3(0.0), a);
}
void main(){
  vec2 sp = vec2(vUv.x * 250.0, (1.0 - vUv.y) * 240.0);
  vec4 c;
  if (uLayerOnly > 6.5) c = fr(7.0, sp);
  else {
    vec2 art = vec2(uXf.x + uXf.z * (sp.x - 112.0), uXf.y + sp.y);
    vec2 mu = vec2((art.x - 811.0) / 887.0, 1.0 - (art.y - 350.0) / 617.0);
    float wm = texture2D(tWater, mu).r * step(0.0, mu.x) * step(mu.x, 1.0) * step(0.0, mu.y) * step(mu.y, 1.0);
    vec4 wake = fr(0.0, sp); wake.a *= uWake * wm;
    vec4 refl = fr(1.0, sp); refl.a *= wm;
    vec4 sail = vec4(0.0);
    if (uSail >= 0.01) {                 // the sail folds down onto row 135
      float sy = sp.y >= 135.0 ? sp.y : 135.0 - (135.0 - sp.y) / max(uSail, 0.001);
      if (sy >= 0.0) sail = fr(2.0, vec2(sp.x, sy));
    }
    vec4 furl = fr(3.0, sp); furl.a *= uFurl;
    vec4 man = fr(6.0, sp); man.a *= uMan;
    c = over(man, over(fr(5.0, sp), over(fr(4.0, sp), over(furl, over(sail, over(refl, wake))))));
  }
  gl_FragColor = vec4(gradeSimple(c.rgb), c.a);
}
`;

export const FLAG_VERT = `
uniform float uTime; uniform float uFlagGust; varying vec2 vUv;
void main(){
  vUv = uv; vec3 p = position; float k = uv.x;
  p.y += (sin(uTime * 3.0 - k * 8.1) * 3.2 + sin(uTime * 1.7 - k * 4.0) * 1.2) * k * (1.0 + 1.2 * uFlagGust);
  p.x -= k * k * 1.6 * (0.5 + 0.5 * sin(uTime * 2.0));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

export const POINT_VERT = `
attribute float aSize; attribute float aAlpha; attribute float aPhase; attribute vec3 aColor;
uniform float uScale; varying float vAlpha; varying float vPhase; varying vec3 vColor;
void main(){
  vAlpha = aAlpha; vPhase = aPhase; vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = max(aSize * uScale, 1.0);
}
`;

export const FIREFLY_FRAG = `
uniform float uFlies; uniform float uTime; varying float vAlpha; varying float vPhase; varying vec3 vColor;
void main(){
  vec2 a = abs(floor(gl_PointCoord * 3.0) - 1.0);
  float shape = a.x + a.y < 0.5 ? 1.0 : (a.x + a.y < 1.5 ? 0.35 : 0.0);
  float f = 0.15 + 0.85 * pow(0.5 + 0.5 * sin(uTime * 1.6 + vPhase), 3.0);
  gl_FragColor = vec4(vColor, shape * f * vAlpha * uFlies);
}
`;

// The chimney smoke, lifted off the mountains plate (tools/build_mountain_layer.py) and drawn back over it.
// uBox = its art-px box (x, y, w, h). k runs from 0 at the chimney mouth (art y 292) up the column. Like the flag at its
// pole, the mouth stays put while waves climb the column and a gust leans it downwind; it also eases to still where
// the smoke meets the mountains plate's top edge (uMtn = the plate's box, tMtn its texture), so no seam opens there.
// Inside the column the paint drifts upward: the texture is nudged by noise that climbs with time.
export const SMOKE_FRAG = `
uniform sampler2D map; uniform sampler2D tMtn; uniform vec4 uBox; uniform vec4 uMtn; uniform float uSmokeGust;
varying vec2 vUv;
${NOISE}
${GRADE}
float mtnA(vec2 w){ return texture2D(tMtn, vec2((w.x - uMtn.x) / uMtn.z, 1.0 - (w.y - uMtn.y) / uMtn.w)).a; }
void main(){
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uBox.zw;            // sprite px, y down
  vec2 w = uBox.xy + px;
  float k = max(292.0 - w.y, 0.0) / 100.0;
  float pin = mtnA(w - vec2(0.0, 5.0)) * mtnA(w - vec2(0.0, 11.0)) * mtnA(w - vec2(-4.0, 17.0));
  float amp = k * k * smoothstep(0.0, 1.0, pin);
  float sway = sin(uTime * 0.8 - k * 4.2) * 6.5 + sin(uTime * 0.47 - k * 2.3 + 1.3) * 4.5 + uSmokeGust * 18.0 * k;
  vec2 q = vec2(px.x * 0.07, px.y * 0.055 + uTime * 0.32);
  vec2 flow = (vec2(fbm(q), fbm(q + vec2(5.2, 1.3))) - 0.5) * vec2(9.0, 7.0) * smoothstep(0.0, 0.3, k) * smoothstep(0.0, 1.0, pin);
  vec2 d = vec2(sway, sin(uTime * 0.55 - k * 3.0) * 1.4) * amp + flow;
  vec4 c = texture2D(map, vUv - vec2(d.x, -d.y) / uBox.zw);
  vec3 g = mix(gradeSimple(c.rgb), uHaze.rgb, uHaze.a);   // hazed like the mountains it was painted on
  gl_FragColor = vec4(g, c.a);
}
`;

export const LEAF_FRAG = `
varying float vAlpha; varying float vPhase; varying vec3 vColor;
${GRADE}
void main(){
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  float angle = sin(uTime * 2.4 + vPhase) * 0.72 + sin(uTime * 1.1 + vPhase) * 0.22;
  p = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * p;
  float x = p.x, y = p.y;
  float halfWidth = 0.34 * pow(max(1.0 - abs(x), 0.0), 0.72);
  float shape = (1.0 - smoothstep(halfWidth - 0.035, halfWidth + 0.035, abs(y))) * (1.0 - smoothstep(0.94, 1.0, abs(x)));
  float vein = 1.0 - smoothstep(0.012, 0.055, abs(y));
  vec3 leaf = mix(vColor, min(vColor * 1.22 + vec3(0.04, 0.025, 0.0), vec3(1.0)), vein * shape * 0.32);
  gl_FragColor = vec4(gradeSimple(leaf), shape * vAlpha);
}
`;

// ---- post ----
export const POST_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const BRIGHT_FRAG = `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThreshold; uniform float uKnee; varying vec2 vUv;
void main(){
  vec3 c = 0.25 * (texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
                 + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb);
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-4);
  gl_FragColor = vec4(c * (max(soft, br - uThreshold) / max(br, 1e-4)), 1.0);
}
`;

export const BLUR_FRAG = `
uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv).rgb * 0.2270270270;
  c += (texture2D(tSrc, vUv + uDir * 1.3846153846).rgb + texture2D(tSrc, vUv - uDir * 1.3846153846).rgb) * 0.3162162162;
  c += (texture2D(tSrc, vUv + uDir * 3.2307692308).rgb + texture2D(tSrc, vUv - uDir * 3.2307692308).rgb) * 0.0702702703;
  gl_FragColor = vec4(c, 1.0);
}
`;

// Crepuscular rays: march from each pixel toward the light, gathering the bright sky around it.
// Dark silhouettes (mountains, lighthouse, castle) interrupt the gathered light and leave shadow shafts.
export const RAYS_FRAG = `
uniform sampler2D tSrc; uniform vec2 uLight; uniform float uThr; uniform float uRadius; uniform float uAspect; varying vec2 vUv;
${NOISE}
void main(){
  const int N = 40;
  vec2 delta = (vUv - uLight) * (0.94 / float(N));
  vec2 p = vUv - delta * hh(gl_FragCoord.xy);
  float acc = 0.0, decay = 1.0;
  for (int i = 0; i < N; i++) {
    p -= delta;
    float l = dot(texture2D(tSrc, p).rgb, vec3(0.299, 0.587, 0.114));
    vec2 dd = (p - uLight) * vec2(uAspect, 1.0);
    acc += max(l - uThr, 0.0) * exp(-dot(dd, dd) / (uRadius * uRadius)) * decay;
    decay *= 0.962;
  }
  gl_FragColor = vec4(vec3(acc / float(N)), 1.0);
}
`;

export const COMPOSITE_FRAG = `
uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tRays; uniform vec4 uRays; uniform vec2 uRaysAt;
uniform vec2 uStage;      // drawing-buffer px
uniform vec3 uView;       // cx, cy (art px), s (drawing-buffer px per art px)
uniform vec2 uRt;         // scene target size px
uniform float uRtScale;   // target px per art px (1.0)
uniform float uBloom; uniform float uVignette; uniform float uTime; uniform vec4 uSpot; uniform float uFade;
varying vec2 vUv;
${NOISE}
void main(){
  vec2 sp = vec2(gl_FragCoord.x, uStage.y - gl_FragCoord.y);
  vec2 art = uView.xy + (sp - uStage * 0.5) / uView.z;
  vec2 tex = art * uRtScale;
  float m = max(uView.z / uRtScale, 1.0);                 // sharp-bilinear: crisp texel edges when magnified
  vec2 t = tex - 0.5; vec2 i = floor(t); vec2 f = clamp((t - i - 0.5) * m + 0.5, 0.0, 1.0);
  vec2 uv = (i + f + 0.5) / uRt; uv.y = 1.0 - uv.y;
  vec3 c = texture2D(tScene, uv).rgb + texture2D(tBloom, uv).rgb * uBloom;
  if (uRays.a > 0.0) {
    // a slow fan of beams breaks the gathered glow into shafts, like light through haze
    vec2 rd = art - uRaysAt;
    float ang = atan(rd.y, rd.x);
    float fan = smoothstep(0.25, 0.85, vn(vec2(ang * 6.5 + 31.0, uTime * 0.035))) * 0.75
              + smoothstep(0.35, 0.9, vn(vec2(ang * 15.0 + 7.0, uTime * 0.05 + 4.0))) * 0.45;
    float near = exp(-length(rd) / 520.0);
    c += texture2D(tRays, uv).r * uRays.rgb * uRays.a * mix(0.55, 1.35, fan) * (0.65 + 0.35 * near);
  }
  vec2 q = sp / uStage - 0.5; q.x *= uStage.x / uStage.y;
  c *= mix(1.0, 1.0 - smoothstep(0.25, 1.05, length(q * vec2(0.82, 1.0))), uVignette);
  c *= 1.0 - uSpot.w * 0.45 * smoothstep(0.6, 1.6, length(art - uSpot.xy) / max(uSpot.z, 1.0));
  c += (hh(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * (1.5 / 255.0);
  gl_FragColor = vec4(c * uFade, 1.0);
}
`;
