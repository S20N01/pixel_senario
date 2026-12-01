# Lantern Cove

![Lantern Cove preview](lantern-cove.gif)

An interactive pixel-art coastal sunset. Hover (or tap) the lighthouse, oak, cottage, boat, castle, sun or pier for a short poem. Wind moves the trees, leaves, clouds, fog and water; birds fly and the flag waves.

Open `index.html` through any static server, for example `python3 -m http.server`, then visit `http://localhost:8000`. It will not work from `file://` because the canvas needs same-origin images.

## Files
- `index.html`: the page, styles and animation code
- `scene_clean.png`: the artwork with the birds and flag removed
- `scene.png`: the original artwork
- `lantern-cove.gif`: the preview shown above
- `bird0-6.png`, `flag.png`: cut-out sprites
- `boat.png`, `boatpatch.png`: the boat and the clean water behind it
- `build_sprites.py`: regenerates the clean artwork and sprites from `scene.png`
