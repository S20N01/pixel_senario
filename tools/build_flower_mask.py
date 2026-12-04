"""Create the soft wind mask for foreground flowers in layer6.png."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
SCALE = 2
WIDTH, HEIGHT = 1699, 967  # layer6.png; its world-space origin is (-26, 0)
mask = Image.new("L", (WIDTH * SCALE, HEIGHT * SCALE), 0)
draw = ImageDraw.Draw(mask)

# Bloom centers in scene.png coordinates. Each mask follows the blossom and
# a short section of its stem so the complete flower sways together.
blooms = [
    (24, 640, -2), (68, 664, 2), (94, 648, -2), (120, 690, 3),
    (30, 778, 2), (92, 801, -3), (42, 827, 3), (210, 798, 2),
    (252, 822, -2), (278, 854, 2), (318, 875, -3), (365, 898, 2),
    (482, 844, -2), (520, 835, 2), (600, 884, -2),
]

def point(x, y):
    return ((x + 26) * SCALE, y * SCALE)

for x, y, lean in blooms:
    cx, cy = point(x, y)
    r_x, r_y = 13 * SCALE, 11 * SCALE
    draw.ellipse((cx - r_x, cy - r_y, cx + r_x, cy + r_y), fill=255)
    top = point(x + lean, y + 7)
    root = point(x + lean * 2, min(y + 34, 938))
    draw.line((top, root), fill=220, width=5 * SCALE)
    branch = point(x + lean * 2 + 7, min(y + 24, 938))
    draw.line((point(x + lean * 2, min(y + 29, 938)), branch), fill=175, width=4 * SCALE)

mask = mask.filter(ImageFilter.GaussianBlur(2.5 * SCALE)).resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
mask.save(ASSETS / "flower-mask.png", optimize=True)
