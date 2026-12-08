"""Lift the seven birds and the castle flag out of the painting, so the scene can animate them. One-time origin script.

1. Finds each bird inside its box (darker than the sky around it) and the flag (darker than 176 on the sky).
2. Paints the sky back: OpenCV inpaints under the birds, and the flag's place takes the sky just right of it.
3. Un-mixes each sprite's colour and alpha against that clean sky, so sprite over sky composites back to the painting.

Input:   art/source/scene.png
Outputs: build/origin/scene_clean.png, bird0.png ... bird6.png, flag.png, sprites.json (each sprite's x, y, w, h)

The outputs were refined by hand before they became art/source/scene_clean.png and the masters in art/masters/, so
this script writes to build/origin/ and never over art/.
Requires numpy, scipy, opencv-python-headless and pillow.
"""
import json

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from paths import ART_SOURCE, ORIGIN

# Where to look for each bird in the painting: x, y, w, h.
BIRD_BOXES = [
    (1032, 113, 44, 25), (1099, 132, 34, 22), (1063, 160, 39, 23), (953, 169, 39, 23),
    (972, 191, 34, 18), (925, 203, 50, 29), (1028, 217, 34, 22),
]
FLAG_BOX = (690, 128, 58, 34)  # x, y, w, h; the flag flies right of its pole at x = 690
BIRD_PAD, FLAG_PAD = 3, 2  # margin kept around each sprite
BIRD_DUST, FLAG_DUST = (70, 54, 44), (90, 76, 68)  # colour stored under fully transparent sprite pixels


def luminance(rgb):
    return .3 * rgb[..., 0] + .59 * rgb[..., 1] + .11 * rgb[..., 2]


def bird_masks(lum):
    """One full-size mask per bird: pixels more than 6 levels darker than the sky's local median, grown by 3 px."""
    masks = []
    for x, y, w, h in BIRD_BOXES:
        y0, y1, x0, x1 = max(y - 12, 0), y + h + 12, max(x - 12, 0), x + w + 12
        sky = ndi.median_filter(lum[y0:y1, x0:x1], size=25)[y - y0:y - y0 + h, x - x0:x - x0 + w]
        mask = np.zeros(lum.shape, bool)
        mask[y:y + h, x:x + w] = ndi.binary_dilation((sky - lum[y:y + h, x:x + w]) > 6, iterations=3)
        masks.append(mask)
    return masks


def flag_mask(lum):
    """The flag: the dark pixels in its box, closed and hole-filled, largest piece only, grown by 1 px."""
    fx, fy, fw, fh = FLAG_BOX
    m = ndi.binary_fill_holes(ndi.binary_closing(lum[fy:fy + fh, fx:fx + fw] < 176, iterations=2))
    labels, n = ndi.label(m)
    if n > 1:
        sizes = ndi.sum(m, labels, range(1, n + 1))
        m = labels == (1 + int(np.argmax(sizes)))
    mask = np.zeros(lum.shape, bool)
    mask[fy:fy + fh, fx:fx + fw] = ndi.binary_dilation(m, iterations=1)
    return mask


def clean_sky(src, rgb, birds, flag):
    """The painting with the birds and the flag painted out (BGR, as OpenCV reads and writes)."""
    fx, fy, fw, fh = FLAG_BOX
    reach = ndi.binary_dilation(flag, iterations=3)  # the flag's soft-edged footprint, kept right of the pole
    reach[:, :fx] = False
    hole = (ndi.binary_dilation(birds, iterations=2) * 255).astype('uint8')
    plate = cv2.cvtColor(cv2.inpaint(src, hole, 6, cv2.INPAINT_TELEA), cv2.COLOR_BGR2RGB).astype(float)
    fill = plate.copy()  # each row of the flag's place takes the mean of the sky 10-22 px right of the flag
    for y in range(fy - 6, fy + fh + 6):
        fill[y, fx:fx + fw + 8] = rgb[y, fx + fw + 10:fx + fw + 22].mean(0)
    alpha = cv2.GaussianBlur(reach.astype('float32'), (0, 0), 1.2)[..., None]
    alpha[:, :fx] = 0
    plate = plate * (1 - alpha) + fill * alpha
    return cv2.cvtColor(np.clip(plate, 0, 255).astype('uint8'), cv2.COLOR_RGB2BGR)


def unmix(over, under, alpha, dust):
    """The sprite whose colour, drawn with `alpha` over `under`, gives back `over`."""
    colour = np.clip((over - (1 - alpha[..., None]) * under) / np.maximum(alpha[..., None], 0.05), 0, 255)
    colour[alpha < 0.05] = dust
    return Image.fromarray(np.dstack([colour, alpha * 255]).astype('uint8'), 'RGBA')


def main():
    ORIGIN.mkdir(parents=True, exist_ok=True)
    src = cv2.imread(str(ART_SOURCE / 'scene.png'))
    rgb = cv2.cvtColor(src, cv2.COLOR_BGR2RGB).astype(float)
    lum = luminance(rgb)
    birds, flag = bird_masks(lum), flag_mask(lum)

    clean = clean_sky(src, rgb, np.any(birds, axis=0), flag)
    cv2.imwrite(str(ORIGIN / 'scene_clean.png'), clean)
    plate = cv2.cvtColor(clean, cv2.COLOR_BGR2RGB).astype(float)
    plate_lum = luminance(plate)

    boxes = []
    for i, ((x, y, w, h), mask) in enumerate(zip(BIRD_BOXES, birds)):
        x0, y0, x1, y1 = x - BIRD_PAD, y - BIRD_PAD, x + w + BIRD_PAD, y + h + BIRD_PAD
        box = np.s_[y0:y1, x0:x1]
        sky = plate_lum[box]  # a bird is darker than the sky behind it; how much darker sets its alpha
        alpha = np.clip((sky - lum[box]) / np.maximum(sky - 50, 1), 0, 1) * ndi.binary_dilation(mask[box], iterations=1)
        unmix(rgb[box], plate[box], alpha, BIRD_DUST).save(ORIGIN / f'bird{i}.png')
        boxes.append([x0, y0, x1 - x0, y1 - y0])

    fx, fy, fw, fh = FLAG_BOX
    box = np.s_[fy - FLAG_PAD:fy + fh + FLAG_PAD, fx:fx + fw]
    alpha = np.clip(cv2.GaussianBlur(flag[box].astype('float32'), (0, 0), 0.7), 0, 1)
    unmix(rgb[box], plate[box], alpha, FLAG_DUST).save(ORIGIN / 'flag.png')

    sprites = {'birds': boxes, 'flag': [fx, fy - FLAG_PAD, fw, fh + 2 * FLAG_PAD]}
    (ORIGIN / 'sprites.json').write_text(json.dumps(sprites))
    print('wrote', ORIGIN, sprites)


if __name__ == '__main__':
    main()
