"""Write the files the site ships (assets/) from the lossless masters (art/).

- Colour plates become lossy WebP. Their alpha stays lossless, and the colour under transparent pixels is kept
  exact, so texture filtering at plate edges is unchanged.
- Data maps and pixel sprites become lossless WebP and are checked pixel for pixel against their masters.
- The seven bird sprites are packed into one atlas. sprites.json gains "birdAtlas", the top-left of each bird.
- The poster (the first image on screen, and the no-WebGL fallback) is a WebP of the original painting.

Run after changing anything in art/:  python tools/optimize_assets.py
Requires pillow (with WebP support).
"""
import json

from PIL import Image

from paths import ART_MASTERS, ART_SOURCE, ASSETS

PLATE_QUALITY = 90
POSTER_QUALITY = 82
GUTTER = 2  # transparent px around each bird, so linear filtering never samples a neighbour

PLATES = ["layer0-dynamic", "layer1", "layer2", "layer3", "layer3-clean", "layer4", "layer5", "layer6", "boat-layers", "smoke"]
DATA = ["mask0", "mask2", "mask3", "mask4", "mask6", "flower-mask", "sky-open", "lights"]
SPRITES = ["boatman", "flag"]
BIRDS = [f"bird{i}" for i in range(7)]


def kb(path):
    return path.stat().st_size / 1024


def save_lossless(img, name):
    """Save img as lossless WebP and prove it decodes to the same pixels."""
    out = ASSETS / f"{name}.webp"
    img.save(out, "WEBP", lossless=True, quality=100, method=6, exact=True)
    back = Image.open(out)
    if img.mode == "L":  # WebP has no grey mode: it stores R = G = B
        back = back.convert("RGB").getchannel("R")
    assert back.convert(img.mode).tobytes() == img.tobytes(), f"{name}.webp does not decode to its master"
    return out


def save_plate(img, name):
    """Save a colour plate as lossy WebP with lossless alpha, and prove the alpha survived."""
    out = ASSETS / f"{name}.webp"
    img.save(out, "WEBP", quality=PLATE_QUALITY, alpha_quality=100, method=6, exact=True)
    if img.mode == "RGBA":
        assert Image.open(out).convert("RGBA").getchannel("A").tobytes() == img.getchannel("A").tobytes(), (
            f"{name}.webp changed the plate's alpha"
        )
    return out


def bird_atlas(sprites):
    """Pack the birds in one row with a transparent gutter; return the atlas and each bird's top-left."""
    birds = [Image.open(ART_MASTERS / f"{b}.png").convert("RGBA") for b in BIRDS]
    for img, box in zip(birds, sprites["birds"]):
        assert list(img.size) == box[2:4], "a bird master no longer matches its size in sprites.json"
    width = GUTTER + sum(b.width + GUTTER for b in birds)
    height = GUTTER * 2 + max(b.height for b in birds)
    atlas, at, x = Image.new("RGBA", (width, height), (0, 0, 0, 0)), [], GUTTER
    for b in birds:
        atlas.paste(b, (x, GUTTER))
        at.append([x, GUTTER])
        x += b.width + GUTTER
    alpha = atlas.getchannel("A")
    for (ax, ay), b in zip(at, birds):  # every gutter column and row around each bird is fully transparent
        for gx in (ax - 1, ax + b.width):
            assert all(alpha.getpixel((gx, y)) == 0 for y in range(height)), "bird atlas gutter is not clear"
        for gy in (ay - 1, ay + b.height):
            assert all(alpha.getpixel((x, gy)) == 0 for x in range(ax, ax + b.width)), "bird atlas gutter is not clear"
    return atlas, at


def site_layers():
    """layers.json as the site reads it: every file it loads for a layer is named here, as shipped."""
    layers = json.loads((ART_MASTERS / "layers.json").read_text())
    for layer in layers:
        # The sky's plate is the sunset-graded one (build_sunset_layers.py).
        layer["file"] = "layer0-dynamic.webp" if layer["i"] == 0 else f"layer{layer['i']}.webp"
        assert (ASSETS / layer["file"]).exists(), f"layers.json names a missing plate: {layer['file']}"
        if "mask" in layer:  # the masters name their masks as PNG; the site loads the WebP
            layer["mask"] = layer["mask"].removesuffix(".png") + ".webp"
            assert (ASSETS / layer["mask"]).exists(), f"layers.json names a missing mask: {layer['mask']}"
    return layers


def main():
    ASSETS.mkdir(exist_ok=True)
    rows = []  # (shipped file, master bytes)

    for name in PLATES:
        master = ART_MASTERS / f"{name}.png"
        rows.append((save_plate(Image.open(master), name), master.stat().st_size))
    for name in DATA + SPRITES:
        master = ART_MASTERS / f"{name}.png"
        rows.append((save_lossless(Image.open(master), name), master.stat().st_size))

    sprites = json.loads((ART_MASTERS / "sprites.json").read_text())
    atlas, at = bird_atlas(sprites)
    rows.append((save_lossless(atlas, "birds"), sum((ART_MASTERS / f"{b}.png").stat().st_size for b in BIRDS)))
    sprites["birdAtlas"] = at
    for name, data in (("sprites", sprites), ("layers", site_layers())):
        out = ASSETS / f"{name}.json"
        out.write_text(json.dumps(data, separators=(",", ":")) + "\n")
        rows.append((out, (ART_MASTERS / f"{name}.json").stat().st_size))

    poster = ASSETS / "poster.webp"
    Image.open(ART_SOURCE / "scene.png").convert("RGB").save(poster, "WEBP", quality=POSTER_QUALITY, method=6)
    rows.append((poster, (ART_SOURCE / "scene.png").stat().st_size))

    written = {path.name for path, _ in rows}
    for path, before in rows:
        print(f"{path.name:22} {before / 1024:8.0f} KB -> {kb(path):6.0f} KB")
    total_before = sum(before for _, before in rows) / 1024
    total_after = sum(kb(path) for path, _ in rows)
    print(f"{'total':22} {total_before:8.0f} KB -> {total_after:6.0f} KB")
    for stray in sorted(p.name for p in ASSETS.iterdir() if p.name not in written):
        print(f"warning: assets/{stray} is not written by this script")


if __name__ == "__main__":
    main()
