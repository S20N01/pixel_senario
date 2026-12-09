"""Lift the painted chimney smoke off the mountains plate, so the scene can sway it like the flag.

The painting has the cottage's smoke painted into the mountains plate, a still column from the chimney mouth
(305, 292) leaning up and left into the mist. This script paints it out of art/masters/layer1.png and cuts it into
art/masters/smoke.png, which scene.js draws back over the plate and bends in the wind.

1. Finds the smoke: bright pixels inside a cone along the plume's lean, closed, hole-filled and grown by 3 px.
2. Fills each row of the hole from the plate beside it. A pixel takes the colour one hole-width to its left and one
   to its right, weighted by how close it is to each side, so the forest rows and mist bands carry on across the
   gap. Birds and the darkest marks are never copied.
3. Calms the row-to-row streaks inside the hole with a small median and blur, and feathers its edge by 1 px.
4. Cuts the smoke out: each pixel's alpha is how far the painting is lifted from the cleaned plate towards the
   smoke's brightest white, and its colour is what, laid over the cleaned plate at that alpha, gives the painting
   back. It keeps 16 transparent px all round, room to sway in. Its art-space box goes into art/masters/sprites.json as "smoke".

The source is art/source/layer1-painted.png, the plate as exported with the smoke, so the script can be rerun.
Requires numpy, scipy and pillow.
"""
import json
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from paths import ART_MASTERS, ART_SOURCE

OX, OY = -26, 129  # mountains plate origin in art space
BRIGHT = 158  # luma above which a pixel in the cone counts as smoke
PAD = 16  # transparent px around the cut-out smoke, so it can sway without leaving its picture


def smoke_mask(rgba):
    """The painted smoke, as a boolean mask over the plate."""
    h, w = rgba.shape[:2]
    luma = rgba[..., :3] @ [0.299, 0.587, 0.114]
    ys, xs = np.mgrid[0:h, 0:w]
    ax, ay = xs + OX, ys + OY
    t = np.clip((300 - ay) / 150, 0, 1)  # 0 at the chimney, 1 where the plume meets the mist
    centre, radius = 305 + (250 - 305) * t, 18 + 56 * t
    cone = (np.abs(ax - centre) < radius) & (ay >= 135) & (ay <= 330) & (rgba[..., 3] > 0)
    m = cone & (luma > BRIGHT)
    m = ndi.binary_fill_holes(ndi.binary_closing(m, iterations=2))
    return ndi.binary_dilation(m, iterations=3) & (rgba[..., 3] > 0)


def fill_rows(rgba, hole):
    """Fill each row of the hole from the plate one hole-width to either side."""
    h, w = hole.shape
    luma = rgba[..., :3] @ [0.299, 0.587, 0.114]
    sat = rgba[..., :3].max(-1) - rgba[..., :3].min(-1)
    marks = ndi.binary_dilation((sat > 60) | (luma < 75), iterations=2)  # birds and the darkest marks
    source = ~hole & (rgba[..., 3] > 250) & ~marks
    out = rgba.copy()
    for y in range(h):
        runs, n = ndi.label(hole[y])
        for k in range(1, n + 1):
            xs = np.flatnonzero(runs == k)
            x0, width = xs[0], len(xs)
            for x in xs:
                t = (x - x0 + 0.5) / width
                picks = []
                for side, weight in ((-1, 1 - t), (1, t)):
                    for off in (width + 3, width + 9, width + 17):
                        sx = x + side * off
                        if 0 <= sx < w and source[y, sx]:
                            picks.append((weight, rgba[y, sx, :3]))
                            break
                if picks:
                    total = sum(p[0] for p in picks) + 1e-6
                    out[y, x, :3] = sum(p[0] * p[1] for p in picks) / total
    for c in range(3):
        calm = ndi.gaussian_filter(ndi.median_filter(out[..., c], size=(5, 3)), (1.0, 0.6))
        out[..., c] = np.where(hole, calm, out[..., c])
    edge = ndi.gaussian_filter(hole.astype(float), 1.0)[..., None]
    blended = rgba[..., :3] * (1 - edge) + out[..., :3] * edge
    out[..., :3] = np.where(hole[..., None], out[..., :3], blended)
    return out


def cut_smoke(painted, clean, hole):
    """The smoke as an RGBA sprite, and its box [x, y, w, h] in art px."""
    luma_w = [0.299, 0.587, 0.114]
    lp, lc = painted[..., :3] @ luma_w, clean[..., :3] @ luma_w
    white = np.percentile(lp[hole], 99.5)
    area = ndi.binary_dilation(hole, iterations=2)
    alpha = np.clip((lp - lc) / np.maximum(white - lc, 6), 0, 1) * area
    alpha[np.abs(painted[..., :3] - clean[..., :3]).max(-1) < 2] = 0
    a = np.maximum(alpha, 0.02)[..., None]
    colour = np.clip((painted[..., :3] - (1 - a) * clean[..., :3]) / a, 0, 255)
    ys, xs = np.nonzero(alpha > 0.01)
    y0, y1, x0, x1 = ys.min() - PAD, ys.max() + 1 + PAD, xs.min() - PAD, xs.max() + 1 + PAD  # room to sway in
    sprite = np.dstack([colour, alpha * 255])[y0:y1, x0:x1]
    return sprite, [int(x0 + OX), int(y0 + OY), int(x1 - x0), int(y1 - y0)]


def main():
    painted = ART_SOURCE / "layer1-painted.png"
    if not painted.exists():
        # art/masters/layer1.png is this script's output, the plate with the smoke already gone: never a stand-in.
        sys.exit(f"{painted} is missing: it is the mountains plate as exported with the smoke, and every run starts from it")
    rgba = np.asarray(Image.open(painted).convert("RGBA")).astype(float)
    hole = smoke_mask(rgba)
    out = fill_rows(rgba, hole)
    out = np.clip(np.rint(out), 0, 255)
    Image.fromarray(np.uint8(out)).save(ART_MASTERS / "layer1.png")
    sprite, box = cut_smoke(rgba, out, hole)
    Image.fromarray(np.uint8(np.rint(sprite))).save(ART_MASTERS / "smoke.png")
    sprites_path = ART_MASTERS / "sprites.json"
    sprites = json.loads(sprites_path.read_text())
    sprites["smoke"] = box
    sprites_path.write_text(json.dumps(sprites) + "\n")
    print(f"layer1.png: painted out {int(hole.sum())} px of chimney smoke; smoke.png: {box[2]} x {box[3]} at {box[:2]}")


if __name__ == "__main__":
    main()
