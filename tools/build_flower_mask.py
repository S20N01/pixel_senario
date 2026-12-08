"""Paint the wind mask for the foreground flowers, so each blossom sways with its stem.

Each bloom gets an ellipse over its head and a softer line down its stem and side shoot, drawn at 2x and blurred.

Output: art/masters/flower-mask.png (8-bit, the size and place of layer6.png, whose scene origin is (-26, 0))
Requires pillow.
"""
from PIL import Image, ImageDraw, ImageFilter

from paths import ART_MASTERS

SCALE = 2  # drawn at 2x, then reduced, for soft edges
WIDTH, HEIGHT = 1699, 967  # layer6.png
ORIGIN_X = 26  # layer6.png starts 26 px left of the scene
GROUND = 938  # stems end here at the lowest

# Bloom centres in scene coordinates, and how far each stem leans (px).
BLOOMS = [
    (24, 640, -2), (68, 664, 2), (94, 648, -2), (120, 690, 3),
    (30, 778, 2), (92, 801, -3), (42, 827, 3), (210, 798, 2),
    (252, 822, -2), (278, 854, 2), (318, 875, -3), (365, 898, 2),
    (482, 844, -2), (520, 835, 2), (600, 884, -2),
]


def point(x, y):
    return ((x + ORIGIN_X) * SCALE, y * SCALE)


def main():
    mask = Image.new("L", (WIDTH * SCALE, HEIGHT * SCALE), 0)
    draw = ImageDraw.Draw(mask)
    for x, y, lean in BLOOMS:
        cx, cy = point(x, y)
        rx, ry = 13 * SCALE, 11 * SCALE
        draw.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=255)
        draw.line((point(x + lean, y + 7), point(x + lean * 2, min(y + 34, GROUND))), fill=220, width=5 * SCALE)
        shoot = (point(x + lean * 2, min(y + 29, GROUND)), point(x + lean * 2 + 7, min(y + 24, GROUND)))
        draw.line(shoot, fill=175, width=4 * SCALE)
    mask = mask.filter(ImageFilter.GaussianBlur(2.5 * SCALE)).resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
    mask.save(ART_MASTERS / "flower-mask.png", optimize=True)
    print("wrote", ART_MASTERS / "flower-mask.png")


if __name__ == "__main__":
    main()
