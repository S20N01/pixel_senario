"""Split the painted sun and reflection into assets the scene can animate."""
from pathlib import Path
import math

from PIL import Image, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
SUN_X, SUN_Y = 1133, 285
SOURCE = Image.open(ROOT / "scene.png").convert("RGBA")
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


# Sky cutout with the same patch; origin is (-26, -26) in layers.json.
sky = Image.open(ROOT / "layer0.png").convert("RGBA")
clean_sun(sky, -26, -26).save(ROOT / "layer0-dynamic.png", optimize=True)

# Draw a clean pixel-edged solar disk. The original disk intersects the painted
# horizon and reflection, so a rectangular crop inevitably drags scenery along.
sun = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
sp = sun.load()
palette = [(255, 226, 174), (255, 236, 193), (255, 245, 215), (255, 250, 230)]
for y in range(128):
    for x in range(128):
        # Quantized coordinates keep the edge crisp at the scene's pixel scale.
        qx, qy = (x // 2) * 2 + 1, (y // 2) * 2 + 1
        radius = math.hypot(qx - 64, qy - 64)
        if radius <= 49:
            band = 0 if radius > 42 else 1 if radius > 31 else 2 if radius > 18 else 3
            sp[x, y] = palette[band] + (255,)
sun.save(ROOT / "sun.png", optimize=True)

# Remove the original vertical sun path from the water plate. The shader draws
# a moving, wave-broken reflection over this clean water texture.
sea = Image.open(ROOT / "layer3.png").convert("RGBA")
sea_src, sea_out = sea.load(), sea.load()
sea_x0, sea_y0 = 811, 350
for py in range(sea.height):
    wy = py + sea_y0
    spread = 24.0 + max(wy - 352.0, 0.0) * 0.11
    for px in range(max(0, SUN_X - round(spread * 1.2) - sea_x0), min(sea.width, SUN_X + round(spread * 1.2) - sea_x0 + 1)):
        wx = px + sea_x0
        dx = wx - SUN_X
        source_offset = round(spread * 1.35 + 10.0)
        left_x = SUN_X - source_offset - sea_x0
        right_x = SUN_X + source_offset - sea_x0
        left_x = max(0, min(sea.width - 1, left_x))
        right_x = max(0, min(sea.width - 1, right_x))
        left, right = sea_src[left_x, py], sea_src[right_x, py]
        amount = 0.92 * (1.0 - smooth(spread * 0.66, spread * 1.12, abs(dx)))
        if amount <= 0:
            continue
        old = sea_src[px, py]
        left_ok, right_ok = left[3] > 127, right[3] > 127
        if left_ok and right_ok:
            water = tuple((left[c] + right[c]) * 0.5 for c in range(3))
        elif left_ok:
            water = left[:3]
        elif right_ok:
            water = right[:3]
        else:
            continue
        # Remove only the added warm brightness. Retain the local wave texture.
        sea_out[px, py] = tuple(round(max(0, old[c] - max(0, old[c] - water[c]) * amount)) for c in range(3)) + (old[3],)
sea.save(ROOT / "layer3-dynamic.png", optimize=True)
