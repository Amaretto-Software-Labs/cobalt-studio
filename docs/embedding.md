# Embedding Studio

The browser entry point exports `mountStudio(element)`, which returns an unmount function. Set `globalThis.studioHost` before loading the entry point:

```js
globalThis.studioHost = {
  embedded: true,
  capabilities: { localAgent: false },
  fetch: (input, init) => /* return a Response */,
  mediaUrl: path => /* return a browser-readable URL */,
  openProjects: ({ beforeSwitch }) => /* open the host’s project picker */,
  setAccountMount: element => /* render the host account controls into this element */,
  setBeforeLeave: handler => /* keep the editor’s save callback for sign-out */,
};
```

`fetch` handles the editor's `/api/*` requests and audio downloads. It must preserve the response shapes and conflict errors expected by the local host. `mediaUrl` resolves image, video and thumbnail paths synchronously. An authenticated host can preload private assets as object URLs and revoke them after unmounting. Capture video URLs in the project snapshot must likewise be browser-readable. The host owns authentication, persistence, authorization, project selection and asset lifetime. Set `localAgent` to false when the local CLI-backed chat service is unavailable. The default local host uses same-origin fetch, paths and chat.

Return a browser-readable URL in `project.exports[cutId]` when publishing completes. When the user clicks Download, the embedded editor fetches that URL from the active tab so the host’s service worker can authenticate the request. Serve the full file with HTTP 200 and `video/mp4` or `video/webm` matching the presentation format.

Set `capabilities.recording` to false when the host has no recording target. Provide `openRecordingSetup()` to show the host’s setup instructions from Record or the empty Film pane. Existing takes can still play. Set `capabilities.agentHandoff` to false once an external agent connects to hide its setup tab. For capabilities that change while editing, provide `subscribeCapabilities(listener)`, notify listeners after updating the values, and return an unsubscribe function.

Set `capabilities.replayFrames` to true when the host can render the take's recorded UI through `POST /api/replay-frame`. The request contains `captureId`, the current `cut`, and the zero-based output `frame`. Return a PNG and an `X-Studio-Frame-Bounds` header with JSON `{x,y,width,height}` in source CSS pixels. Film uses the source video when the embedded host leaves this capability unset, and the element editor is unavailable.

For frames with elevated elements, return JSON with `data`, `bounds` and `depthLayers`. The base PNG in `data` has the elevated elements removed. Each depth layer carries its `target`, normalized `depth`, source-pixel `bounds` and transparent PNG `data`. Encode all PNG data as base64.

The optional `openProjects` callback adds **File → Projects**, including when project loading fails. The host can keep the editor mounted while its picker is open. Await `beforeSwitch()` before leaving the editor. It saves unsaved edits and returns false if the host should keep the current editor open.

The optional `setAccountMount` callback receives the account controls container beside the theme picker and receives `null` on unmount. The optional `setBeforeLeave` callback receives the same save function as `beforeSwitch` and receives `null` on unmount. Await it before signing out or otherwise leaving the editor.

Build the browser bundle with `npx vite build --config vite.embedding.config.mjs`. Serve the contents of `dist/embedded/` from the same release as the renderer. The entry point is `studio.js`, its stylesheet is `studio.css`, and `sample.json` and `authoring-guide.md` describe a starting project for that release.

A successful main build publishes a `studio-<commit>` GitHub release. The signed manifest pairs the editor archive, authoring skill and digest-pinned Chromium/FFmpeg engine image. Verify its build attestation before consuming it. The standalone app continues to launch with `npm start`.

## Film tools

The host opts in to the following capabilities independently. A missing capability keeps its controls out of an embedded editor. Preserve the editable bindings when saving projects, even if the host only plays their video.

| Capability | Host responsibility |
| --- | --- |
| `frameReview: "playback"` | Make authenticated video URLs readable by canvas. The editor checks saved media and editable layers locally. Set `true` for the local server review routes. |
| `soundDesign: "browser"` | Accept a short stereo 48 kHz PCM WAV on `POST /api/audio/effect`, return its import metadata and expose normalized WAVs to the browser. The browser measures the mix. Set `true` for the local audio import and report routes. |
| `scenes: true` | Handle model upload, inspection, preview and preparation. The [local routes](../scripts/scene-http.mjs) define the payloads. Validate all inputs and choose the provider on the host. |
| `sceneRender` | Supply a device profile with a maximum duration and support `POST /api/scenes/status` and `POST /api/scenes/render` for the [Publish panel](../studio/scene-publish.jsx). Confirm the quote before starting metered work. Propagate aborts, report progress and check ownership and revision before attaching a result. |

[3D editing, playback review and mixing](studio-scenes.md) describes the user controls. Keep the 3D preview separate from any metered render. A portable copy can use video only.

## Editor boundaries

The host supplies project storage, media URLs and long-running jobs. The editor expects progress as a fraction from 0 to 1. Convert provider percentages once at the host boundary. Only the UI formats a percentage.

- `use-presentation.js` owns the current cut, playback and draft previews. `timeline-selection.js` resolves one selection by kind and ID. Inspector components edit that selection through the history API.
- Keep frame evaluation in `composition.mjs` and its film modules so Film and Publish use the same camera, timing and drawing code. A new browser module used in headless export also needs to be served by `scripts/export-cut.mjs`.
- Local authoring routes use `author-media.mjs` and `author-export.mjs`. An accepted export keeps the project write lock through persistence. Reads of job progress stay available while the render runs.

Run `npm test` with the pinned Playwright Chromium to check playback, editing and exported frames. Build the embedded editor with `npx vite build --config vite.embedding.config.mjs`.
