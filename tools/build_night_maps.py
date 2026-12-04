"""Build the night-time lookup maps for the scene (world space, 1672x941, x right, y down).

Requires numpy, scipy and pillow.

Outputs in assets/:
  lights.png    8-bit RGB.
                R = emissive strength of lit windows and lanterns (0..255)
                G = warm light pool the lamps cast on nearby surfaces (0..255)
                B = light group id * 40 (0 none, 40 cottage upstairs, 80 cottage downstairs,
                    120 lanterns, 160 lighthouse, 200 castle)
  sky-open.png  8-bit L. 255 where the sky is open (cloud-free) so stars can show.
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"

# (box x0, y0, x1, y1, group, lum_lo, lum_hi, needs dark surround)
ZONES = [
    ((195, 435, 250, 482), 1, 170, 235, False),
    ((385, 435, 432, 482), 1, 170, 235, False),
    ((180, 515, 305, 568), 2, 170, 235, False),
    ((332, 530, 365, 575), 2, 170, 235, False),
    ((376, 552, 404, 598), 3, 165, 230, False),
    ((455, 538, 482, 580), 3, 165, 230, False),
    ((596, 568, 628, 612), 3, 165, 230, False),
    ((650, 212, 728, 266), 4, 175, 235, False),
    ((698, 420, 732, 472), 4, 150, 220, True),
]
# Castle windows are listed by hand; the zone detector is not used there.
CASTLE_BOXES = [(1450, 189, 1458, 196), (1421, 230, 1428, 237), (1436, 230, 1441, 237),
                (1465, 230, 1471, 237), (1448, 266, 1459, 276)]
POOL_GROUPS = [2, 3, 4]  # always-on lights that cast a pool


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def build_lights():
    scene = np.asarray(Image.open(ASSETS / "scene.png").convert("RGB")).astype(np.float32)
    r, g, b = scene[..., 0], scene[..., 1], scene[..., 2]
    h, w = r.shape
    lum = .299 * r + .587 * g + .114 * b
    warm = r - b
    local = ndi.uniform_filter(lum, 15)

    emit = np.zeros((h, w), np.float32)
    gid = np.zeros((h, w), np.uint8)
    for (x0, y0, x1, y1), group, lo, hi, dark in ZONES:
        sl = (slice(y0, y1), slice(x0, x1))
        score = sm(lo, hi, lum[sl]) * sm(4, 22, lum[sl] - local[sl] + 8)
        fringe = sm(40, 90, warm[sl]) * sm(120, 190, lum[sl]) * 0.8
        s = np.maximum(score, fringe)
        if dark:
            s *= sm(160, 128, local[sl])
        emit[sl] = np.maximum(emit[sl], s)
        gid[sl][s > 0.05] = group

    lum_n = lum / 255
    for x0, y0, x1, y1 in CASTLE_BOXES:
        sl = (slice(y0, y1), slice(x0, x1))
        s = np.clip((lum_n[sl] - 0.62) / 0.2, 0, 1)
        emit[sl] = np.maximum(emit[sl], s)
        gid[sl][s > 0.05] = 5

    src = emit * np.isin(gid, POOL_GROUPS)
    pool = ndi.gaussian_filter(src, 16) + 0.5 * ndi.gaussian_filter(src, 40)
    pool = np.clip(pool / np.percentile(pool[pool > 0.002], 99.5), 0, 1) ** 0.8

    out = np.stack([np.round(emit.clip(0, 1) * 255), np.round(pool * 255), gid.astype(np.float32) * 40], -1)
    Image.fromarray(out.clip(0, 255).astype(np.uint8), "RGB").save(ASSETS / "lights.png", optimize=True)


def build_sky_open():
    h, w = 941, 1672
    sky = np.asarray(Image.open(ASSETS / "layer0-dynamic.png").convert("RGBA")).astype(np.float32)
    # layer0-dynamic has origin (-26,-26) and covers world rows 0..752 only; the rest is non-sky.
    skyw = np.zeros((h, w, 4), np.float32)
    skyw[:753, :] = sky[26:779, 26:26 + w]
    alpha = skyw[..., 3] / 255
    lum = .299 * skyw[..., 0] + .587 * skyw[..., 1] + .114 * skyw[..., 2]

    # Expected clear-sky luminance per row: a low percentile of the row's sky pixels (clouds are brighter).
    rowref = np.zeros(h, np.float32)
    for y in range(h):
        m = alpha[y] > 0.5
        rowref[y] = np.percentile(lum[y][m], 30) if m.sum() > 50 else (rowref[y - 1] if y else 180)
    rowref = ndi.gaussian_filter1d(rowref, 6)

    bright = sm(6, 22, lum - rowref[:, None])
    tex = np.sqrt(np.maximum(ndi.uniform_filter(lum ** 2, 5) - ndi.uniform_filter(lum, 5) ** 2, 0))
    cloud = np.maximum(bright, sm(3, 9, tex) * 0.85)
    cloud = ndi.gaussian_filter(ndi.grey_dilation(cloud, size=5), 3)
    open_ = (1 - sm(0.15, 0.6, cloud)) * sm(0.5, 0.9, alpha)
    # Horizon haze: no stars just above the horizon (y ~ 352).
    open_ *= 1 - sm(250, 330, np.arange(h)[:, None].astype(np.float32))
    Image.fromarray(np.round(open_.clip(0, 1) * 255).astype(np.uint8), "L").save(ASSETS / "sky-open.png", optimize=True)


if __name__ == "__main__":
    build_lights()
    build_sky_open()
