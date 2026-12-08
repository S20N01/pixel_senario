// Pure view maths shared by the renderer and the UI.
export const ART_W = 1672, ART_H = 941;
export const EDGE = 12;                                   // art px kept hidden at each edge

// CSS px per art px at zoom 1: the art minus its hidden edges covers the window.
export function coverScale(w, h) { return Math.max(w / (ART_W - 2 * EDGE), h / (ART_H - 2 * EDGE)); }

export function clampView(v, w, h) {                       // v = {cx, cy, zoom}; returns a new clamped object
  const s = coverScale(w, h) * v.zoom, hw = w / (2 * s), hh = h / (2 * s);
  const cx = hw * 2 >= ART_W - 2 * EDGE ? ART_W / 2 : Math.min(ART_W - EDGE - hw, Math.max(EDGE + hw, v.cx));
  const cy = hh * 2 >= ART_H - 2 * EDGE ? ART_H / 2 : Math.min(ART_H - EDGE - hh, Math.max(EDGE + hh, v.cy));
  return { cx, cy, zoom: v.zoom };
}

export function screenToArt(v, w, h, sx, sy) { const s = coverScale(w, h) * v.zoom; return { x: v.cx + (sx - w / 2) / s, y: v.cy + (sy - h / 2) / s }; }
export function artToScreen(v, w, h, x, y) { const s = coverScale(w, h) * v.zoom; return { x: (x - v.cx) * s + w / 2, y: (y - v.cy) * s + h / 2 }; }
