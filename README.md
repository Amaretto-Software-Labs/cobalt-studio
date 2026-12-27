# Cobalt Studio

Record a web app, frame the moments you want to show, and export a captioned MP4. The editor runs locally. Its sample scripts operate a second copy of Studio, so you can see exactly how each tutorial was made.

[![The Studio editor showing camera placement, Film preview and the recorded timeline](docs/editor.jpg)](https://github.com/Amaretto-Software-Labs/cobalt-studio/releases/download/v0.2.0/first-recording.mp4)

## Run locally

Install Git, Node.js 26 (including npm), FFmpeg and ffprobe. To try the sample films, clone Studio and run it locally:

```sh
git clone https://github.com/Amaretto-Software-Labs/cobalt-studio.git
cd cobalt-studio
npm ci
npx playwright install chromium
npm start
```

Open [Studio on localhost](http://127.0.0.1:4195). On Linux, `npx playwright install --with-deps chromium` also installs Chromium's system libraries.

### Keep your scripts and digital twin private

For team films, create an empty **private repository** on GitHub, then use it as the destination for your work. A fork created with GitHub’s **Fork** button inherits Studio’s public visibility. [GitHub’s fork visibility rules](https://docs.github.com/en/pull-requests/reference/forks#visibility-of-forks)

Starting from the clone above, replace `YOUR-ORG/studio-films` with your private repository:

```sh
git remote rename origin upstream
git remote add origin https://github.com/YOUR-ORG/studio-films.git
git push -u origin HEAD:main
```

Keep your storyboard JSON in a tracked folder such as `storyboards/` and your twin’s source under `twin/`. The default project and output directories are ignored by Git. Back up the project directory or package it with its media when you need an editable copy. Fetch editor updates with `git fetch upstream` and merge `upstream/main` on your working branch. Use a separate public fork for editor contributions. [Saving and loading projects](https://studio.cobaltcode.ai/docs/projects/) · [Contributing](CONTRIBUTORS.md)

## Make your first video

Click **Record demo**. Studio opens a temporary copy of the editor, adds a title, types “Opening night,” applies a gradient and plays the result. The recording appears on the timeline. Click **Publish** to preview the film, choose its aspect ratio, resolution and format, and export a local file. Studio exports MP4 or WebM at 24 fps, including a mixed audio track when the presentation has audio clips.

| Watch the finished walkthrough | Reproduce it |
| --- | --- |
| [Make your first recording](https://github.com/Amaretto-Software-Labs/cobalt-studio/releases/download/v0.2.0/first-recording.mp4) | [Storyboard](examples/first-recording.json) |
| [Give a title an animated fill](https://github.com/Amaretto-Software-Labs/cobalt-studio/releases/download/v0.2.0/style-title.mp4) | [Storyboard](examples/style-title.json) |
| [Trim a title and export an MP4](https://github.com/Amaretto-Software-Labs/cobalt-studio/releases/download/v0.2.0/timeline-title.mp4) | [Storyboard](examples/timeline-title.json) |

To try a sample, paste its storyboard JSON into **File → Edit script…** and choose **Apply to timeline**. Presentations share the same recording. Choose a presentation on the left of the Timeline header, or use **Manage presentations** to create, rename, duplicate or delete one. Stage shows camera placement and Film shows the exported composition. Edit the recording on the Clips lane and add video, titles, subtitles or audio to the presentation.

Rebuild all three films and their editable projects with `npm run walkthroughs -- artifacts/my-walkthroughs`. Use a fresh output directory for each run.

## Record your own app

Start your app locally, then point Studio at its origin:

```sh
STUDIO_APP_URL=http://127.0.0.1:3000 npm start -- --project projects/my-app
```

Paste the app’s storyboard JSON into **File → Edit script…** and click **Apply to timeline**. The storyboard supplies the starting path and an ordered `clips` array of actions to perform. Each recording uses a fresh browser session. Serve assets and APIs from the app's origin, using a local proxy if necessary. For canvas, WebGL or video content, start Studio with `STUDIO_CAPTURE_MODE=video` to capture the displayed pixels. Single-document HTML can use DOM replay for sharp zooms.

To capture a static digital twin, set `STUDIO_STAGE_DIR` to its built directory instead of setting `STUDIO_APP_URL`. With both variables unset, Studio records its own sample workflows. Set `CHROMIUM_PATH` to use an installed Chromium-compatible browser. [Create a digital twin](https://studio.cobaltcode.ai/docs/digital-twin/)

### Run in a headless task

An agent can record a storyboard, save an editable project and export a named presentation in one command. Install Node.js 26, FFmpeg and ffprobe. For local capture or final rendering, install Chromium with Playwright, or point `CHROMIUM_PATH` at an installed browser.

```sh
npm ci
npx playwright install --with-deps chromium
npm run --silent headless -- examples/style-title.json artifacts/title-film --cut main
```

This example captures Studio itself. To capture a running app, set `STUDIO_APP_URL` to its loopback origin and supply a storyboard written for that app. For a built digital twin, set `STUDIO_STAGE_DIR` to its directory. Each run needs a fresh output directory. The command prints a JSON object with paths to the project, raw MP4, WebVTT captions and finished film. Reopen the result with `npm start -- --project artifacts/title-film`. Studio exports the first presentation unless you pass its ID with `--cut`. A storyboard without presentation settings starts with Main.

**Capture with [Enclave](https://enclavehq.io/) in a [Cobalt](https://cobaltcode.ai/) task.** For an app running on the task computer, start its server, call `register_preview` with its port, and use `list_previews` to obtain the preview ID. Open the app in that preview. The Enclave browser reaches the app through Cobalt’s authenticated preview URL. Its `localhost` belongs to the browser host. An external app can also be the target if the selected browser can open it. Studio’s `--preview-id` connector runs inside a Cobalt task in either case. The same storyboard runs through Playwright on the selected page with its existing sign-in, theme and viewport. Enclave records the pixels and supplies clip timings. Final export runs on the task computer with Studio’s Film renderer.

```sh
npm run --silent headless -- walkthrough.json artifacts/preview-film --preview-id "$PREVIEW_ID"
```

The task image must provide `/opt/cobaltcode/browser/index.mjs` and access to the selected preview. To collect just the editable project and source recording, add `--capture-only`. Capture-only runs with [Enclave](https://enclavehq.io/) require FFmpeg and ffprobe. Local Chromium is required for final export. [Headless guide](https://studio.cobaltcode.ai/docs/headless/)

### Agent skills

- [Capture a running app](.agents/skills/capture-running-app/SKILL.md) connects Studio to an existing app and verifies its recorded interactions.
- [Create a digital twin](.agents/skills/create-digital-twin/SKILL.md) builds a reproducible local replica with synthetic data.
- [Author a storyboard](.agents/skills/author-demo-storyboard/SKILL.md) describes the script format, actions, camera framing, captions and shader titles.

Codex can discover these skills when opened in this repository. Other agents can read the same Markdown files. In **Chat**, choose **Codex** or **Claude Code** inside the composer. Install the selected CLI on the machine running Studio, then sign in with `codex login` or `claude auth login`. Claude Code 2.1.330 or newer supports the flags Studio uses. The CLI sends the current storyboard, chat history and authoring guide to its configured model provider. Studio validates revisions, applies them to the timeline and saves the conversation with the script. Recording, editing and export also work on their own.

## Projects and development

Edits autosave in `projects/default/` unless you pass `--project`. Reopen the same directory to continue with its scripts, captures, cuts, media and saved chat. Back up the entire project directory to keep its media and edits. The default `projects/` and `artifacts/` directories are Git-ignored.

```sh
npm run record -- --check examples/style-title.json
npm test
```

## Shaders and open-source credits

Studio bundles 88 shaders from Paul Bakaus’s **Radiant** library for title and caption fills and animated backgrounds. Browse the original gallery, inspect the shader sources, or review the bundled license. [Radiant gallery](https://radiant-shaders.com/gallery/all) · [Radiant source](https://github.com/pbakaus/radiant) · [MIT notice](licenses/LICENSE-Radiant.txt)

Studio uses the [MIT license](LICENSE). The bundled Inter font uses the SIL Open Font License. [Inter](https://github.com/rsms/inter) · [Font license](licenses/LICENSE-Inter.txt) · [Open-source libraries used by Studio](https://studio.cobaltcode.ai/docs/libraries/)

To extend the gallery, register a canvas preset and rebuild its thumbnails with `npm run shaders:previews`. [Add a shader to the gallery](https://studio.cobaltcode.ai/docs/add-a-shader/)

## Animate and review a film

[Edit a 3D shot, animate a benchmark and check the mix](docs/studio-scenes.md). Local Studio can review individual frames and apply a batch of agent edits with one Undo. Connect a Cobalt3D provider for live 3D shots. Use `--freeze` to send a copy that plays and exports without that provider.

## Share an editable project

Run `npm run package:project -- projects/my-cut my-cut.zip` from the repository root. Recipients can unzip, run `npm ci`, and reopen the saved timeline with `npm start`. Include a static app for re-recording with `--stage path/to/dist`. A custom storyboard catalog can be included with `--library path/to/scripts --default-script intro.json`. The catalog uses the same `samples.json` format as the bundled examples.

## Contribute

Submit editor, documentation and example changes through a public fork and a pull request. [Contributor guide](CONTRIBUTORS.md)

[Amaretto Software](https://amarettosoftware.com/) · [Cobalt Code](https://cobaltcode.ai/) · [Cobalt Studio documentation](https://studio.cobaltcode.ai/docs/) · [Docs in this repository](docs/README.md)
