"""Paint the walking boatman: a side-on figure at the painting's own pixel size, in the painted boatman's greys.

Writes assets/boatman.png: frames side by side, each W x H, facing right, feet on the bottom row.
Frames 0-5 are the walk cycle, frame 6 is standing. The lower half of the sheet (rows H..2H) is a light mask:
the front edge of the figure, which the lantern he carries lights at night.

Requires numpy and pillow.
"""
from pathlib import Path
import math

import numpy as np
from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parents[1] / "assets"
W, H = 32, 68

# Sampled from the boatman painted in the boat (assets/boat.png): outline, shadow, coat, lit coat, highlight.
OUT, DARK, MID, LIGHT, HI = (40, 34, 32), (56, 49, 46), (74, 66, 60), (92, 82, 74), (112, 100, 89)
SKIN, SKIN_D, BOOT, HATBAND = (150, 112, 88), (116, 84, 66), (34, 28, 26), (48, 40, 37)


def mask_poly(points):
    im = Image.new("L", (W, H), 0)
    ImageDraw.Draw(im).polygon([tuple(p) for p in points], fill=255)
    return np.asarray(im) > 0


def mask_line(pts, width):
    im = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(im)
    d.line([tuple(p) for p in pts], fill=255, width=width, joint="curve")
    for x, y in pts:                                     # round the joints
        r = (width - 1) / 2
        d.ellipse([x - r, y - r, x + r, y + r], fill=255)
    return np.asarray(im) > 0


def edge(m):
    """Pixels of mask m that touch the outside (4-neighbourhood)."""
    p = np.pad(m, 1)
    inner = p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return m & ~inner


class Canvas:
    def __init__(self):
        self.rgb = np.zeros((H, W, 3), np.uint8)
        self.a = np.zeros((H, W), bool)

    def part(self, m, fill, shade=None, outline=OUT):
        """Paint mask m: fill colour, optional shading function (y, x, mask) -> colour or None, dark outline."""
        ys, xs = np.nonzero(m)
        for y, x in zip(ys, xs):
            c = shade(y, x, m) if shade else None
            self.rgb[y, x] = c or fill
        self.rgb[edge(m)] = outline
        self.a |= m


def coat_shade(bob, sway):
    def f(y, x, m):
        left = x == 0 or not m[y, x - 1] or (x > 1 and not m[y, x - 2])
        right = x == W - 1 or not m[y, x + 1] or (x < W - 2 and not m[y, x + 2])
        if y < 23 + bob and not right:
            return HI if left or y < 21 + bob else LIGHT     # shoulders catch the light
        if left:
            return LIGHT                                       # lit back edge
        if right and y > 26 + bob:
            return DARK                                        # shadowed front
        if y in (39 + bob, 40 + bob):
            return HATBAND                                     # belt
        if y > 44 + bob and (x - sway) % 5 == 1:
            return DARK                                        # folds in the skirt of the coat
        return None
    return f


def frame(f):
    """f = 0..5 walk cycle, 6 = standing."""
    walking = f < 6
    bob = (0, -1, 0, 0, -1, 0)[f] if walking else 0
    sway = (0, 1, 1, 0, -1, -1)[f] if walking else 0
    ca = Canvas()
    hip_y = 50 + bob

    # legs: foot offsets from the hip over the cycle (A and B half a cycle apart); a moving foot is lifted.
    # A planted foot moves back 22 px over frames 0-3, so he must travel 22 / 3 px per frame for it to stay put (life.js STEP).
    A = (11, 4, -4, -11, -4, 4)
    lift_a = (0, 0, 0, 0, 3, 2)
    if walking:
        legs = [(A[(f + 3) % 6], lift_a[(f + 3) % 6], True), (A[f], lift_a[f], False)]   # back leg first
    else:
        legs = [(-2, 0, True), (2, 0, False)]
    top = hip_y - 8 if walking else hip_y               # long strides hinge at a hip hidden under the coat, so the legs do not splay
    for off, lift, back in legs:
        ax, ay = 15 + off, 64 - lift
        leg = mask_line([(15 + (0 if back else 1), top), (ax, ay)], 4)
        ca.part(leg, DARK if back else MID, None)
        boot = mask_poly([(ax - 2, ay - 1), (ax + 4, ay - 1), (ax + 5, ay + 2), (ax - 2, ay + 2)])
        ca.part(boot, BOOT, None, OUT)

    # back arm: swings opposite the near leg, mostly hidden behind the coat
    swing = (-3, -1, 1, 3, 1, -1)[f] if walking else 0
    arm_b = mask_line([(13, 22 + bob), (12 - swing, 31 + bob), (12 - swing * 1.5, 38 + bob)], 4)
    ca.part(arm_b, DARK)

    # coat: shoulders to calves, flaring towards the hem, the hem swinging with the stride
    coat = mask_poly([
        (11, 19 + bob), (20, 18 + bob), (23, 22 + bob), (23, 30 + bob), (24, 42 + bob),
        (25 + sway, 51 + bob), (24 + sway, 53 + bob), (7 + sway, 53 + bob), (7, 44 + bob), (9, 30 + bob), (9, 23 + bob),
    ])
    ca.part(coat, MID, coat_shade(bob, sway))
    # collar
    ca.part(mask_poly([(13, 17 + bob), (20, 17 + bob), (21, 20 + bob), (12, 20 + bob)]), DARK)

    # head in profile: back of the head dark, face lit by nothing but the hour
    head = mask_poly([(13, 10 + bob), (20, 10 + bob), (21, 13 + bob), (22, 15 + bob), (20, 18 + bob), (14, 18 + bob), (13, 15 + bob)])
    def head_shade(y, x, m):                     # the brim shades all but his cheek, nose and chin
        if y >= 14 + bob and x >= 19: return SKIN
        if y >= 13 + bob and x >= 18: return SKIN_D
        return HATBAND
    ca.part(head, SKIN, head_shade)

    # wide-brimmed hat like the painted boatman's
    crown = mask_poly([(12, 3 + bob), (14, 1 + bob), (19, 1 + bob), (21, 3 + bob), (21, 9 + bob), (12, 9 + bob)])
    ca.part(crown, MID, lambda y, x, m: HI if y <= 2 + bob else LIGHT if x <= 13 else None)
    ca.part(mask_poly([(12, 7 + bob), (21, 7 + bob), (21, 8 + bob), (12, 8 + bob)]), HATBAND, None, HATBAND)
    brim = mask_poly([(5, 9 + bob), (28, 9 + bob), (27, 11 + bob), (6, 11 + bob)])
    ca.part(brim, MID, lambda y, x, m: LIGHT if y == 9 + bob else None)

    # near arm: reaches forward and down to the lantern's handle
    arm = mask_line([(18, 22 + bob), (21, 30 + bob), (HAND[0], HAND[1] + bob)], 4)
    ca.part(arm, MID, lambda y, x, m: LIGHT if not m[y - 1, x] else None)
    ca.part(mask_poly([(HAND[0] - 1, HAND[1] - 1 + bob), (HAND[0] + 2, HAND[1] - 1 + bob), (HAND[0] + 2, HAND[1] + 2 + bob), (HAND[0] - 1, HAND[1] + 2 + bob)]), SKIN_D)

    rgba = np.dstack([ca.rgb, ca.a.astype(np.uint8) * 255])
    # light mask: front-facing edge pixels (lantern side), strongest at hand height
    light = np.zeros((H, W), np.uint8)
    for y in range(H):
        xs = np.nonzero(ca.a[y])[0]
        if not len(xs):
            continue
        k = math.exp(-((y - (HAND[1] + bob)) / 16.0) ** 2)
        for i, x in enumerate(sorted(xs)[::-1][:3]):     # the three front-most pixels of the row
            light[y, x] = int(255 * k * (1.0, 0.6, 0.3)[i])
    return rgba, light


HAND = (25, 37)          # where he holds the lantern, in frame px (standing frame; walk frames add the bob)


def main():
    frames = [frame(f) for f in range(7)]
    sheet = np.zeros((H * 2, W * 7, 4), np.uint8)
    for i, (rgba, light) in enumerate(frames):
        sheet[:H, i * W:(i + 1) * W] = rgba
        sheet[H:, i * W:(i + 1) * W, :3] = light[..., None]
        sheet[H:, i * W:(i + 1) * W, 3] = 255
    Image.fromarray(sheet, "RGBA").save(ASSETS / "boatman.png", optimize=True)
    print("boatman.png", sheet.shape, "hand", HAND)


if __name__ == "__main__":
    main()
