# Lantern Cove

![Lantern Cove preview](lantern-cove.gif)

An interactive pixel-art coastal sunset built as a layered 3D scene in Three.js. Hover, tap or keyboard-focus the lighthouse, oak, cottage, boat, castle, sun or pier for a short poem. Use **Surprise me** to discover a story, pause the scene, or view it fullscreen.

The preview GIF above shows an earlier flat version. The current version has depth layers with mouse parallax.

## What moves
- **Depth:** seven cut-out layers (sky, mountains, castle island, sea, lighthouse cliff, cottage, foreground oak) shift at different speeds with the mouse, and drift slowly on their own.
- **Wind:** oak canopy, pines, island trees and bushes bend in gusts, driven by masks so rocks and roofs stay still.
- **Water and sky:** the sea ripples with sun sparkles, clouds drift, pixel-style fog rolls over the water.
- **Small things:** birds flap, the flag ripples, the boat rocks, the lighthouse beam turns, windows flicker, fireflies drift, smoke rises and leaves blow by.
- **Scene controls:** discover a random story, pause or resume animation, and view the scene fullscreen. Reduced-motion preferences start the animation paused.

## Run it
Serve the folder with any static server, for example `python3 -m http.server`, then open `http://localhost:8000`. It will not work from `file://`. Three.js loads from cdnjs (r128). If WebGL is unavailable the page falls back to the flat `scene.png`.

## Files
- `index.html`: page, popups and the Three.js scene
- `layer0-6.png`, `mask*.png`, `layers.json`: depth layers and the wind, water and cloud masks
- `bird0-6.png`, `flag.png`, `boat.png`, `sprites.json`: animated sprites
- `scene.png`: the original artwork (also the fallback)
- `tools/`: scripts that trace the layers and export them from `scene_clean.png`
