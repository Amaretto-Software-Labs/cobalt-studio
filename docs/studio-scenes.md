# Edit a 3D shot, animate a title and check the film

Studio puts 3D shots on video lanes. The clip keeps the GLB, its camera and a playable video together. A projection surface can then show that video on a screen in the film. Titles, graphics, review and sound design work in local Studio without a 3D renderer.

## Connect a local renderer

Install a trusted Cobalt3D provider separately. Start Studio from a shell with the following variables set to absolute paths on the host.

```sh
export STUDIO_SCENE_RENDERER=/path/to/studio/worker.mjs
export STUDIO_SCENE_ENGINE=/path/to/built/engine
npm start -- --project projects/my-film
```

The provider selects Metal or WebAssembly. Set `STUDIO_SCENE_DEVICE=wasm` to select CPU rendering. Set `STUDIO_SCENE_WEBGPU=1` to offer WebGPU for draft stills in supported browsers. Publish keeps using the configured renderer. A host that needs to check resources before starting work can set `STUDIO_COMMAND_GUARD` to an absolute executable that accepts `-- command args...`.

1. Choose **Add** → **Add 3D scene**, or select a video clip and choose **Replace with 3D scene**. Import a self-contained GLB up to 64 MiB with embedded textures. External files and URLs are unsupported. The provider also checks geometry, textures and animation limits.
2. Select an animation or a still pose. Set the source length, the in-frame and the first frame to leave out. Studio counts from zero at 24 fps. Frames 6 through 29 use In 6 and Out 30. A scene can hold up to 1,440 source frames. Shorten **Source length** to reduce the frames in a saved video or a hosted render. Trimming alone preserves the full source for later edits.
3. Set the camera yaw and zoom. Save up to eight named views and compare two at the same frame. Camera keys replace the start and end yaw controls. Model keys move, rotate and scale the model. Tracks accept up to 128 keys in source time. A trim moves the picture and its keys together. **Slip to frame** changes the source position while preserving the timeline position and length.
4. Choose the sampling seed, shutter and publish quality. A higher sample count takes more time. The pond preset requires its matching asset, fixed model placement and an instant shutter.
5. Apply the scene. The editor makes a draft video for playback by default. Choose **Save playback at publish quality** to render all source frames at film size and keep the 3D controls. Changes to trims or saved view names reuse the video. Cancel to leave the last complete video in place. Undo restores the previous clip and its settings.

Local Publish requests full-quality pixels at the film size. A change to a title, an audio track or the clip's position can reuse cached 3D frames. A renderer build change requires reopening the shot and applying it again. The saved video remains playable while the provider is unavailable.

During a local export, **Publish** shows the current 3D frame within the trimmed shot. The percentage in the status bar covers the entire film. **Cancel export** stops the current render, removes the partial output and keeps the previous completed download. Completed scene frames stay cached for the next export.

## Give someone a portable copy

Use a fresh destination for each archive.

```sh
npm run package:project -- projects/my-film editable.zip
npm run package:project -- projects/my-film portable.zip --freeze
```

The first archive includes each referenced GLB and the scene controls. Recipients need a compatible provider to render live scenes. The second renders each scene to a full-quality video in the copy, preserving its trim, titles, ordinary video and mix. It leaves the original timeline editable. Neither archive includes the private provider or the frame cache. **Freeze to video** performs the conversion on one selected clip as an undoable edit. **Use saved video** works when the renderer is unavailable. It keeps the stored playback video at its existing resolution and removes the 3D controls from that clip. Undo restores the scene.

## Animate a title or a benchmark

Add **Benchmark race**. Enter up to eight labels and positive durations in milliseconds. Studio computes each bar and highlights all tied winners. Change the slowdown and start delay to fit the presentation. Keep the units, run conditions and source visible in the subtitle or note. The graphic displays your measurements.

Select a title and open **Motion**. Set position, opacity, easing and path handles at each key. Use a fade, feathered reveal or staggered entrance. The checked-in JavaScript kernel comes from [motion.rime](../scripts/motion.rime). The editor and exporter evaluate it directly at the requested frame. They do not execute code from a project.

## Time the mix

**Tempo and cues** sets the beat origin, tempo, subdivision, named cues and snapping for one presentation. A beat has 960 ticks. Choose **Start at** on a title or effect to follow a beat or cue. Tempo changes resolve positions from the anchor. Frame-based edits keep their times. At 120 BPM one beat is 12 frames or 24,000 audio samples.

Add **Sound effect** to design a click, impact or sweep. Keep the same seed to reproduce the waveform. Use a sample offset for fine alignment at 48 kHz. **Mix and loudness** controls the main, voice, music and effects levels and voice ducking. **Measure mix** reports integrated loudness and true peak before encoding. Recheck the delivered file when a codec or platform has specific limits.

Local Studio uses FFmpeg to measure the mix. An embedded host can use the browser meter on normalized stereo WAV clips. [The Rime meter](../scripts/meter.rime) applies K-weighting, accumulates gated energy and estimates inter-sample peaks at four times the sample rate. Its design follows [ITU-R BS.1770-5](https://www.itu.int/rec/R-REC-BS.1770-5-202311-I/en) and the [FFmpeg resampler](https://ffmpeg.org/ffmpeg-resampler.html). The report describes the mix at 48 kHz. A lossy encode can change its peaks.

## Check the edit

Open **Review film** for frames around the playhead. **Check film** inspects editable bounds at every frame and samples up to 240 composited frames for contrast and abrupt changes. Jump from a finding to the affected frame. Dismiss an intentional warning with a reason or restore it later. The report lists material without inspectable geometry. It cannot infer text or objects baked into video. Sampling can miss changes between probes.

A review marked **Playback video** uses the saved clip for a 3D shot. That clip can be a draft. In local Studio, select **Render 3D at publish quality** to inspect the rendered frames. In an embedded editor, review may use the recording for a UI replay. Check interactive effects in the exported film. The playback review stays in the browser.

Choose **Open frame in new tab** to revisit the selected frame of the saved local presentation. A link such as `#cut=main&frame=12` opens Film at that frame and selects the visible scene or graphic. The link refers to the current project on this computer. Later edits may move the shot. Opening the scene inspector at that position follows the clip trim. **Previous clip** and **Next clip** step between timeline clips and opaque benchmark graphics when the presentation has no recorded take.

For agent access, run `node scripts/element-mcp.mjs http://127.0.0.1:4195` with the loopback origin of the open project. Use `inspect_film` to get the presentation ID, layer IDs and revision. Pass that revision as `expectedRevision` to `preview_film` or `verify_film` with 1 to 16 frame numbers. Include `edits` and `compare: true` to see the saved and proposed films together. Submit the same batch to `apply_film_edits` for one undoable change. If the editor has changed, inspect again and reconcile the edits. [The tool schema](../scripts/film-schema.mjs) lists supported operations.

## Renderer contract for integrators

Studio starts the configured Node module in a private working directory. It supplies only the selected model as `model.glb` and sends one version 1 JSON request on stdin. The adapter returns newline-delimited JSON headers. Each render header is followed immediately by the declared number of bytes, with no trailing separator. Frames arrive in source order. Send diagnostics on stderr. Cancellation closes the stream and stops the process.

- `capabilities` identifies the provider, shared build and device build. `inspect` returns the available animation indices and lengths.
- `render` accepts a validated scene, width, height, samples, depth, start and count. The frame at timeline index F maps to source index `inFrame + F - startFrame`. The output is opaque, top row first, SDR RGBA8 at 24 fps. Each row has exactly four bytes per pixel with no padding. FFmpeg converts the full-range RGB input to 4:2:0 video.
- `program` and `packed` supply optional trusted WebGPU code and per-frame scene data. Only a host can select a provider, its engine directory and a farm policy.

The [fixture provider](../scripts/fixtures/scene-provider.mjs) and [protocol tests](../scripts/scene.test.mjs) run without private code or a GPU. Run `npm test` with the browser installed.

## Rebuild the motion and audio kernels

Studio uses the checked-in JavaScript modules during playback and export. Run `node --test scripts/kernel.test.mjs` to check chart writes, filter history and peak detection with Node.js alone.

After changing [motion.rime](../scripts/motion.rime) or [meter.rime](../scripts/meter.rime), unpack the [Rime 0.20.0 SDK](https://packages.rime-lang.dev/sdk/0.20.0/README.md) for your machine. From the Studio root, point `RIMEC` at its compiler and run both commands.

```sh
export RIMEC="/path/to/rime-0.20.0/rimec"
node scripts/build-motion.mjs
node scripts/check-motion.mjs
```

The second command checks the generated files, chart and meter field positions, and matching results in JavaScript and WebAssembly. On macOS ARM64, Linux ARM64 and Linux x86-64, it also builds the C fixtures with `cc` and compares native results. Commit each changed module with its Rime source.
