"""Build a compact README preview showing a hotspot and water ripple."""
from pathlib import Path
import math

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
SIZE = (640, 360)
FRAMES = 36
BASE = Image.open(ASSETS / "scene.png").convert("RGB").resize(SIZE, Image.Resampling.LANCZOS)
SANS = "/usr/share/fonts/google-noto/NotoSans-Regular.ttf"
SERIF = "/usr/share/fonts/google-noto/NotoSerif-Regular.ttf"


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()


def frame_at(index):
    image = BASE.convert("RGBA")
    # Broken ribbons of sunset light move down the water instead of staying
    # painted in the original sun's position.
    reflection = Image.new("RGBA", SIZE, (0, 0, 0, 0))
    water = ImageDraw.Draw(reflection)
    phase = index * 0.23
    scale_x, scale_y = SIZE[0] / 1672, SIZE[1] / 941
    for world_y in range(358, 940, 8):
        depth = world_y - 352
        wave = math.sin(world_y * 0.19 - phase * 1.65 + math.sin(1133 * 0.018 + phase * 0.5) * 0.85 + 1133 * 0.006)
        crest = max(0.0, min(1.0, (wave + 0.25) / 0.87))
        if crest < 0.22:
            continue
        center = 1133 + math.sin(depth * 0.026 - phase * 0.62) * 5 + math.sin(depth * 0.071 + phase * 0.92) * 2.4
        spread = 9 + depth * 0.115
        left = round((center - spread) * scale_x)
        right = round((center + spread) * scale_x)
        alpha = round(46 + 90 * crest)
        row_y = round(world_y * scale_y)
        # A dim continuous sheen sits under several separated wave-crest glints.
        water.line((left, row_y, right, row_y), fill=(255, 194, 120, round(48 + 104 * crest)), width=2)
        # Offset dashes give each wave crest a broken pixel-art edge.
        cell = math.sin(world_y * 12.9898 + index * 78.233) * 43758.5453
        skip = cell - math.floor(cell)
        if skip < 0.10:
            continue
        for dash_index in range(3):
            value = math.sin(world_y * 7.17 + index * 31.9 + dash_index * 18.31) * 43758.5453
            value -= math.floor(value)
            dash = max(2, round((right - left) * (0.12 + 0.19 * crest)))
            offset = round(value * max(1, right - left - dash))
            water.line((left + offset, row_y, min(right, left + offset + dash), row_y), fill=(255, 205, 133, alpha), width=2)
        if crest > 0.72 and index % 3 != 0:
            water.line((left + offset + dash // 3, row_y - 1, left + offset + dash // 2, row_y - 1), fill=(255, 240, 206, round(alpha * 0.68)), width=1)
    image = Image.alpha_composite(image, reflection)

    # Lighthouse hotspot coordinates in the 640 x 360 preview.
    strength = max(0.0, 1.0 - max(0, index - 11) / 8)

    # Small poem card, matching the page's sepia palette.
    card_alpha = round(235 * min(1, max(0, (index - 3) / 3)) * strength)
    if card_alpha:
        card = Image.new("RGBA", SIZE, (0, 0, 0, 0))
        cd = ImageDraw.Draw(card)
        box = (292, 39, 505, 112)
        cd.rounded_rectangle(box, radius=3, fill=(34, 25, 19, card_alpha), outline=(138, 106, 71, card_alpha), width=2)
        cd.text((305, 49), "THE KEEPER'S LANTERN", font=font(SANS, 10), fill=(247, 201, 138, card_alpha))
        cd.text((305, 68), "I have burned through a thousand nights", font=font(SERIF, 9), fill=(243, 230, 210, card_alpha))
        cd.text((305, 83), "so no stranger's boat would learn the dark alone.", font=font(SERIF, 8), fill=(243, 230, 210, card_alpha))
        image = Image.alpha_composite(image, card)

    # A click in open water sends two soft rings across the surface.
    rx, ry = round(1340 / 1672 * 640), round(680 / 941 * 360)
    ripples = Image.new("RGBA", SIZE, (0, 0, 0, 0))
    rd = ImageDraw.Draw(ripples)
    for delay in (0, 4):
        p = (index - 13 - delay) / 17
        if 0 <= p <= 1:
            rw, rh = 3 + 68 * p, 1.5 + 15 * p
            a = round(220 * (1 - p))
            rd.ellipse((rx - rw, ry - rh, rx + rw, ry + rh), outline=(255, 235, 198, a), width=2)
    image = Image.alpha_composite(image, ripples)
    return image.convert("RGB").quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)


rgb_frames = [frame_at(i).convert("RGB") for i in range(FRAMES)]
palette = BASE.quantize(colors=128, method=Image.Quantize.MEDIANCUT)
frames = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in rgb_frames]
frames[0].save(
    ASSETS / "lantern-cove.gif",
    save_all=True,
    append_images=frames[1:],
    duration=90,
    loop=0,
    optimize=True,
    disposal=1,
)
