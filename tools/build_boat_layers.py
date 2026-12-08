"""Let the boat sail: repaint the sea under its mooring, cut the painted boat into moving parts, and open the water mask.

The painted boat is part of the sea plate. This script makes it a separate object the scene can move:

1. Repaints the sea under the mooring in art/masters/layer3.png. The light level comes from the water left and
   right of the hole; the wave texture is quilted from 10 px blocks of nearby open water (min-error seams).
   The source is art/source/layer3-painted.png, the plate as exported with the boat, so the script can be rerun.
2. Cuts art/source/boat.png into eight 250 x 240 layers and writes them side by side to art/masters/boat-layers.png,
   in this order: wake, reflection, sail, furled sail, hull, lantern, man, front.
   'front' is the near side of the hull alone, drawn over anyone standing in the boat.
   The hull layer has the planking painted in where the man sat and the lantern stood.
3. Fills the boat's hole in art/masters/mask3.png, so waves move where the boat used to be.
4. Rebuilds art/masters/layer3-clean.png from the new plate (build_sunset_layers.clean_sea_path).

Requires numpy, scipy and pillow.
"""
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from numpy.lib.stride_tricks import sliding_window_view as swv

from paths import ART_MASTERS, ART_SOURCE

X0, Y0 = 811, 350          # sea plate origin in art space
BX, BY = 1225, 465         # boat sprite origin in art space
LAYERS = ['wake', 'refl', 'sail', 'furl', 'base', 'lamp', 'man', 'front']

# ---------------------------------------------------------------- 1. the sea under the mooring

def hole_mask(h, w):
    patch = np.asarray(Image.open(str(ART_SOURCE / 'boatpatch.png')).convert('RGBA'))[..., 3].astype(np.float32) / 255
    T = np.zeros((h, w), np.float32)
    T[BY - Y0:BY - Y0 + 240, BX - X0:BX - X0 + 250] = patch
    hb = ndi.binary_dilation(T > 0.01, iterations=6)
    soft = np.clip(ndi.gaussian_filter(ndi.binary_dilation(hb, iterations=3).astype(np.float32), 2.2) * 1.3, 0, 1)
    soft[hb] = 1.0
    return soft, ndi.binary_dilation(hb, iterations=2)

def nblur(img, m, sy, sx):
    num = ndi.gaussian_filter(img * m[..., None], (sy, sx, 0)); den = ndi.gaussian_filter(m.astype(np.float32), (sy, sx))
    return num / np.maximum(den, 1e-3)[..., None], den

def quilt(ratio, srcok, hole, B=8, O=3, DY=4, xr=(1000 - X0, 1545 - X0), seed=3):
    """Fill ratio[hole] with texture: blocks from rows within DY whose B x B window is all srcok."""
    rng = np.random.default_rng(seed)
    h, w, _ = ratio.shape
    out = ratio.copy(); known = ~hole
    okblk = ndi.binary_erosion(srcok, np.ones((B, B), bool), border_value=0)
    # top-left positions whose block is fully valid: shift erosion centre to top-left
    tl = np.zeros_like(okblk); c = B // 2
    tl[:h - B + 1, :w - B + 1] = okblk[c:h - B + 1 + c, c:w - B + 1 + c]
    tl[:, :xr[0]] = False; tl[:, xr[1]:] = False
    win = swv(ratio, (B, B), axis=(0, 1))          # (h-B+1, w-B+1, 3, B, B)
    ys, xs = np.where(hole)
    step = B - O
    used = []                                         # source positions already taken (penalised to avoid repeats)
    for by in range(ys.min() - O, ys.max() + 1, step):
        for bx in range(xs.min() - O, xs.max() + 1, step):
            if by < 0 or bx < 0 or by + B > h or bx + B > w: continue
            hm = hole[by:by + B, bx:bx + B]
            if not hm.any(): continue
            tgt = out[by:by + B, bx:bx + B]; km = known[by:by + B, bx:bx + B]
            rows = range(max(0, by - DY), min(h - B + 1, by + DY + 1))
            best = []
            for sy in rows:
                cand = np.where(tl[sy])[0]
                if not len(cand): continue
                P = win[sy, cand].transpose(0, 2, 3, 1)       # (n, B, B, 3)
                d = ((P - tgt[None]) ** 2).sum(-1)              # (n, B, B)
                cost = (d * km[None]).sum((1, 2)) / max(1, km.sum())
                if used:
                    U_ = np.array(used[-400:])
                    near = (np.abs(U_[:, 0][None, :] - sy) < 14) & (np.abs(U_[:, 1][None, :] - cand[:, None]) < 24)
                    cost = cost + 0.0006 * near.sum(1)
                for ci, cv in zip(cand, cost): best.append((cv, sy, ci))
            if not best: continue
            best.sort(key=lambda t: t[0])
            lim = best[0][0] * 1.15 + 1e-4
            pool = [b for b in best[:60] if b[0] <= lim]
            _, sy, sx = pool[rng.integers(len(pool))]
            used.append((sy, sx))
            P = ratio[sy:sy + B, sx:sx + B]
            # minimum-error boundary cut over the known part of the block
            err = ((P - tgt) ** 2).sum(-1); err[~km] = 0
            take = np.ones((B, B), bool)
            if km[:, :O].any():                              # vertical seam on the left overlap
                E = err[:, :O].copy(); C = E.copy()
                for i in range(1, B):
                    for j in range(O):
                        C[i, j] += min(C[i - 1, max(0, j - 1):min(O, j + 2)])
                j = int(np.argmin(C[-1]))
                for i in range(B - 1, -1, -1):
                    take[i, :j] = False
                    if i: j = max(0, j - 1) + int(np.argmin(C[i - 1, max(0, j - 1):min(O, j + 2)]))
            if km[:O, :].any():                              # horizontal seam on the top overlap
                E = err[:O, :].T.copy(); C = E.copy()
                for i in range(1, B):
                    for j in range(O):
                        C[i, j] += min(C[i - 1, max(0, j - 1):min(O, j + 2)])
                j = int(np.argmin(C[-1]))
                for i in range(B - 1, -1, -1):
                    take[:j, i] = False
                    if i: j = max(0, j - 1) + int(np.argmin(C[i - 1, max(0, j - 1):min(O, j + 2)]))
            take |= ~km                                      # unknown pixels always take the new block
            take &= hm                                       # never overwrite pixels outside the hole
            out[by:by + B, bx:bx + B][take] = P[take]
            known[by:by + B, bx:bx + B] |= hm
    return out

def row_low(blur, valid, hole, n=10):
    """Light level inside the hole: per row, interpolate between the water just left and right of each gap."""
    out = blur.copy(); h, w = hole.shape
    for y in range(h):
        xs = np.where(hole[y])[0]
        if not len(xs): continue
        runs = np.split(xs, np.where(np.diff(xs) > 1)[0] + 1)
        for r in runs:
            a, b = r[0], r[-1]
            L = [x for x in range(a - 1, max(-1, a - 40), -1) if valid[y, x]][:n]
            Rr = [x for x in range(b + 1, min(w, b + 40)) if valid[y, x]][:n]
            if not L and not Rr: continue
            lv = np.median(blur[y, L], 0) if L else np.median(blur[y, Rr], 0)
            rv = np.median(blur[y, Rr], 0) if Rr else lv
            t = ((r - a) / max(1, b - a))[:, None]
            out[y, r] = lv * (1 - t) + rv * t
    sm = ndi.gaussian_filter(out, (2.0, 1.0, 0))
    out[hole] = sm[hole]
    return out

def repaint(layer3):
    P = layer3.astype(np.float32)
    h, w = P.shape[:2]
    soft, hole = hole_mask(h, w)
    lum = P[..., :3].mean(-1)
    rowmed = np.array([np.median(lum[y][P[y, :, 3] > 250]) if (P[y, :, 3] > 250).sum() > 20 else 0 for y in range(h)])
    water = (P[..., 3] > 250) & (lum > rowmed[:, None] * 0.6)      # opaque and not a dark rock
    known = water & ~hole
    blur, den = nblur(P[..., :3], known, 2.0, 7)
    low = row_low(blur, known & (den > 0.6), hole)
    lum_P = P[..., :3] @ np.array([0.299, 0.587, 0.114], np.float32)
    lum_B = blur @ np.array([0.299, 0.587, 0.114], np.float32)
    lum_r = lum_P / np.maximum(lum_B, 1)
    ratio = np.repeat(lum_r[..., None], 3, -1)                      # brightness texture only: hue comes from the light around it
    yy, xx = np.mgrid[0:h, 0:w]
    srcok = known & ~ndi.binary_dilation(hole, iterations=4) & ~((xx + X0 > 1530) & (yy + Y0 > 540))
    srcok &= ~ndi.binary_dilation(lum_r > 1.22, iterations=2)        # no sun glitter dashes
    srcok &= ~ndi.binary_dilation(lum_r < 0.72, iterations=9)        # no little rocks, nor the foam rings round them
    q = quilt(np.where(hole[..., None], 1.0, ratio).astype(np.float32), srcok, hole, B=10, O=5, DY=10, xr=(960 - X0, 1560 - X0))
    # match the stroke contrast of the water on the same rows outside the hole
    dev = q - 1.0
    for y in np.where(hole.any(1))[0]:
        xs = np.where(hole[y])[0]
        out = [x for x in list(range(xs[0] - 60, xs[0] - 4)) + list(range(xs[-1] + 5, xs[-1] + 60)) if 0 <= x < w and srcok[max(0, y - 3):y + 4, x].all()]
        if len(out) < 20: continue
        ys = slice(max(0, y - 6), y + 7)
        tgt = ratio[ys, out].std(); cur = (q[ys][hole[ys]]).std()
        g = np.clip(tgt / max(cur, 1e-3), 1.0, 1.6)
        q[y, xs] = 1.0 + dev[y, xs] * g
    new = low * q
    k = soft[..., None]
    rgb = P[..., :3] * (1 - k) + new * k
    return np.concatenate([np.clip(rgb, 0, 255), P[..., 3:4]], -1).astype(np.uint8), hole, soft


# ---------------------------------------------------------------- 2. the boat in layers

BW, BH = 250, 240

def poly(points, w=BW, h=BH):
    im = Image.new('L', (w, h), 0); ImageDraw.Draw(im).polygon(points, fill=255)
    return np.asarray(im) > 0

def curve(pts, xs):
    p = np.array(pts, float); return np.interp(xs, p[:, 0], p[:, 1])

XS = np.arange(BW)
Y_FAR = curve([(46, 126), (55, 131), (70, 133), (90, 134.5), (110, 136), (130, 136.5), (150, 136.5), (165, 135.5), (172, 133), (180, 128)], XS)
Y_NEAR = curve([(46, 126), (54, 133), (70, 138), (95, 146), (115, 147), (140, 147), (160, 143), (166, 140), (172, 137), (180, 131)], XS)
WATERLINE = curve([(44, 126), (50, 141), (56, 157), (67, 160.5), (80, 162), (100, 164), (130, 166), (155, 165), (160, 163), (168, 157), (172, 148), (176, 140), (181, 130)], XS)
SAIL_FOOT = 135.0                       # the sail drops onto the far gunwale

def build():
    B = np.asarray(Image.open(str(ART_SOURCE / 'boat.png')).convert('RGBA')).astype(np.float32)
    rgb, a = B[..., :3], B[..., 3]
    lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    yy, xx = np.mgrid[0:BH, 0:BW]
    hullx = (xx >= 43) & (xx <= 182)
    # ---- regions ----
    hull = hullx & (yy >= Y_FAR[xx] - 1) & (yy <= WATERLINE[xx] + 0.5)
    hull |= poly([(43, 121), (53, 121), (53, 132), (43, 132)]) & (lum < 150)          # bow post (wood only, not the water behind)
    hull |= poly([(169, 125), (183, 125), (183, 138), (169, 138)]) & (lum < 150)      # stern post
    mast = (xx >= 103) & (xx <= 109) & (yy >= 12) & (yy < Y_FAR[xx])
    # forestay: masthead to bow, dark pixels on the line
    # (the triangle between the forestay and the mast is painted sea seen through the rigging, not a sail)
    p0, p1 = np.array([105.0, 44.0]), np.array([63.0, 130.0]); dvec = p1 - p0; L = np.linalg.norm(dvec)
    tt = ((xx - p0[0]) * dvec[0] + (yy - p0[1]) * dvec[1]) / L ** 2
    dist = np.abs((xx - p0[0]) * dvec[1] - (yy - p0[1]) * dvec[0]) / L
    near_line = (tt > -0.02) & (tt < 1.02) & (dist < 1.7)
    ring = (tt > -0.02) & (tt < 1.02) & (dist > 2.5) & (dist < 5.0)
    loc = ndi.uniform_filter(np.where(ring, lum, 0), 7) / np.maximum(ndi.uniform_filter(ring.astype(np.float32), 7), 1e-3)
    stay = near_line & (lum < loc - 14)
    stick = poly([(94, 124), (116, 124), (116, 130), (94, 130)]) & (lum < 150)
    man = poly([(121, 103), (132, 103), (133, 107), (137, 108), (137, 112), (134, 113), (135, 119), (140, 122), (144, 125), (142, 129), (141, 136),
                (141, 150), (111, 150), (111, 136), (113, 124), (117, 119), (117, 113), (115, 112), (115, 108), (120, 107)])
    man &= (yy < Y_NEAR[xx] - 0.5)
    man_dark = man & ((yy >= Y_FAR[xx]) | (lum < 150))                   # above the gunwale only his dark pixels; the cream behind is sail
    lamp = (poly([(74, 118), (83, 118), (83, 123), (74, 123)]) & (lum < 150)) | (poly([(70, 123), (89, 123), (89, 145), (70, 145)]) & (yy < Y_NEAR[xx] - 0.5))
    main = poly([(107, 13), (113, 19), (132, 48), (147, 71), (160, 99), (170, 116), (175, 130), (175, 137), (107, 137)])
    sail = main & ~hull & ~mast & ~stay & ~stick & ~man_dark & ~lamp & (yy < Y_FAR[xx] + 1)
    base = (hull | mast | stay | stick) & ~man_dark & ~lamp
    layers = {}
    def keep(mask, fill=None):
        out = np.zeros((BH, BW, 4), np.float32); out[..., :3] = rgb; out[..., 3] = a * mask
        return out
    layers['sail'] = keep(sail)
    layers['man'] = keep(man_dark)
    layers['lamp'] = keep(lamp)
    base_l = keep(base)
    # ---- the inside of the hull where the man and the lantern sat ----
    rng = np.random.default_rng(11)
    def interp_interior(x0, x1, lsrc, rsrc):
        """Fill [x0, x1) between the gunwales by blending the planking just left and right of the gap, row by row at the same depth."""
        clean = base & ~stay & ~mast & ~stick & (a > 0)
        def sample(cols, t):
            px = []
            for sx in cols:
                y = int(round(Y_FAR[sx] + t * (Y_NEAR[sx] - Y_FAR[sx])))
                if clean[y, sx]: px.append(rgb[y, sx])
            return np.median(px, 0) if px else None
        for x in range(x0, x1):
            yf, yn = Y_FAR[x], Y_NEAR[x]
            f = (x - x0 + 0.5) / (x1 - x0)
            for y in range(int(np.floor(yf)), int(np.ceil(yn)) + 1):
                if not (yf - 0.5 <= y <= yn - 0.5): continue
                t = (y - yf) / max(1e-3, yn - yf)
                L, Rr = sample(lsrc, t), sample(rsrc, t)
                if L is None and Rr is None: continue
                L = Rr if L is None else L; Rr = L if Rr is None else Rr
                c = L * (1 - f) + Rr * f + rng.normal(0, 3, 3)
                base_l[y, x, :3] = c; base_l[y, x, 3] = 255
    interp_interior(110, 143, range(96, 103), range(143, 151))
    interp_interior(69, 91, range(60, 68), range(91, 99))
    layers['base'] = base_l
    front = base_l.copy(); front[..., 3] *= (hullx & (yy >= Y_NEAR[xx] - 0.5))
    layers['front'] = front
    # ---- furled sail: a cream roll lying on the far gunwale, with ties ----
    furl = np.zeros((BH, BW, 4), np.float32)
    cream = np.array([226, 214, 196]); shade = np.array([186, 170, 150]); edge = np.array([92, 76, 64]); tie = np.array([70, 56, 46])
    for x in range(106, 171):
        yb = Y_FAR[x] - 0.5                                   # bottom of the roll sits on the gunwale
        thick = 5 if 112 <= x <= 162 else (4 if 108 <= x <= 166 else 3)
        top = int(round(yb - thick))
        for y in range(top, int(round(yb)) + 1):
            k = (y - top) / max(1, thick)
            c = edge if y == top or y == int(round(yb)) else (cream if k < 0.55 else shade)
            if (x - 108) % 9 == 0 and y not in (top,): c = tie
            furl[y, x, :3] = c; furl[y, x, 3] = 255
    layers['furl'] = furl
    return layers, (rgb, a, lum), dict(hull=hull, sail=sail, man=man_dark, lamp=lamp, base=base)

def water_layers(layer3_rgba):
    """Wake (light) and reflection (dark) as their own see-through layers, measured against plain water."""
    scene = np.asarray(Image.open(str(ART_SOURCE / 'scene.png')).convert('RGB')).astype(np.float32)[BY:BY + BH, BX:BX + BW]
    bg = layer3_rgba[BY - Y0:BY - Y0 + BH, BX - X0:BX - X0 + BW, :3].astype(np.float32)
    w = np.array([0.299, 0.587, 0.114], np.float32)
    Lp, Lb = scene @ w, bg @ w
    yy, xx = np.mgrid[0:BH, 0:BW]
    below = yy > WATERLINE[xx] + 0.5
    # reflection: directly beneath the hull, fading with depth
    span = (xx >= 44) & (xx <= 182)
    depth = yy - WATERLINE[xx]
    rz = below & span & (depth < 75)
    D = np.array([46, 38, 34], np.float32)
    ar = np.clip((Lb - Lp) / np.maximum(Lb - (D @ w), 1), 0, 0.92) * rz
    ar = ar * (ar > 0.10)
    ar = ndi.gaussian_filter(ar, (0.5, 1.2)) * rz
    refl = np.zeros((BH, BW, 4), np.float32); refl[..., :3] = D; refl[..., 3] = ar * 255
    # wake: foam along the waterline, the stern wash and the bow wave
    F = np.array([242, 238, 230], np.float32)
    wz = (below & (depth < 14) & span) | poly([(150, 148), (250, 160), (250, 190), (150, 175)]) | poly([(0, 150), (60, 152), (60, 172), (0, 172)])
    aw = np.clip((Lp - Lb) / np.maximum((F @ w) - Lb, 1), 0, 1) * wz
    aw = aw * (aw > 0.14)
    wake = np.zeros((BH, BW, 4), np.float32); wake[..., :3] = F; wake[..., 3] = aw * 255
    return wake, refl


# ---------------------------------------------------------------- 3. the water mask

def fill_mask(m):
    """Remove the soft ellipse export_layers.py cut round the moored boat (centre 1350, 585; radii 175 x 150)."""
    h, w = m.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    r = np.sqrt(((xx + X0 - 1350) / 175) ** 2 + ((yy + Y0 - 585) / 150) ** 2)
    t = np.clip((r - 0.7) / 0.3, 0, 1)
    ell = 1 - t * t * (3 - 2 * t)
    return np.clip(m / 255 + ell, 0, 1)


def main():
    painted = ART_SOURCE / 'layer3-painted.png'
    if not painted.exists():
        # art/masters/layer3.png is this script's output, the sea with the boat already cut out: never a stand-in.
        sys.exit(f"{painted} is missing: it is the sea plate as exported with the boat, and every run starts from it")
    L3 = np.asarray(Image.open(painted).convert('RGBA'))
    sea, _, _ = repaint(L3)
    Image.fromarray(sea, 'RGBA').save(ART_MASTERS / 'layer3.png', optimize=True)

    layers, _, _ = build()
    wake, refl = water_layers(sea)
    layers.update(wake=wake, refl=refl)
    atlas = np.concatenate([layers[k] for k in LAYERS], 1)
    Image.fromarray(np.clip(atlas, 0, 255).astype(np.uint8), 'RGBA').save(ART_MASTERS / 'boat-layers.png', optimize=True)

    m = np.asarray(Image.open(ART_MASTERS / 'mask3.png').convert('L')).astype(np.float32)
    Image.fromarray((fill_mask(m) * 255).round().astype(np.uint8), 'L').save(ART_MASTERS / 'mask3.png', optimize=True)

    import build_sunset_layers
    build_sunset_layers.clean_sea_path()
    print('wrote layer3.png, layer3-clean.png, boat-layers.png, mask3.png')


if __name__ == '__main__':
    main()
