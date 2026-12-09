# Add a shader to the gallery

Build a canvas preset, register it once, and use it for film backgrounds, titles and captions.

A gallery preset lives in the public Studio editor repository. The example below adds **Tide Bands**, an animated blue gradient. Once registered, the same preset becomes available in the Inspector, to the script agent, and to the headless exporter.

## 1. Draw a frame

Start with a local editor checkout and its dependencies. The [contributor guide](contributing.md) covers forking the repository, installing Chromium and running Studio.

Create `studio/radiant/tide-bands.txt`. Studio reads this file as a self-contained HTML page. It takes the first canvas as the image for each frame. You can draw with Canvas 2D as below, or initialize WebGL and supply your own vertex and fragment shaders.

```html
<!doctype html>
<canvas></canvas>
<script>
  const canvas = document.querySelector('canvas');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const ctx = canvas.getContext('2d');

  function draw(timeMs) {
    const crest = 0.5 + 0.35 * Math.sin(timeMs / 700);
    const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, '#07182e');
    gradient.addColorStop(crest, '#24c7bd');
    gradient.addColorStop(1, '#184b91');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
</script>
```

Queue the first animation frame during page initialization. Studio drives the callback at 24 frames per second, including when you scrub backward or export. Use its timestamp for motion. Keep the program and its resources local so it also runs inside the export renderer. The gallery runs the HTML as code, so review any third-party program you include and retain its license and attribution.

## 2. Register the preset

Append this entry inside the array in `studio/radiant-library.mjs`, adding a comma after the preceding entry.

```js
{ slug: 'tide-bands', name: 'Tide Bands', technique: 'canvas-2d', stateful: false }
```

- **slug** matches the filename without `.txt`. Use a unique combination of lowercase letters, digits and hyphens. Studio derives the saved preset ID, `radiant-tide-bands`, from this value. Keep it stable so existing projects reopen correctly.
- **name** appears in gallery search and in the agent’s list of available shaders. **technique** is searchable too. Use `canvas-2d` or `webgl`.
- **stateful** controls seeking. Use `false` when you can draw any frame from its timestamp alone. Use `true` for particle trails, feedback textures or other simulations that depend on earlier frames. Studio then advances through the intermediate frames and replays the simulation after a backward seek.

## 3. Build the thumbnail and try it

From the editor repository root, run:

```sh
npm run shaders:previews
npm start
```

The first command rebuilds `studio/radiant-previews.webp` in registry order. Commit the image with the program and registry entry so the tile also looks right before hover.

In Studio, open **Cut settings → Film background → Background shader** and search for **Tide Bands**. Hover or keyboard-focus its tile to see it move, then select it. For a text fill, choose **Add → Title** in the Timeline and open **Title style** in the Inspector. Captions use the same gallery in their subtitle style controls. [Titles, captions and shaders](titles.md)

A storyboard can use the preset directly. For example, put this field inside a presentation in `cuts`:

```json
"backgroundShader": { "preset": "radiant-tide-bands", "intensity": 0.8, "speed": 1 }
```

## 4. Check playback and export

Scrub forward and back to the same frame in Film. The gradient should return to the same position. Publish a short MP4 and compare that frame with Film. To run the gallery preview, seek and export checks locally:

```sh
node --test scripts/option-preview.test.mjs
node --test --test-name-pattern='all bundled Radiant|Radiant gallery renders' scripts/author.test.mjs
```

If the tile is missing, check the registry entry and restart the local editor. If hover works but the static tile is wrong, regenerate the thumbnails. If a shader jumps when you scrub, check whether it depends on previous frames and whether it uses Studio’s frame clock. [Publishing](export.md) · [Libraries and licenses](libraries.md)

---

[All Studio docs](README.md)
