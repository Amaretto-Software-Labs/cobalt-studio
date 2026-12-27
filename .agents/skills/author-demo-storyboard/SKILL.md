---
name: author-demo-storyboard
description: Write or revise Cobalt Studio storyboards, edit scenes, graphics and sound, review films, verify walkthrough actions and record takes when requested.
---

# Author a Demo Studio storyboard

Deliver a JSON file that Studio can open by pasting its contents into **File → Edit script…**. One storyboard records the UI interactions shared by its presentations. A clip can set an opening zoom for its shot. Presentations remain editable in Studio, including tilt, transition duration, cursor pulse and export settings. The storyboard controls what happens on screen, what the captions say, how long each clip holds, and the titles and caption treatments in each cut.

## Choose the recording target

**Studio Cloud (MCP).** Record runs in a hosted Enclave browser. Use the app’s public HTTPS preview or tunnel URL supplied by the user. If the user gives you only `localhost`, `127.0.0.1` or `[::1]`, ask them to expose the app and share the resulting URL before recording. Loopback in Enclave points to the recorder itself. You can still draft clips while waiting for the URL.

For a public app page at `https://preview.example.com/orders`, set the storyboard’s `recordingOrigin` to `"https://preview.example.com"` and `start` to `"/orders"`. With Studio MCP, open the project, edit those fields in `snapshot.storyboard`, and save with `revise_project` using the expected revision. Quote the returned revision with `quote_job` (kind `record`, settings `maxSeconds`). Verify that `recordingHost` matches the intended host and port. Show the quote and wait for confirmation before `start_job`. The recording origin selects the starting site. For an immediate redirect to another sign-in domain, set `ready` to a control on the sign-in page and script the return to the app. Public API and asset hosts can differ from the starting site. The app address belongs in the script. Keep the Studio MCP endpoint in the agent’s connector settings.

**Local Studio.** When running the recorder on the same machine as the app, set `STUDIO_APP_URL` to its local origin. For example, `http://localhost:3000` works when the app listens there.

## Translate the workflow into clips

Identify the starting page, the actions the viewer needs to follow and the visible outcome. Inspect the running app’s accessibility tree at the requested viewport. Local capture starts in a fresh browser context. Managed capture uses the selected Enclave preview, including its current session and viewport. Initialize the starting state on the capture target and select a unique role and accessible name for each action.

Give each clip one action. Follow an action that starts background work with an assertion on the resulting UI. Use the hold to give the viewer time to read a result. For revisions, preserve the IDs of clips that still represent the same steps.

## V1 JSON contract

| Top-level field | Meaning |
| --- | --- |
| `version` | Required integer `1`. |
| `title` | Required nonblank project title. |
| `recordingOrigin` | For Studio Cloud Record, the app’s public HTTPS origin, including any nondefault port. Put the page path and query in `start`. Omit for local capture or projects that only publish existing takes. |
| `start` | Required route relative to the recording target, starting with a single slash. It can include query parameters. |
| `viewport` | Required object with integer `width` and `height`. Both must be even, between 200 and 4096 inclusive. These dimensions determine browser layout during recording. |
| `ready` | Required object with `role` and `name`. Recording starts after this named element is visible. |
| `clips` | Required array of 1–100 clips, executed in order. |
| `cuts` | Optional object keyed by presentation ID. Use `title` to name each presentation in Studio and `cameraStyle: "angled"` for angled framing. The default presentation is Main. |
| `conversation` | Optional Studio chat history. Each completed turn has string fields `instruction` and `reply`. Preserve existing turns when revising an exported script. |
| `theme` | Optional browser color scheme. Use `"light"` or `"dark"` for a themed recording. Defaults to dark. |
| `showActionLabels` | Optional boolean. Defaults to false. Enables recorder action labels in the source video. |

Every clip has an `action`. Place its arguments directly on the clip object.

| Action | Required arguments | What appears on screen |
| --- | --- | --- |
| `click` | `role`, `name` | Clicks the named control. |
| `type` | `role`, `name`, `text` | Clears the input and types the string character by character. |
| `press` | `role`, `name`, `text` | Sends a Playwright key or chord, such as `"Enter"` or `"Shift+Tab"`, to the control. |
| `select` | `role`, `name`, `text` | Selects a native option or opens a combobox and chooses a listbox option. Use the option label or its Studio value. For other custom pickers, click the trigger and then the visible option. |
| `expect` | `role`, `name` | Waits for that named element to become visible. |
| `expectText` | `text` | Waits for an element whose visible text matches the string exactly. |

All role and name fields are nonblank strings. Additional clip fields are optional.

- `id` gives the clip a stable, unique identifier. Use 1–80 ASCII letters, digits, hyphens or underscores, starting with a letter or digit. The default is `beat-1`, `beat-2` and so on.
- `caption` supplies up to 300 characters of subtitle text. An empty string suppresses that clip’s caption. When omitted, Studio uses the target name or the expected text, truncated to 300 characters.
- `captionStyle` styles this clip’s subtitle in every presentation, unless that cut has a style for this clip in `beatCaptionStyles`.
- `hold` is an integer from 0 to 30000 milliseconds after the action, its checks and focus measurement. The default is 500.
- `contains` is a string to check within the same target after the action. If clicking dismisses that target, put the assertion on the newly visible element in a subsequent clip.
- `zoom` sets the initial magnification for this clip in every presentation (0.65–16). Studio centers it on the measured action target or the supplied focus region.
- `focus` identifies the region whose bounds the recorder measures for framing. Supply `role` and `name` and optionally a `selector` for a descendant. This lets a click on a small button frame the dialog it opens.

## Script titles and caption styles

Each presentation may define `title`, `cameraStyle`, `backgroundColor`, `backgroundShader`, `titles`, `captionStyle`, `beatCaptions`, `beatCaptionStyles`, `beatElementAnimations`, `subtitles`, `pictureStartFrame`, `pictureVideos`, `videoLanes`, `projectionSurfaces`, `projectionLight`, `projectionCamera`, `clock`, `audioClips`, `mix`, `dismissals`, `aspectRatio`, `outputHeight` and `format`. Use `backgroundColor` with a six-digit hex value such as `#183047` for a solid fill beneath the footage and background shader. Use `21:9`, `9:21`, `16:9`, `16:10`, `3:2`, `4:3`, `5:4`, `1:1`, `4:5`, `3:4`, `2:3`, `10:16` or `9:16` for the aspect ratio and `mp4` or `webm` for the format. `outputHeight` is the short side in pixels. Subtitles are enabled unless the presentation sets `subtitles` to false. `beatCaptions` maps storyboard clip IDs to subtitle text in that cut. Use an empty string to suppress the caption on a clip. The cut-wide `captionStyle` applies to clips without a style. `beatCaptionStyles` maps storyboard clip IDs to a style for that cut. Use `null` for a clip to inherit the cut style even when the storyboard clip has a shared `captionStyle`. Styles take effect when subtitles are enabled on that cut. Independent titles remain visible when subtitles are off.

Each title has a unique, stable `id` within its cut, `text` of up to 300 characters, a nonnegative integer `startFrame`, a positive integer `durationFrames`, and a zero-based integer `lane`. Start is inclusive and end is exclusive. Use separate lanes when titles overlap. Use `x` and `y` in the range 0–1 to set the center of the text box in the output frame. `align` sets the alignment of the lines to `left`, `center` or `right`. Use a JSON newline escape to force a line break. Every title has a `style`.

Titles use the cut’s 24 fps clock, including over video lanes or after the last picture frame. `pictureStartFrame` can delay the start of the Picture lane by a nonnegative integer number of frames. A title at frame 0 with a duration of 24 frames and Picture starting at frame 24 plays for one second before Picture begins.

Every style object includes these fields.

| Field | Values |
| --- | --- |
| `preset` | `plain`, `gradient`, `glow`, or a Radiant gallery ID such as `radiant-liquid-gold`. |
| `color`, `color2` | Six-digit hex colors. The second color sets the sweep highlight or the glow. |
| `intensity` | Number from 0 to 1. |
| `speed` | Number from 0 to 4, with 0 freezing the animation. |
| `entranceFrames` | Integer from 0 to 240. A one-second fade uses 24. |

Use a Radiant preset as an animated glyph fill on a title or a clip caption. Its intensity blends the gallery palette over the fill color. For a background, set the selected cut’s `backgroundShader` to an object such as `{"preset":"radiant-aurora-veil","intensity":0.65,"speed":0.8}`. Backgrounds use film time and draw over the default backdrop or uploaded image. Titles and captions use time since the text appeared. Speed zero freezes the pattern. Remove `backgroundShader` to restore the underlying image. These edits reuse the existing take.

Use a preset ID from the Studio catalog (`studio/radiant-library.mjs`, or the list included in the Studio agent prompt). The gallery includes both Canvas 2D and WebGL pieces.

This fragment defines a presentation named Showcase with angled framing and a title.

```json
{
  "cuts": {
    "showcase": {
      "title": "Showcase",
      "cameraStyle": "angled",
      "titles": [{
        "id": "opening",
        "text": "Edit a title",
        "startFrame": 0,
        "durationFrames": 48,
        "lane": 0,
        "x": 0.5,
        "y": 0.42,
        "align": "center",
        "style": {
          "preset": "gradient",
          "color": "#b5c5ff",
          "color2": "#5bdcff",
          "intensity": 0.75,
          "speed": 1,
          "entranceFrames": 12
        }
      }]
    }
  }
}
```

For a follow-up such as “make the opening title glow,” find the existing title in the selected cut by its text and timing, reuse its ID, and change its style. Keep its placement and duration unless the user asks to move or trim it. For “make this caption glow,” look up the storyboard clip ID and set its entry in the selected cut’s `beatCaptionStyles`. Set `subtitles` to true when the user asks to show captions on a cut where they are hidden.

For a chat edit, preserve other cuts and existing title IDs. A text-layer edit applies to the current take. Keep action, locator, camera and recording fields intact unless the request calls for changes there.

## Animate a named UI element

Discover targets in the recorded DOM take before editing. Search the user's wording against labels and IDs, scoped to the selected presentation and clip. For “animate the second reply only,” choose its reply bubble and the clip where the reply appears. Preserve the first reply, other shots and presentations. Ask for clarification when the available labels still leave multiple plausible targets.

```sh
npm run --silent elements -- discover projects/demo --cut main --clip read-second-reply --query 'reply 2'
```

When connected to an open local Studio project through MCP, use `inspect_clip` for the scoped catalog, `preview_frames` for before/midpoint/settled samples, and `apply_edits` with the inspected revision to save the batch. Reuse animation IDs on retries. The agent client may ask the user to approve the write.

In a storyboard, add `beatElementAnimations` to the chosen cut. It maps clip IDs to arrays of animations. Each animation has a stable `id`, a captured `target` ID, a flat `preset` (`fade-in`, `slide-up` or `pulse`), a zero-based `startFrame` and a positive `durationFrames`. Frames use the clip’s 24 fps clock. Fit the start and duration inside the clip. When discovery reports first and last observed frames, use them to find the target on screen. The sampled interval may contain gaps. A short animation may start after the action if the element appears during the clip. Review a frame inside its interval.

For `lift` and `explode`, use `targets` in place of `target`. Lift raises one to six captured elements to the same depth. Explode needs two to six targets and places each successive target farther from the screen. Give distinct captured IDs in the requested order. Set `depth` from 0 to 1 for the height or spacing. Use nonnegative integer `liftFrames` and `returnFrames`. The remaining `durationFrames` are the hold. To hold for a second, leave 24 frames after subtracting both transitions. Use a period when the targets are visible together and preview the opening, hold and return. Use `{"id":"separate-replies","preset":"explode","targets":["assistant-reply-1","assistant-reply-2"],"depth":0.8,"startFrame":8,"durationFrames":40,"liftFrames":8,"returnFrames":8}` for a 24-frame hold.

```json
{
  "beatElementAnimations": {
    "read-second-reply": [
      {"id":"second-reply-entrance","target":"assistant-reply-2","preset":"slide-up","startFrame":8,"durationFrames":32}
    ]
  }
}
```

For a local project batch, write a patch with `cut`, `clip` and an `upsert` array of animations. Reuse an existing animation ID to revise it. Use `remove` with animation IDs to delete them. Preview the batch before applying it, then use the preview's `revision` when saving. The project server must be stopped for CLI apply. An edit reuses the recorded take.

```sh
npm run --silent elements -- preview projects/demo patch.json artifacts/reply-preview --frame 16
npm run --silent elements -- apply projects/demo patch.json --revision "$REVISION"
```

## Animate a title or a benchmark

A title can have up to 128 `keys`. Use ascending integer frame numbers relative to the title. Each key sets `frame`, normalized `x`, `y`, `opacity` and the outgoing `curve` (`linear`, `smooth`, `hold` or `spring`). For a curved path, supply `path` with normalized cubic control points `x1`, `y1`, `x2`, `y2`. Optional style fields include `fontSize` (10–240), `weight` (100–900), `scrim`, `entrance` (`fade`, `reveal`, `stagger`) and `feather` (0–180).

This example is one presentation under `cuts`. Its sample data illustrates timing. For a real comparison, use the supplied measurements and describe the test conditions. Set the title duration long enough to show the slowest completion and hold the final values.

```json
{
  "clock": {"version":1,"milliBpm":120000,"originFrame":0,"subdivision":2,"snap":true,
    "cues":[{"id":"race","name":"Start race","tick":960}]},
  "titles": [{
    "id":"timing","text":"Read the file","startFrame":12,"anchor":{"cue":"race"},
    "durationFrames":72,"lane":0,"x":0.5,"y":0.5,"align":"center",
    "style":{"preset":"plain","color":"#aadcfa","color2":"#5bdcff","intensity":0.75,"speed":1,"entranceFrames":0},
    "graphic":{"kind":"benchmark","version":1,"opaque":true,"delay":6,"slowdown":80,
      "subtitle":"Elapsed time at {slowdown}× slowdown","note":"Illustrative timings",
      "rows":[{"label":"A","ms":10},{"label":"B","ms":20}]}
  }],
  "mix":{"main":1,"voice":1,"music":0.8,"effects":1,"duck":0.4,"attackFrames":3,"releaseFrames":6}
}
```

## Edit and review existing media

An editable Cobalt3D shot is a video clip with a `scene` binding. Import a self-contained GLB with **Add 3D scene** first. Preserve its model digest, build, playback video and metadata. The camera and model keys use absolute source frames. `inFrame` is inclusive and `outFrame` is exclusive. A slip changes the source position while preserving placement and duration. Use Studio to regenerate the video after a camera change. Keep host paths, code and credentials out of the storyboard.

For a connected local editor use `inspect_film` to obtain the cut, current revision and IDs. Send `preview_film` or `verify_film` the cut, `expectedRevision`, 1–16 frames and optionally `edits` plus `compare: true`. For a clip with ID `fish`, a camera edit can be `{"type":"scene","id":"fish","camera":{"yawDegrees":10,"endYawDegrees":22},"saveAs":"Orbit"}`. Inspect the edit points and the midpoint. Verification checks editable layout on every frame and samples up to 240 images. Review text baked into video visually. Use `apply_film_edits` with the same revision, cut and edits for a single undo step. On conflict, inspect again. Do not record the app again for an editorial change.

On Studio Cloud check `scene_results` for reusable media. Use `quote_job` with `kind: "render_scene"` for a new render. Show the frame count, device, quality and maximum worker-seconds. Only after the user confirms the quote, call `start_job` with the same job and copy the returned `approval` object into `settings.approval`. Attach the completed media pair before ordinary Publish. Preview and verification must never initiate a metered job.

## Add audio

In Studio, **Add → Audio** places an imported clip at the playhead. Select it to adjust its timeline position, source in and out, volume and fades. Overlapping audio clips mix in Film and the exported MP4. Keep imported audio assets with the project when sharing editable work.

Use **Add → Sound effect** for a seeded click, impact or sweep. Keep each generated WAV with the project. At 48 kHz one video frame spans 2,000 samples. Assign the `main`, `voice`, `music` or `effects` bus, then measure the mix and inspect peaks before delivery. A beat has 960 ticks. Choose a `cue` or a `tick` for a title or audio anchor. Preserve the resolved `startFrame` and audio `sampleOffset` when serializing a cut. At 120 BPM the cue in the example lands on frame 12 and sample 24,000.

## Validate and hand off

Run commands from the Studio folder. For example, with the storyboard saved as `walkthrough.json`, run:

```sh
node scripts/record.mjs --check walkthrough.json
```

This checks structure and prints the clip list. A browser run verifies that the route, controls and expected outcomes actually exist. When recording locally, use a fresh output directory so existing takes and camera edits stay intact. From the Studio folder, run:

```sh
npm run record -- walkthrough.json artifacts/walkthrough-take-1
```

Inspect the take’s `manifest.json` for completed clips and their timings, and `result.png` for the final state. A failed recording reports the clip and saves `failure.png` when the page is available. Correct the locator, precondition or expected result and retry in a fresh directory.

For script-only delivery, give the file path and say which checks ran. **Apply to timeline** applies text layers and named element animations to the current take when the walkthrough matches. A changed walkthrough records a new take and starts fresh cuts.

For a local headless run, capture the storyboard and export its cut with `npm run --silent headless -- walkthrough.json artifacts/film --cut showcase`. In a Cobalt task, add `--preview-id "$PREVIEW_ID"` to use an existing Enclave page. See the [capture skill](../capture-running-app/SKILL.md) for runtime requirements and outputs.

## Author a projection scene

Use `cuts.<id>.projectionSurfaces`. Give each surface a stable `id`, a display `name`, a presentation-relative `startFrame`, positive `durationFrames`, and a `source`. The presentation clock runs at 24 fps. Pick one source:

- `{"type":"capture"}` uses the full recording. `{"type":"crop","crop":{"x":0.1,"y":0.2,"width":0.5,"height":0.4}}` selects a normalized region.
- `{"type":"video","clipId":"existing-id"}` links to an imported picture or video lane clip. Inspect actual IDs and preserve the referenced `pictureVideos` and `videoLanes`. A standalone surface can use `source.video` containing the verified asset, name, frame count, trim and fades of an imported video. Keep its file and metadata under `videos/` beside a headless storyboard.
- `{"type":"element","target":"captured-id"}` isolates a named replay element. Set `breakout:true` and `parentSurfaceId` to a captured-page or cropped-page surface to remove the element from that parent during the child's interval. Ordinary MP4s support crops. Choose the interval when the target exists.

Flat, curved and hinged wall/floor geometry use `surface:"flat"|"curved"|"wall-floor"`. Positions `x,y` and sizes `width,height` are normalized to the output, `z` is measured in frame heights toward camera, and angles are degrees. Pivots are local to the panel. Four ordered `cornerPin` XY pairs start at top left and run clockwise. Defaults center a flat surface. `desktopFrame` draws window chrome. `replaceOriginal` hides the source picture while its projection is active. Each surface can `castShadow` and `receiveShadow`. The cut owns one `projectionLight` with `x,y,z,intensity`.

A surface's numeric `keyframes` use **surface-local** frame numbers, in ascending order. For example, hinge the captured page open over one second:

```json
{"id":"review","name":"Review window","source":{"type":"capture"},"startFrame":48,"durationFrames":96,"desktopFrame":true,"replaceOriginal":true,"pivotX":0,"rotationY":-40,"keyframes":[{"frame":24,"rotationY":0}]}
```

Set `followCamera:true` on the subject that should stay centered. For a focus pull, set cut-level `projectionCamera` to `{"depthOfField":0.8,"focusKeys":[{"frame":48,"surfaceId":"near"},{"frame":72,"surfaceId":"far"}]}`. The focus frames use the **presentation** clock. Each target must be active at its focus key.

Through local MCP, call `inspect_surfaces` then `edit_surfaces` with the returned revision and complete definitions for the surfaces you change. Check the first pose, an overlap, and the last pose in Film. Preserve independent titles, audio, and other surfaces. Imported media plays picture on a surface and sound on the Audio lane.
