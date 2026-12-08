"""Cut the clean painting into the seven layer plates and their wind and water masks. One-time origin script.

Each plate holds its own pixels, plus a band up to BLEED px wide under the layers in front of it (filled with the
nearest own colour), so parallax never opens a gap. Every plate is padded by PAD px with its edge colour, so the scene
can drift without showing an edge. The boat patch fills the hole the moored boat leaves in the sea.

Masks (8-bit, 255 = full effect), cropped like their plates:
  mask0  clouds that drift (the upper sky)
  mask2  island pines that sway
  mask3  open water that ripples (holes where rocks and the boat sit)
  mask4  midland pines that sway; the lighthouse stays rigid
  mask6  the oak and the foreground banks that sway

Inputs:  art/source/scene_clean.png, art/source/boatpatch.png, build/origin/labels.npy (from segment_layers.py)
Outputs: build/origin/layer0.png ... layer6.png, mask0/2/3/4/6.png, layers.json (each plate's place in the scene)

The plates and masks were refined by hand afterwards (see the build_* scripts), so this script writes to
build/origin/ and never over art/.
Requires numpy, scipy, opencv-python-headless and pillow.
"""
import json

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from paths import ART_SOURCE, ORIGIN
from segment_layers import LIGHTHOUSE, polygon

NAMES = ['sky', 'mountains', 'island', 'sea', 'midland', 'cottage', 'foreground']
BLEED = 18  # px a plate continues under the layers in front of it
PAD = 26  # px of edge colour around each plate
BOAT_PATCH_AT = (1225, 465)
# Rocks and the moored boat stay still: ellipses (cx, cy, rx, ry) cut out of the water mask.
STILL_WATER = [(1350, 585, 175, 150), (1068, 637, 80, 40), (1050, 563, 65, 25), (1490, 778, 95, 40),
               (1225, 880, 70, 35), (1655, 690, 40, 30), (1115, 560, 40, 14)]


def smoothstep(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(m, sigma):
    return cv2.GaussianBlur(m.astype('float32'), (0, 0), sigma)


def masks(labels, lum):
    """The wind and water masks, full size, keyed by layer index."""
    h, w = labels.shape
    yy, xx = np.mgrid[0:h, 0:w]
    out = {}

    # foreground: the oak canopy sways most at its outer edge, the trunk a little, the banks evenly
    fg = labels == 6
    m = np.zeros((h, w), np.float32)
    canopy = fg & (yy < 345)
    m[canopy] = (smoothstep(xx, 10, 90) * (1 - 0.45 * yy / 345))[canopy]
    trunk = fg & (yy >= 345) & (xx < 170)
    m[trunk] = 0.55 * (1 - smoothstep(yy, 345, 640))[trunk]
    m[fg & (yy >= 690) & (xx < 700)] = 0.5
    m[fg & (xx > 1300)] = 0.9
    out[6] = np.clip(blur(m, 2.0), 0, 1)

    # midland: the pines sway, the lighthouse (and 9 px around it) must stay rigid
    lighthouse = ndi.binary_dilation(polygon(LIGHTHOUSE, (w, h)), iterations=9)
    mid = labels == 4
    m = np.zeros((h, w), np.float32)
    pine = mid & (yy < 440) & (xx > 330) & (xx < 910) & (lum < 135)
    m[pine] = (1 - 0.35 * smoothstep(yy, 300, 440))[pine]
    m[mid & (yy >= 400) & (yy < 530) & (xx > 455) & (xx < 570)] = 0.5
    m[mid & (yy >= 430) & (yy < 520) & (xx > 560) & (xx < 910) & (lum < 110)] = 0.3
    m[mid & (xx < 330) & (yy < 440)] = 0.7
    m[lighthouse] = 0
    out[4] = np.clip(blur(m, 1.6), 0, 1)
    out[4][lighthouse] = 0

    # island: the pines on the east shore and along the ridge
    isl = labels == 2
    m = np.zeros((h, w), np.float32)
    m[isl & (xx > 1420) & (yy > 350) & (yy < 480) & (lum < 120)] = 0.6
    m[isl & (yy < 310) & (yy > 260) & (lum < 110)] = 0.25
    out[2] = np.clip(blur(m, 1.6), 0, 1)

    # sea: open water, minus the still places, fading in below the horizon
    still = np.zeros((h, w), np.float32)
    for cx, cy, rx, ry in STILL_WATER:
        r = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
        still = np.maximum(still, 1 - smoothstep(r, 1 - 0.3, 1))
    water = np.clip(blur((labels == 3).astype(np.float32), 3) - still, 0, 1)
    water *= smoothstep(yy, 356, 392)
    out[3] = water

    # sky: clouds drift in the upper sky only
    out[0] = blur((labels == 0).astype(np.float32) * (1 - smoothstep(yy, 150, 260)), 3)
    return out


def export(i, labels, colour, layer_masks):
    """Write layer{i}.png (and mask{i}.png); return its layers.json entry, or None if the layer is empty."""
    own = labels == i
    if not own.any():
        return None
    dist, (iy, ix) = ndi.distance_transform_edt(~own, return_indices=True)
    alpha = own | ((labels > i) & (dist <= BLEED))
    rgba = np.dstack([colour[iy, ix], (alpha * 255).astype(np.uint8)])
    rgba = np.pad(rgba, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')
    ys, xs = np.where(rgba[..., 3] > 0)
    y0, y1 = max(ys.min() - 2, 0), min(ys.max() + 3, rgba.shape[0])
    x0, x1 = max(xs.min() - 2, 0), min(xs.max() + 3, rgba.shape[1])
    Image.fromarray(rgba[y0:y1, x0:x1], 'RGBA').save(ORIGIN / f'layer{i}.png', optimize=True)
    entry = {'i': i, 'name': NAMES[i], 'x': int(x0 - PAD), 'y': int(y0 - PAD), 'w': int(x1 - x0), 'h': int(y1 - y0)}
    if i in layer_masks:
        mask = np.pad((layer_masks[i] * 255).astype(np.uint8), ((PAD, PAD), (PAD, PAD)), mode='edge')[y0:y1, x0:x1]
        Image.fromarray(mask, 'L').save(ORIGIN / f'mask{i}.png', optimize=True)
        entry['mask'] = f'mask{i}.png'
    return entry


def main():
    labels = np.load(ORIGIN / 'labels.npy')
    painting = Image.open(ART_SOURCE / 'scene_clean.png').convert('RGBA')
    painting.alpha_composite(Image.open(ART_SOURCE / 'boatpatch.png').convert('RGBA'), BOAT_PATCH_AT)
    colour = np.array(painting)[..., :3]
    rgb = np.array(Image.open(ART_SOURCE / 'scene_clean.png').convert('RGB')).astype(float)
    lum = .3 * rgb[..., 0] + .59 * rgb[..., 1] + .11 * rgb[..., 2]  # of the painting without the patch

    layer_masks = masks(labels, lum)
    entries = [e for e in (export(i, labels, colour, layer_masks) for i in range(7)) if e]
    (ORIGIN / 'layers.json').write_text(json.dumps(entries))
    for e in entries:
        print(e, (ORIGIN / f"layer{e['i']}.png").stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    main()
