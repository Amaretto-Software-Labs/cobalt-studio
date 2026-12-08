# Titles, captions and shaders

Add titles and captions, and fill them or the backdrop with one of 88 animated shaders, from Chat or the Shader Gallery.

▶ [Watch: Styling a title with an animated shader in Cobalt Studio](https://studio.cobaltcode.ai/films/style-title.mp4)

Studio comes with **Studio Inter** (weights 100–900) and **88 Radiant animated shaders** (60 WebGL, 28 Canvas 2D). Titles, captions and backgrounds look the same in the preview and in a 4K export.

## Titles and captions

Use them together:

- **Titles** (`Titles` lanes) are large text (`68px` bold at 720p) you place anywhere on the timeline: before the recording starts, over it, over video clips or after it ends. They stay on screen when subtitles are off.
- **Captions** (`Subtitles` lane) are small pills at the bottom (`23px` Inter), one per clip. When you move or trim a clip, its caption moves with it.

## Add a title

1. Move the playhead to where the words should appear and click **Add → Title** in the timeline bar. Studio adds a 3-second title on a free `Titles` lane.
2. Select the title to open the **Title** inspector:
   - Write the **Title text** (up to 300 characters, line breaks allowed) and choose **Left**, **Center** or **Right**.
   - Pause and **drag the title in Film** to place it, or focus it and nudge with the `Arrow` keys (`Shift+Arrow` moves 10px).
   - Drag the ends of the clip on the timeline to change when it starts and stops.

<picture><source media="(prefers-color-scheme: light)" srcset="media/add-title-light.webp"><img src="media/add-title.webp" alt="Add → Title, type the text and drag it into place in Film" width="720"></picture><br><sub>Add → Title, type the text and drag it into place in Film</sub>

## Style it in the Shader Gallery

The Shader Gallery applies a preset to the target named in the dialog. Hover over a tile or focus it with the keyboard to preview it, then select the tile to apply it.

<picture><source media="(prefers-color-scheme: light)" srcset="media/title-shader-light.webp"><img src="media/title-shader.webp" alt="Title style opens the Shader Gallery; hover to preview, click to apply" width="720"></picture><br><sub>Title style opens the Shader Gallery; hover to preview, click to apply</sub>

| Target | Where to select the shader |
| --- | --- |
| The lettering of one title | Select the clip in **Titles**, then open **Title style** in the **Title** inspector. |
| One clip’s subtitle | Select its clip in **Subtitles**, enable **Override subtitle style** and open **Subtitle style**. You can also find these controls under **Clip subtitles** in the **Shot** inspector. |
| The current cut’s default subtitles | Select the **Subtitles** lane label and open **Cut subtitle style**. The default applies to each subtitle that uses the cut style. |
| The current cut’s backdrop | Open **Cut settings** with the gear in the Program bar, then choose **Background shader**. The backdrop is visible where the composition exposes it, such as before Picture starts or around a tilted shot. |

A selected video shows placement, trim and fades in its inspector. To change the whole presentation’s background, open **Cut settings** explicitly. The gallery credits [Radiant and Studio’s other open-source projects](libraries.md).

Background shaders draw behind the footage for the cut. For a timed change over footage, such as spotlight, region blur or a callout, use the [Effects track](timeline.md#point-viewers-at-what-matters).

Every title and caption can use:

- **Plain:** a solid colour.
- **Gradient sweep:** a moving highlight between **Fill color** and **Second fill color**.
- **Soft glow:** an outer glow in **Fill color** and **Glow color**.
- **88 Radiant presets:** animated fills inside the letters, such as *Liquid Gold*, *Aurora Veil*, *Chromatic Bloom*, *Fluid Amber*, *Diamond Caustics*, *Navier–Stokes*, *Flow Field*, *Topographic* and *Moiré Interference*.

Click a colour swatch to choose a hue, adjust saturation and brightness, pick a preset or enter a hex colour.

The inspector also controls animation:
- **Intensity (`0–1`):** how strongly the effect covers the base colour.
- **Speed (`0–4×`):** how fast it moves; `0` holds a still frame.
- **Entrance duration (frames):** fade-in from `0` to `240` frames (`24` frames is one second).

## Make an opening title card

1. Open **Cut settings** (the gear) and set **Picture starts at (s)** to `1.0` (24 frames) or `1.2` (28 frames).
2. Choose a **Background shader**, such as *Aurora Veil* or *Chromatic Bloom*, for gentle motion behind the title.
3. Move to `00:00`, click **Add → Title**, drag it to the centre and choose *Liquid Gold* or *Gradient sweep*. Let it run into the first second of Picture so the recording appears under it.

## Edit captions

Click the **Subtitles** lane label to turn subtitles on or off for the current cut and set its **Cut subtitle style**. Click a clip's caption, or use **Clip subtitles** in the Shot inspector, to change its text, or tick **Override subtitle style** to make one step stand out.

<picture><source media="(prefers-color-scheme: light)" srcset="media/subtitles-light.webp"><img src="media/subtitles.webp" alt="Toggle subtitles for the cut, then rewrite one clip's caption" width="720"></picture><br><sub>Toggle subtitles for the cut, then rewrite one clip's caption</sub>

To add your own background or animated text fill, follow [Add a shader to the gallery](add-a-shader.md).

---

[All Studio docs](README.md)
