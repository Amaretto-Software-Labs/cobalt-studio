# Cobalt Studio

Record a web app, frame the moments you want to show, and export a captioned MP4. The editor runs locally. Its sample scripts operate a second copy of Studio, so you can see exactly how each tutorial was made.

[![The Studio editor showing camera placement, Film preview and the recorded timeline](docs/editor.jpg)](https://github.com/Amaretto-Software-Labs/walkthrough-studio/releases/download/v0.2.0/first-recording.mp4)

## Run locally

Install Git, Node.js 26 (including npm) and FFmpeg with ffprobe on your PATH. Clone the repository to use Studio. Fork it first if you want to push your own changes to GitHub.

```sh
git clone https://github.com/Amaretto-Software-Labs/walkthrough-studio.git
cd walkthrough-studio
npm ci
npx playwright install chromium
npm start
```

Open [Studio on localhost](http://127.0.0.1:4195). On Linux, `npx playwright install --with-deps chromium` also installs Chromium's system libraries.

## Make your first video

Click **Record demo**. Studio opens a temporary copy of the editor, adds a title, types “Opening night,” applies a gradient and plays the result. The recording appears on the timeline. Click **Film** to preview it, then **Export MP4** and **Download MP4**. Exports are silent H.264 video at 24 fps.

| Watch the finished walkthrough | Reproduce it |
| --- | --- |
| [Make your first recording](https://github.com/Amaretto-Software-Labs/walkthrough-studio/releases/download/v0.2.0/first-recording.mp4) | [Storyboard](examples/first-recording.json) |
| [Give a title an animated fill](https://github.com/Amaretto-Software-Labs/walkthrough-studio/releases/download/v0.2.0/style-title.mp4) | [Storyboard](examples/style-title.json) |
| [Trim a title and export an MP4](https://github.com/Amaretto-Software-Labs/walkthrough-studio/releases/download/v0.2.0/timeline-title.mp4) | [Storyboard](examples/timeline-title.json) |

Choose a sample under **Load / save scripts → Script library → Sample scripts**, then **Load to Timeline**. Tutorial and Showcase are two editable cuts of the same recording. Stage shows camera placement and Film shows the exported composition. Use the picture, video, title and subtitle lanes to edit the cut.

Rebuild all three films and their editable projects with `npm run walkthroughs -- artifacts/my-walkthroughs`. Use a fresh output directory for each run.

## Record your own app

Start your app locally, then point Studio at its origin:

```sh
STUDIO_APP_URL=http://127.0.0.1:3000 npm start -- --project projects/my-app
```

Import a storyboard for that app through **Load / save scripts** and click **Load to Timeline**. The storyboard supplies the starting path and the actions to perform. Each recording uses a fresh browser session. Serve assets and APIs from the app's origin, using a local proxy if necessary. For canvas, WebGL or video content, start Studio with `STUDIO_CAPTURE_MODE=video` to capture the displayed pixels. Single-document HTML can use DOM replay for sharp zooms.

To capture a static digital twin, set `STUDIO_STAGE_DIR` to its built directory instead of setting `STUDIO_APP_URL`. With both variables unset, Studio records its own sample workflows. Set `CHROMIUM_PATH` to use an installed Chromium-compatible browser.

### Run in a headless task

An agent can record a storyboard, save an editable project and export its Tutorial or Showcase MP4 in one command. Install Node.js 26, FFmpeg and ffprobe. For local capture or final rendering, install Chromium with Playwright, or point `CHROMIUM_PATH` at an installed browser.

```sh
npm ci
npx playwright install --with-deps chromium
npm run --silent headless -- examples/style-title.json artifacts/title-film --cut showcase
```

This example captures Studio itself. To capture a running app, set `STUDIO_APP_URL` to its loopback origin and supply a storyboard written for that app. For a built digital twin, set `STUDIO_STAGE_DIR` to its directory. Each run needs a fresh output directory. The command prints a JSON object with paths to the project, raw MP4, WebVTT captions and finished film. Reopen the result with `npm start -- --project artifacts/title-film`. Tutorial is the default cut.

**Use an Enclave browser in a Cobalt task.** For an app running on the task computer, start its server, call `register_preview` with its port, and use `list_previews` to obtain the preview ID. Open the app in that preview. The Enclave browser reaches the app through Cobalt’s authenticated preview URL. Its `localhost` belongs to the browser host. An external app can also be the target if the selected browser can open it. Studio’s `--preview-id` connector runs inside a Cobalt task in either case. The same storyboard runs through Playwright on the selected page with its existing sign-in, theme and viewport. Enclave records the pixels and supplies beat timings. Final export runs on the task computer with Studio’s Film renderer.

```sh
npm run --silent headless -- walkthrough.json artifacts/preview-film --preview-id "$PREVIEW_ID" --cut showcase
```

The task image must provide `/opt/cobaltcode/browser/index.mjs` and access to the selected preview. To collect just the editable project and source recording, add `--capture-only`. With Enclave capture this requires FFmpeg and ffprobe but no local Chromium installation.

### Agent skills

- [Capture a running app](.agents/skills/capture-running-app/SKILL.md) connects Studio to an existing app and verifies its recorded interactions.
- [Create a digital twin](.agents/skills/create-digital-twin/SKILL.md) builds a reproducible local replica with synthetic data.
- [Author a storyboard](.agents/skills/author-demo-storyboard/SKILL.md) describes the script format, actions, camera framing, captions and shader titles.

Codex can discover these skills when opened in this repository. Other agents can read the same Markdown files. In **Chat**, choose **Codex** or **Claude Code** above the composer. Install the selected CLI on the machine running Studio, then sign in with `codex login` or `claude auth login`. Claude Code 2.1.330 or newer supports the flags Studio uses. The CLI sends the current storyboard, chat history and authoring guide to its configured model provider. Studio validates revisions, applies them to the timeline and saves the conversation with the script. Recording, editing and export also work on their own.

## Projects and development

Edits autosave in `projects/default/` unless you pass `--project`. Reopen the same directory to continue with its scripts, captures, cuts, media and saved chat. **Save to library** stores a script version in that project. **Download JSON** saves the storyboard. Back up the entire project directory to keep its media and edits. The default `projects/` and `artifacts/` directories are Git-ignored.

```sh
npm run record -- --check examples/style-title.json
npm test
```

Studio uses the [MIT license](LICENSE). The bundled shaders come from [Radiant](https://github.com/pbakaus/radiant) under [MIT](licenses/LICENSE-Radiant.txt). The bundled [Inter font](https://github.com/rsms/inter) uses the [SIL Open Font License](licenses/LICENSE-Inter.txt).

## Share an editable project

Run `npm run package:project -- projects/my-cut my-cut.zip` from the repository root. Recipients can unzip, run `npm ci`, and reopen the saved timeline with `npm start`. Include a static app for re-recording with `--stage path/to/dist`. A custom storyboard catalog can be included with `--library path/to/scripts --default-script intro.json`. The catalog uses the same `samples.json` format as the bundled examples.
