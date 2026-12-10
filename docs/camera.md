# Camera and 3D stage

Move the camera by dragging it in the 3D Stage, set exact zoom, pan, tilt and focus, and watch the result in Film.

▶ [Watch: Dragging the camera in the 3D Stage](https://studio.cobaltcode.ai/films/stage-and-craft.mp4)

Studio shows a 3D **Stage** next to the **Film** preview, so you place the camera by dragging it and see the shot as you go.

## Film, Stage and Split views

Switch views in the **Program** bar above the preview:

- **Split** *(default)* shows **Stage** on the left and **Film** on the right, with a divider you can drag.
- **Stage** shows the 3D scene: the recording, the camera and its view, the crop outline and the depth-of-field ring.
- **Film** shows the finished frame. While paused, you can drag titles and draw or resize effect regions here.

<picture><source media="(prefers-color-scheme: light)" srcset="media/split-view-light.webp"><img src="media/split-view.webp" alt="Switch between Film, Stage and Split" width="720"></picture><br><sub>Switch between Film, Stage and Split</sub>

## Look around the Stage

Moving around the Stage changes your view of the scene. The film camera stays where you set it.

- Select **Orbit stage** or **Pan stage** in the Stage toolbar. Drag empty space or focus Stage and press the arrow keys to use that mode. Shift-drag, middle-drag, right-drag and `Shift` with the arrow keys pan in either mode.
- Use **Zoom in stage** and **Zoom out stage**, scroll, pinch or press `+` / `-` to change magnification (`0.5×–2.5×`).
- Choose **Perspective**, **Front**, **Side** or **Overhead** in **Stage angle** to inspect the scene from that viewpoint.
- Click **Reset stage view**, double-click empty space or press `Home` to return to the default view.

<picture><source media="(prefers-color-scheme: light)" srcset="media/stage-navigate-light.webp"><img src="media/stage-navigate.webp" alt="Orbit, pan, zoom, change the angle and reset the Stage view" width="720"></picture><br><sub>Orbit, pan, zoom, change the angle and reset the Stage view</sub>

## Drag the camera

Select a clip on the **Clips** lane to show the camera handles in Stage:

| Handle | Drag | Changes |
| --- | --- | --- |
| **Red X arrow** | Along the width of the recording | **Pan X** (`-100%` to `+100%`) |
| **Green Y arrow** | Along the height of the recording | **Pan Y** (`-100%` to `+100%`) |
| **XY square between the arrows** | In either direction parallel to the recording | **Pan X** and **Pan Y** together, at a fixed camera distance |
| **Blue Z arrow** | Along the arrow to move away from the recording, back along it to move closer | **Zoom** decreases as the camera rises and increases as it descends (`0.65×` to `16.00×`) |
| **Red ring** | Around | **Tilt X**, pitch (`-55°` to `+55°`) |
| **Green ring** | Around | **Tilt Y**, yaw (`-55°` to `+55°`) |
| **Orange centre dot** | Anywhere | **Tilt X** and **Tilt Y** together |

<picture><source media="(prefers-color-scheme: light)" srcset="media/camera-handles-light.webp"><img src="media/camera-handles.webp" alt="Drag the camera handles, then undo and redo the last drag" width="720"></picture><br><sub>Drag the camera handles, then undo and redo the last drag</sub>

## Set exact values in the Shot inspector

Open the **Shot** inspector on the right for exact framing.

<picture><source media="(prefers-color-scheme: light)" srcset="media/shot-inspector-light.webp"><img src="media/shot-inspector.webp" alt="Set zoom and tilt, reset them and center on the clip's target" width="720"></picture><br><sub>Set zoom and tilt, reset them and center on the clip's target</sub>

### Framing
- **Transition duration (`0.00 s` up to the clip's length):** `0` cuts straight to the shot; a higher value eases the camera into it. For a slower move, make the clip longer on the timeline first.
- **Zoom (`0.65×–16.00×`):** With DOM replay, Studio redraws the cropped page at export size, up to 4K, so text stays sharp in close-ups.
- **Pan X / Pan Y (`-100%–100%`)** and **Focus X / Focus Y (`0%–100%`):** where the camera points.
- **Center on target:** points the camera at the element Playwright found for this clip.
- **Reset framing:** returns the shot to flat, default framing.

### Perspective
- **Tilt X (`-55°–55°`)** and **Tilt Y (`-55°–55°`):** tilt the recording in 3D. Flat shots (`0° / 0°`) render in 2D for the sharpest text. Tilted shots in **Showcase** also get screen edges and a floor grid.
- **Reset perspective:** sets both tilts back to `0°`.

### Depth and cursor
- **Depth of field (`0%–100%`):** blurs parts of a tilted shot further from the focus point. Around text, `10%–45%` keeps labels readable.
- **Cursor pulse (`0%–100%`):** strength of the ring drawn at the click point on `click` clips.

Undo a camera drag with `⌘Z` or `Ctrl+Z`. One drag is one edit. Use **Reset framing** or **Reset perspective** to return those controls to their defaults.

---

[All Studio docs](README.md)

See [Projection surfaces](projection-surfaces.md) to place captured UI or imported footage on independent screens.
