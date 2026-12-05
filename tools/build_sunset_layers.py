"""Remove the painted sun from the sky plate and the painted sun path from the sea plate, so the scene can animate both.

Requires numpy, scipy and pillow.
"""
from pathlib import Path
import math

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
SUN_X, SUN_Y = 1133, 285
SOURCE = Image.open(ASSETS / "scene.png").convert("RGBA")
FILL = SOURCE.filter(ImageFilter.GaussianBlur(18)).load()


def smooth(a, b, value):
    t = max(0.0, min(1.0, (value - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


def clean_sun(image, world_x0=0, world_y0=0):
    """Replace the baked solar disk with a horizontal sky continuation."""
    image = image.copy().convert("RGBA")
    src, out = image.load(), image.load()
    width, height = image.size
    for py in range(height):
        wy = py + world_y0
        if not SUN_Y - 56 <= wy <= SUN_Y + 56:
            continue
        for px in range(width):
            wx = px + world_x0
            dx, dy = wx - SUN_X, wy - SUN_Y
            radius = math.hypot(dx, dy)
            if radius >= 98 or not (0 <= wx < SOURCE.width and 0 <= wy < SOURCE.height):
                continue
            fade = 1.0 - smooth(86.0, 98.0, radius)
            left_x, right_x = SUN_X - 112, SUN_X + 112
            if not (0 <= left_x < SOURCE.width and 0 <= right_x < SOURCE.width):
                continue
            left = FILL[left_x, wy]
            right = FILL[right_x, wy]
            mix = max(0.0, min(1.0, (wx - left_x) / (right_x - left_x)))
            fill = tuple(round(left[c] * (1 - mix) + right[c] * mix) for c in range(3))
            old = src[px, py]
            out[px, py] = tuple(round(old[c] * (1 - fade) + fill[c] * fade) for c in range(3)) + (old[3],)
    return image


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def clean_sky():
    """Write layer0-dynamic.png; the sky cutout's origin is (-26, -26) in layers.json."""
    sky = Image.open(ASSETS / "layer0.png").convert("RGBA")
    cleaned = clean_sun(sky, -26, -26)
    target = ASSETS / "layer0-dynamic.png"
    if target.exists():
        old = np.asarray(Image.open(target).convert("RGBA"))
        if np.array_equal(old, np.asarray(cleaned)):
            return  # pixel-identical: keep the committed bytes
    cleaned.save(target, optimize=True)


def clean_sea_path():
    """Flatten the painted sun path in layer3.png into plain water (flat-field correction).

    The illumination under the path is replaced by an interpolation of the water on either
    side, so the wave texture stays but the added glow goes. Writes layer3-clean.png.
    """
    x0, y0 = 811, 350  # layer3 origin in world space
    plate = np.asarray(Image.open(ASSETS / "layer3.png").convert("RGBA")).astype(np.float32)
    rgb, a = plate[..., :3], plate[..., 3] / 255
    h, w = a.shape
    lum = .299 * rgb[..., 0] + .587 * rgb[..., 1] + .114 * rgb[..., 2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    wy, wx = yy + y0, xx + x0

    # Water weight: bright-ish opaque pixels (dark rocks stay out of the illumination estimate).
    rowmed = np.array([np.median(lum[y][a[y] > .5]) if (a[y] > .5).sum() > 20 else 0 for y in range(h)], np.float32)
    wm = ((a > .5) & (lum > rowmed[:, None] * 0.72)).astype(np.float32)

    def wblur(img, sx, sy):
        num = ndi.gaussian_filter(img * wm, (sy, sx))
        den = ndi.gaussian_filter(wm, (sy, sx))
        return num / np.maximum(den, 1e-4)

    # Illumination estimate: wide horizontally, short vertically (water texture is horizontal).
    blur = np.stack([wblur(rgb[..., c], 9, 3) for c in range(3)], -1)
    blur_l = .299 * blur[..., 0] + .587 * blur[..., 1] + .114 * blur[..., 2]

    # Reference illumination without the sun path: interpolate across the band per row.
    # Only window pixels with water around them count. Where the pier or a rock cuts a hole
    # in the plate, that side has nothing to measure, so the row uses the other side alone.
    den = ndi.gaussian_filter(wm, (3, 9))
    spread = 24.0 + np.maximum(wy - 352.0, 0) * 0.11
    half = spread * 1.55 + 14
    ref = np.zeros_like(blur)
    keep = np.zeros(h, bool)
    for y in range(h):
        hw = half[y, 0]
        xl = int(np.clip(SUN_X - hw - x0, 0, w - 1))
        xr = int(np.clip(SUN_X + hw - x0, 0, w - 1))
        # Median of a short window just outside each side of the band.
        sides = []
        for win in (slice(max(0, xl - 12), xl + 1), slice(xr, min(w, xr + 13))):
            ok = den[y, win] > 0.5
            sides.append(np.median(blur[y, win][ok], 0) if ok.sum() >= 4 else None)
        left, right = sides
        if left is None and right is None:
            keep[y] = True  # no water on either side to measure: leave the row as painted
            ref[y] = blur[y]
            continue
        left = right if left is None else left
        right = left if right is None else right
        t = np.clip((xx[y] - xl) / max(1, xr - xl), 0, 1)[:, None]
        ref[y] = left * (1 - t) + right * t
    ref_l = .299 * ref[..., 0] + .587 * ref[..., 1] + .114 * ref[..., 2]

    band = 1 - smoothstep(0.82, 1.0, np.abs(wx - SUN_X) / half)
    gain = np.minimum(1.0, ref_l / np.maximum(blur_l, 1))
    tint = (ref / np.maximum(ref_l[..., None], 1)) / np.maximum(blur / np.maximum(blur_l[..., None], 1), 1e-3)
    out = rgb * (gain[..., None] * tint)
    # Clamp sparkle peaks to the brightness of the surrounding water.
    out = np.minimum(out, ref * 1.18 + 6)
    k = band[..., None] * (a[..., None] > 0) * ~keep[:, None, None]
    res = rgb * (1 - k) + out * k
    res = np.concatenate([res.clip(0, 255), plate[..., 3:4]], -1).astype(np.uint8)
    Image.fromarray(res, "RGBA").save(ASSETS / "layer3-clean.png", optimize=True)


if __name__ == "__main__":
    clean_sky()
    clean_sea_path()
