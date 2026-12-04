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
vec3 gradeSimple(vec3 c){ float l = dot(c, vec3(0.299, 0.587, 0.114)); return mix(vec3(l), c, uSat) * uMul + uAdd; }
vec3 gradeLit(vec3 c, vec2 w){            // w = world/art px, x right, y down
  vec3 L = texture2D(tLights, vec2(w.x / 1672.0, 1.0 - w.y / 941.0)).rgb;
  float gid = floor(L.b * 255.0 / 40.0 + 0.5);
  float on = gid < 0.5 ? 0.0 : gid < 1.5 ? uGroups.x : gid < 2.5 ? uGroups.y : gid < 3.5 ? uGroups.z : gid < 4.5 ? uGroups.w : uGroup5;
  on *= 0.94 + 0.06 * sin(uTime * 7.3 + gid * 2.1) * sin(uTime * 3.1 + gid * 1.3);
  vec3 g = gradeSimple(c);
  g += c * uLampColor * L.g * uPool;               // warm light pooled around lamps
  float e = L.r * on;
  g = mix(g, c * uLampTint, e);                      // lit windows keep their painted glow
  g *= 1.0 - L.r * (1.0 - on) * 0.55 * uNight;       // unlit windows go dark at night
  return g;
}
`;

export const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// kind: 0 still, 1 wind, 2 water, 3 sky
export const LAYER_FRAG = `
uniform sampler2D map; uniform sampler2D mask; uniform float hasMask; uniform sampler2D flowerMask; uniform float hasFlowerMask;
uniform sampler2D cleanMap; uniform float hasClean; uniform vec2 size; uniform vec2 origin; uniform float kind;
uniform float uGust; uniform sampler2D tSkyOpen; uniform float uStars; uniform float uSkyTop; uniform vec3 uSkyHz;
uniform vec4 uMeteor; uniform float uRefl; uniform vec3 uMoonPath; uniform vec3 uMoonCol; uniform vec4 uRipples[6]; uniform float uSmoke;
varying vec2 vUv;
${NOISE}
${GRADE}
float plumeMask(vec2 w){               // painted chimney smoke: mouth (305,292) drifting up-left to (255,130)
  float t = clamp((292.0 - w.y) / 162.0, 0.0, 1.0);
  float cx = mix(305.0, 255.0, t), r = mix(10.0, 52.0, t);
  float across = 1.0 - smoothstep(r * 0.55, r, abs(w.x - cx));
  float vert = (1.0 - smoothstep(284.0, 296.0, w.y)) * smoothstep(128.0, 150.0, w.y);
  return across * vert;
}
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
void main(){
  vec2 px = vUv * size;
  vec2 w = vec2(origin.x + px.x, origin.y + size.y - px.y);
  float wm = 1.0; if (hasMask > 0.5) wm = texture2D(mask, vUv).r;
  float flowers = 0.0; if (hasFlowerMask > 0.5) flowers = texture2D(flowerMask, vUv).r;
  vec2 d = vec2(0.0); float rippleLight = 0.0;
  if (kind > 0.5 && kind < 1.5) {
    float a = 1.5 * uGust * wm + 3.1 * uGust * flowers;
    float billow = sin(uTime * 0.85 + px.x * 0.011 + px.y * 0.016);
    float flutter = sin(uTime * 1.7 + px.x * 0.085 + px.y * 0.07) * 0.22;
    d.x = (billow + flutter) * a;
    d.y = cos(uTime * 0.75 + px.x * 0.014 + px.y * 0.01) * a * 0.28 + sin(uTime * 0.82 + px.x * 0.014) * flowers * 1.1;
  } else if (kind > 1.5 && kind < 2.5) {
    float row = floor(px.y / 3.0);
    d.x = (sin(uTime * 1.2 + row * 0.9 + px.x * 0.01) * 1.9 + sin(uTime * 0.7 + row * 0.37 + px.x * 0.004) * 1.3) * wm;
    d.y = sin(uTime * 0.9 + px.x * 0.02 + row * 0.5) * 0.5 * wm;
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
      d += vec2(dir.x, dir.y / 3.2) * wave * 2.8 * wm;
      rippleLight += max(wave, 0.0) * 0.20 * wm;
    }
  } else if (kind > 2.5) {
    d.x = (sin(uTime * 0.25 + px.x * 0.004 + px.y * 0.02) * 4.0 + sin(uTime * 0.11 + px.y * 0.01) * 2.0) * wm;
  }
  if (kind < 1.5 || kind > 2.5) {
    float pm = uSmoke * plumeMask(w);
    if (pm > 0.001) {
      pm *= smoothstep(0.50, 0.68, dot(texture2D(map, vUv).rgb, vec3(0.299, 0.587, 0.114)));
      vec2 q = vec2(w.x * 0.045, w.y * 0.045 + uTime * 0.55);
      d += (vec2(fbm(q), fbm(q + vec2(5.2, 1.3))) - 0.5) * 9.0 * pm;
    }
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
    light += vec3(1.0, 0.94, 0.84) * rippleLight * mix(1.0, 0.45, uNight);
  }
  vec3 g = gradeLit(c.rgb, w);
  if (kind > 2.5) {
    float hz = smoothstep(120.0, 352.0, w.y);
    g *= mix(uSkyTop, 1.0, hz);
    // Below the horizon the sky plate only fills gaps between other plates (misty sea); keep it untinted there.
    g += uSkyHz * hz * (1.0 - smoothstep(344.0, 358.0, w.y));
    float open = texture2D(tSkyOpen, vec2(w.x / 1672.0, 1.0 - w.y / 941.0)).r;
    light += vec3(1.0, 0.96, 0.88) * (starField(w) + meteor(w)) * open;
  }
  gl_FragColor = vec4(g + light * c.a, c.a);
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
uniform vec3 uFogTint; uniform float uFogA; varying vec2 vUv;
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
  gl_FragColor = vec4(uFogTint, a * 0.58 * uFogA);
}
`;

export const SPRITE_FRAG = `
uniform sampler2D map; uniform float uAlpha; varying vec2 vUv;
${GRADE}
void main(){ vec4 c = texture2D(map, vUv); gl_FragColor = vec4(gradeSimple(c.rgb), c.a * uAlpha); }
`;

export const FLAG_VERT = `
uniform float uTime; varying vec2 vUv;
void main(){
  vUv = uv; vec3 p = position; float k = uv.x;
  p.y += (sin(uTime * 3.0 - k * 8.1) * 3.2 + sin(uTime * 1.7 - k * 4.0) * 1.2) * k;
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

export const SMOKE_FRAG = `
varying float vAlpha; varying vec3 vColor;
${GRADE}
void main(){
  vec2 g = (floor(gl_PointCoord * 6.0) + 0.5) / 6.0;
  float a = 1.0 - smoothstep(0.35, 1.0, length(g - 0.5) * 2.0);
  a = floor(a * 3.0 + 0.5) / 3.0;
  gl_FragColor = vec4(gradeSimple(vColor), a * vAlpha);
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

export const COMPOSITE_FRAG = `
uniform sampler2D tScene; uniform sampler2D tBloom;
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
  vec2 q = sp / uStage - 0.5; q.x *= uStage.x / uStage.y;
  c *= mix(1.0, 1.0 - smoothstep(0.25, 1.05, length(q * vec2(0.82, 1.0))), uVignette);
  c *= 1.0 - uSpot.w * 0.45 * smoothstep(0.6, 1.6, length(art - uSpot.xy) / max(uSpot.z, 1.0));
  c += (hh(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * (1.5 / 255.0);
  gl_FragColor = vec4(c * uFade, 1.0);
}
`;
