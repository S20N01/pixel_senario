"""Split the clean painting into seven depth layers for parallax. One-time origin script.

Each layer is a hand-drawn polygon, refined by the painting's own darks where an edge is organic (pines, the oak, the
castle). Later layers win where regions overlap.

  0 sky   1 mountains   2 island   3 sea   4 midland (lighthouse, cliff, pines)   5 cottage and pier   6 foreground

Input:   art/source/scene_clean.png
Outputs: build/origin/labels.npy (uint8, the layer index of every pixel), build/origin/overlay.png (a check view)

export_layers.py turns the label map into the layer plates. The plates were refined by hand afterwards, so this script
writes to build/origin/ and never over art/.
Requires numpy, scipy and pillow.
"""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

from paths import ART_SOURCE, ORIGIN

MOUNTAIN_RIDGE = [
    (170, 265), (185, 232), (215, 217), (262, 210), (298, 183), (330, 174), (395, 180), (440, 150), (465, 131),
    (490, 140), (520, 160), (545, 150), (570, 165), (600, 188), (640, 197), (670, 210), (700, 222), (740, 235),
    (790, 248), (840, 252), (880, 265), (920, 285), (960, 300), (1010, 322), (1050, 335), (1100, 345), (1160, 348),
    (1230, 338), (1290, 330), (1340, 332), (1500, 318), (1560, 295), (1610, 280), (1672, 282),
]
MOUNTAIN_FOOT = [(1672, 380), (900, 380), (0, 420), (0, 265)]
CASTLE_BOX = [(1335, 140), (1610, 140), (1610, 300), (1335, 300)]
ISLAND = [
    (1165, 412), (1190, 386), (1210, 360), (1240, 345), (1270, 342), (1295, 332), (1310, 300), (1335, 290), (1500, 300),
    (1535, 306), (1585, 313), (1645, 322), (1672, 330), (1672, 495), (1600, 490), (1520, 485), (1470, 470), (1420, 450),
    (1300, 445), (1200, 425),
]
SEA = [(900, 380), (1000, 372), (1100, 353), (1250, 352), (1672, 352), (1672, 941), (700, 941), (700, 800), (830, 760),
       (900, 650), (900, 480), (880, 400)]
LIGHTHOUSE = [
    (686, 127), (690, 127), (692, 165), (727, 205), (731, 215), (731, 252), (747, 258), (747, 281), (739, 300),
    (743, 400), (752, 430), (754, 472), (628, 472), (636, 430), (640, 300), (628, 282), (628, 258), (647, 252),
    (648, 215), (652, 205), (684, 165),
]
CLIFF = [
    (735, 400), (760, 395), (800, 420), (845, 400), (865, 410), (880, 445), (895, 485), (900, 485), (932, 488),
    (938, 510), (960, 528), (1005, 525), (1030, 550), (1075, 556), (1040, 566), (990, 566), (950, 566), (945, 585),
    (960, 592), (975, 612), (992, 632), (1002, 645), (960, 656), (905, 652), (840, 662), (815, 690), (822, 712),
    (858, 742), (850, 762), (800, 766), (760, 745), (690, 700), (650, 640), (630, 545), (540, 510), (515, 470),
    (462, 372), (440, 335), (330, 335), (330, 430), (735, 430),
]
PINES_WEST = [(100, 300), (330, 300), (330, 272), (740, 272), (740, 430), (100, 430)]
PINES_EAST = [(740, 380), (905, 380), (905, 495), (740, 495)]
COTTAGE = [
    (95, 495), (150, 440), (160, 430), (160, 340), (275, 340), (275, 292), (340, 292), (342, 352), (420, 342),
    (445, 372), (462, 372), (515, 470), (540, 510), (630, 545), (650, 640), (690, 700), (760, 745), (800, 766),
    (850, 762), (838, 792), (830, 795), (1105, 793), (1105, 880), (830, 885), (830, 941), (0, 941), (0, 700), (95, 700),
]
PIER = [(830, 795), (950, 770), (970, 770), (1045, 780), (1105, 793), (1105, 870), (1060, 880), (1000, 885), (930, 880),
        (870, 885), (830, 880)]
OAK = [
    (0, 0), (560, 0), (556, 115), (500, 125), (430, 150), (395, 178), (330, 180), (255, 168), (215, 175), (198, 205),
    (195, 255), (170, 300), (168, 350), (150, 430), (95, 470), (95, 700), (0, 700),
]
BANK_LEFT = [(0, 700), (60, 690), (150, 700), (190, 730), (240, 735), (300, 740), (380, 770), (430, 780), (540, 810),
             (610, 850), (640, 900), (660, 941), (0, 941)]
BANK_RIGHT = [(1640, 740), (1672, 740), (1672, 941), (1380, 941), (1380, 900), (1450, 880), (1520, 830), (1580, 790)]
OVERLAY_COLOURS = [(120, 170, 255), (60, 200, 60), (255, 200, 0), (0, 200, 255), (255, 80, 200), (255, 120, 0),
                   (255, 0, 0)]


def polygon(points, size):
    """A boolean mask of the filled polygon."""
    m = Image.new('L', size, 0)
    ImageDraw.Draw(m).polygon([tuple(p) for p in points], fill=255)
    return np.array(m) > 0


def tidy(m, close=2, hole=60, grow=0):
    """Close gaps, fill holes smaller than `hole` px, then grow by `grow` px."""
    if close:
        m = ndi.binary_closing(m, structure=np.ones((3, 3)), iterations=close)
    gaps = ~m
    labels, n = ndi.label(gaps)
    if n:
        for i, size in enumerate(ndi.sum(gaps, labels, range(1, n + 1))):
            if size < hole:
                m |= labels == i + 1
    if grow:
        m = ndi.binary_dilation(m, iterations=grow)
    return m


def segment(rgb):
    """The layer index (0-6) of every pixel."""
    h, w = rgb.shape[:2]
    lum = .3 * rgb[..., 0] + .59 * rgb[..., 1] + .11 * rgb[..., 2]

    def area(points):
        return polygon(points, (w, h))


    mountains = area(MOUNTAIN_RIDGE + MOUNTAIN_FOOT)
    island = area(ISLAND) | tidy(area(CASTLE_BOX) & (lum < 168), 2, 80, 0)
    island = tidy(island, 1, 50)
    sea = area(SEA)
    pines = tidy(area(PINES_WEST) & (lum < 118), 2, 40, 1) | tidy(area(PINES_EAST) & (lum < 110), 2, 40, 1)
    midland = tidy(area(LIGHTHOUSE) | area(CLIFF) | pines, 1, 30)
    cottage = area(COTTAGE) | area(PIER)
    oak_area = area(OAK)
    oak = tidy(oak_area & (lum < 122), 3, 70, 1) & oak_area
    foreground = oak | area(BANK_LEFT) | tidy(area(BANK_RIGHT) & (lum < 112), 2, 40, 1)

    labels = np.zeros((h, w), np.uint8)
    for index, region in ((1, mountains), (3, sea), (2, island), (4, midland), (5, cottage), (6, foreground)):
        labels[region] = index
    return labels


def main():
    ORIGIN.mkdir(parents=True, exist_ok=True)
    rgb = np.array(Image.open(ART_SOURCE / 'scene_clean.png').convert('RGB')).astype(float)
    labels = segment(rgb)
    np.save(ORIGIN / 'labels.npy', labels)
    overlay = rgb * 0.55 + np.array(OVERLAY_COLOURS, float)[labels] * 0.45
    Image.fromarray(overlay.astype('uint8')).save(ORIGIN / 'overlay.png')
    print({i: int((labels == i).sum()) for i in range(7)})


if __name__ == '__main__':
    main()
