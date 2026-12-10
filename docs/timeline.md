# Timeline, video and effects

Reorder and trim clips, add video clips with fades, blur or highlight parts of the screen, and set the backdrop.

▶ [Watch: Recording a take and selecting clips on the timeline](https://studio.cobaltcode.ai/films/first-recording.mp4)

The timeline holds the clips your agent recorded, plus any videos, effects and titles you add. Each cut has its own **Undo** (`⌘Z` / `Ctrl+Z`) and **Redo** (`⌘⇧Z` / `Ctrl+Shift+Z`) history.

Each recorded clip shows its last captured frame in the Clips panel and on the timeline. Imported video shows its first included frame, which updates when you trim the start.

Use **+** and **−** in the timeline header to zoom around the playhead. Scroll horizontally to reach nearby clips, or click **Fit** to see the whole presentation. The Effects and Titles lanes appear when you add their first item.

<picture><source media="(prefers-color-scheme: light)" srcset="media/timeline-zoom-light.webp"><img src="media/timeline-zoom.webp" alt="Zoom in, scroll and fit the timeline" width="720"></picture><br><sub>Zoom in, scroll and fit the timeline</sub>

## Edit the Clips lane

Each clip from the storyboard is a numbered clip (`01`, `02`, …) on the **Clips** lane:

- **Select:** click a clip to move the playhead there and open its **Shot** inspector.
- **Trim or extend:** drag the clip's right edge, or focus the edge and press `ArrowLeft` / `ArrowRight` for one frame (`Shift+Arrow` for one second). Extending a clip holds its last frame, which gives a camera move or caption more time.
- **Reorder:** drag a clip left or right, or press `Alt+ArrowLeft` / `Alt+ArrowRight`.

<picture><source media="(prefers-color-scheme: light)" srcset="media/timeline-edit-light.webp"><img src="media/timeline-edit.webp" alt="Select a clip, extend it and drag another clip in front of it" width="720"></picture><br><sub>Select a clip, extend it and drag another clip in front of it</sub>

> **Note:** You can reorder clips and trim them down to one frame (`0.04s`). To split or remove a step, edit the storyboard and record again.

## Add video clips

Choose **Add → Video** in the timeline bar to import `.mp4`, `.mov` or `.webm`. Studio converts clips to silent 24 fps H.264.

1. Drop a file into **Add video** or choose one from disk. Insert it before or after the selected clip, or choose a video lane to overlay it at the playhead. Click **Insert video**.
2. Select the clip to open the **Video clip** inspector:
   - **Placement:** move it between `Clips`, `Video N` lanes or a `New video lane`, and set **Timeline start (s)**.
   - **Trim:** set **Source in (s)** and **Source out (s)**, or drag the clip's edges on the timeline.
   - **Fades:** raise **Fade in (s)** and **Fade out (s)** to dissolve over the lanes below. Higher video lanes draw on top.

<picture><source media="(prefers-color-scheme: light)" srcset="media/add-video-light.webp"><img src="media/add-video.webp" alt="Add → Video, choose a file and insert it after the selected clip" width="720"></picture><br><sub>Add → Video, choose a file and insert it after the selected clip</sub>

## Add music or narration

Place the playhead where the sound should start. Choose **Add → Audio**, select an audio file or a video containing the soundtrack, then click **Insert audio**. Select the clip on the Audio lane to set its start time, trim the source, adjust volume or add fades. Overlapping audio clips play together. Preview mute affects monitoring only. [Publish the mix](export.md).

<picture><source media="(prefers-color-scheme: light)" srcset="media/add-audio-light.webp"><img src="media/add-audio.webp" alt="Add → Audio places the sound at the playhead" width="720"></picture><br><sub>Add → Audio places the sound at the playhead</sub>

## Point viewers at what matters

Select a clip, open **Timed effects** in the Shot inspector, open the effect menu and hover over an option to preview it on a sample shot. Choose the effect and click **Add**. Each effect shows up as a bar on the **Effects** lane that you can trim, snapped to 24 fps frames.

<picture><source media="(prefers-color-scheme: light)" srcset="media/timed-effect-light.webp"><img src="media/timed-effect.webp" alt="Preview effects in the menu, add a Spotlight and fit it to the target" width="720"></picture><br><sub>Preview effects in the menu, add a Spotlight and fit it to the target</sub>

### Region effects
Region effects sit on the recording itself, so they stay on the right element while the camera zooms, pans or tilts. Pause and drag the box in **Film**, or click **Use captured target** to fit it to the clip's control.

1. **Spotlight** dims everything outside the box (**Outside dimming** and **Edge softness**, `0–100%`).
2. **Region blur** blurs the box (**Effect strength**, `0–100%`). Use it to hide API keys, emails or customer names.
3. **Callout** draws a coloured frame with a label above it (**Effect strength**, **Color** and a **Label** of up to 120 characters).

### Background effects
These change the backdrop behind the recording:

4. **Background blur** (`0–100%`)
5. **Background tint** (`0–100%` and **Color**)
6. **Background vignette** (`0–100%`)

## Set the backdrop

Click **Cut settings** (the gear) in the Program bar to set the backdrop for the current cut:

- **Film background:** choose **Solid color**, or **Choose image** to add a PNG, JPEG or WebP up to 16 MiB, scaled to fill the frame. **Restore default background** puts the original back.
- **Background shader:** choose one of the **88 Radiant shaders** and set **Shader intensity** (`0–100%`) and **Shader speed** (`0–4×`, `0` holds it still). It draws over the default backdrop or your image.
- **Opening delay:** set **Picture starts at (s)** to show the backdrop before the recording starts, for an opening title.

<picture><source media="(prefers-color-scheme: light)" srcset="media/cut-settings-shader-light.webp"><img src="media/cut-settings-shader.webp" alt="Cut settings → Background shader → Aurora Veil" width="720"></picture><br><sub>Cut settings → Background shader → Aurora Veil</sub>

---

[All Studio docs](README.md)

See [Projection surfaces](projection-surfaces.md) to place captured UI or imported footage on independent screens.
