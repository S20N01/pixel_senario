# Lantern Cove

![Lantern Cove preview](lantern-cove.gif)

An interactive pixel-art coastal sunset presented as a 2.5D scene in Three.js. Its seven image layers shift at different depths as you move through the scene. Hover, tap or keyboard-focus the lighthouse, oak, cottage, boat, castle, sun or pier for a short poem. Use the story rail to explore each place, or **Surprise me** to discover one at random.

The preview GIF shows the moving water reflection, lighthouse story interaction and a ripple on the water.

## What moves
- **Depth:** seven cut-out layers (sky, mountains, castle island, sea, lighthouse cliff, cottage, foreground oak) shift at distinct speeds with pointer movement, creating a stronger 2.5D parallax effect with a slow ambient drift.
- **Wind:** oak canopy, pines, island trees, bushes and foreground flowers sway in separate masked areas, so the breeze moves plants while keeping rocks and roofs steady.
- **Water and sky:** the sea ripples with a broken reflection that follows the moving sun, clouds drift, and pixel-style fog rolls over the water.
- **Time of day:** a separate sun disk moves below the horizon, the cove darkens into night, then dawn rises again in a slow loop.
- **Small things:** birds flap, the flag ripples, the boat rocks, the lighthouse beam turns, windows flicker, fireflies drift, smoke rises and pointed leaves tumble through the air.
- **Scene controls:** browse the seven stories, discover one at random, pause or resume animation, and view the scene fullscreen. Reduced-motion preferences start the animation paused.
- **Touch the water:** hotspot markers glow on hover or focus, and clicking open water sends a ripple across the surface.

## Run it
Serve the folder with any static server, for example `python3 -m http.server`, then open `http://localhost:8000`. It will not work from `file://`. Three.js loads from cdnjs (r128). If WebGL is unavailable the page falls back to the flat `scene.png`.

## Files
- `index.html`: page, popups and the Three.js scene
- `layer0-6.png`, `layer0-dynamic.png`, `layer3-dynamic.png`, `mask*.png`, `flower-mask.png`, `layers.json`: depth layers and the wind, flower, water and cloud masks
- `bird0-6.png`, `flag.png`, `boat.png`, `sprites.json`: animated sprites
- `scene.png`: the original artwork; `sun.png` and the dynamic sea/sky plates separate the sunset for animation (`python3 tools/build_sunset_layers.py` regenerates them)
- `tools/`: scripts that trace the layers, export them from `scene_clean.png` and build the clean sunset plates
