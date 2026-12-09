# Shortcuts and CLI reference

Keyboard shortcuts, command-line flags, environment variables and export formats.

## Keyboard shortcuts

| Where | Shortcut | Action |
| --- | --- | --- |
| Anywhere outside text fields and dialogs | `Space` | Play / Pause |
| Anywhere outside text fields and dialogs | `⌘Z` / `Ctrl+Z` | Undo |
| Anywhere outside text fields and dialogs | `⌘⇧Z` / `Ctrl+Shift+Z` | Redo |
| Stage | `Arrow` keys | Orbit or pan the view, according to the active Stage mode |
| Stage | `Shift + Arrow` | Pan the view in either Stage mode |
| Stage | `+` / `=` / `-` | Zoom the view |
| Stage | `Home` | Reset the view |
| Timeline clip | `Alt + ArrowLeft` / `ArrowRight` | Move the clip |
| Clip edge | `ArrowLeft` / `ArrowRight` (`+Shift`) | Trim or extend by 1 frame (`1s`) |
| Effect edge | `ArrowLeft` / `ArrowRight` (`+Shift`) | Change timing by 1 frame (`1s`) |
| Title clip or its edge | `ArrowLeft` / `ArrowRight` (`+Shift`) | Move or trim by 1 frame (`10` frames) |
| Title in Film | `Arrow` keys (`+Shift`) | Nudge by 1px (`10px`) |
| Effect region in Film | `Arrow` keys (`+Shift`) | Move or resize by 1px (`10px`) |
| Panel, timeline and Split dividers | `Arrow` / `Home` / `End` | Resize by 16px / to min / to max |
| Chat and Clips tabs | `ArrowLeft` / `ArrowRight` | Switch tab |
| Chat message box | `Enter` (`Shift+Enter`) | Send (new line) |

## Environment variables and flags

| Variable or flag | What it sets |
| --- | --- |
| `STUDIO_APP_URL` | Local address of your running app (`http://127.0.0.1:3000`). |
| `STUDIO_STAGE_DIR` | Absolute path to a built [digital twin](digital-twin.md) folder with `index.html`. |
| `STUDIO_CAPTURE_MODE` | `dom` (default for your app and digital twins for sharp close-ups) or `video` (for WebGL, canvas and video). |
| `CHROMIUM_PATH` | Path to a Chrome or Chromium you already have. |
| `--project <dir>` | Project folder for saves, takes, cuts and media (default `projects/default`). |
| `--port <n>` | Port for Studio (default `4195`). |
| `--import-take <dir>` | Starts a new project from a take recorded in the terminal. |
| `--trim-top <px>` | Crops this many pixels off the top of an imported take. |

## Headless command

```sh
npm run --silent headless -- STORYBOARD OUTPUT_DIR [--cut PRESENTATION_ID] [--preview-id ID] [--capture-only]
```

Use a new output directory. Headless rendering uses the first declared presentation, or Main when the script omits presentations. Inside a Cobalt task, `--preview-id` uses the selected [Enclave](https://enclavehq.io) page. `--capture-only` saves the project, raw MP4 and WebVTT captions. A full run also produces the edited film. [Setup and examples](headless.md).

## Formats and limits

1. **Soundtrack:** add narration or music on the Audio lane and set its level and fades in the inspector.
2. **Frame rate and size.** Every timeline runs at 24 fps. Each presentation has its own aspect ratio and output resolution. [Choose a publish format](export.md).
3. **Clips come from the storyboard:** you can reorder, extend or trim clips down to one frame (`0.04s`). To split or remove a step, edit the storyboard and record again.
4. **Pitch and yaw:** the camera tilts on `Tilt X` and `Tilt Y`, one pose per clip, with an eased move or a `0s` cut.
5. **Undo and Redo** cover edits to the current cut, including camera drags, inspector settings, export resolution, backgrounds, titles, subtitles, effects, imported clips and same-take script edits. Each cut keeps its own history for the editing session. Loading a new recording starts a fresh history.
6. **Local addresses for live capture:** `STUDIO_APP_URL` takes `localhost`, `127.0.0.1` or `[::1]`. Local capture loads that origin in a fresh browser context. [Enclave](https://enclavehq.io) capture uses the selected preview page.
7. **Requirements:** Node.js `>= 26`, FFmpeg and `ffprobe` on `PATH`, Chromium for local recording or final rendering, and the `codex` or `claude` (`>= 2.1.330`) CLI for Chat.

---

[All Studio docs](README.md)
