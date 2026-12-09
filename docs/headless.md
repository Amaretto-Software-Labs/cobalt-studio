# Headless recording and Enclave

Run a storyboard without opening the editor and collect the editable project, captions and MP4.

The headless command runs your [storyboard](storyboards.md), saves the recording as an editable project, and renders the selected cut in its chosen format. Choose the browser based on where the app runs.

| Target | Browser and command |
| --- | --- |
| App running on your computer or task computer | Use local Chromium. Set `STUDIO_APP_URL` to the app’s loopback origin. |
| [Built digital twin](digital-twin.md) | Use local Chromium. Set `STUDIO_STAGE_DIR` to the folder containing its `index.html`. |
| App exposed through a Cobalt task preview | Run inside the task and pass `--preview-id` to use its [Enclave](https://enclavehq.io) browser. |
| External site already open in the task’s Enclave browser | Pass the same preview ID. The site must be reachable from Enclave. |

## Run a first film locally

From the Studio checkout, install Node.js 26, FFmpeg and ffprobe. Then run:

```sh
npm ci
npx playwright install chromium
npm run --silent headless -- examples/style-title.json artifacts/title-film
```

The example launches Studio as the subject, adds a title and selects its shader. For your own running app, start its server and supply a matching storyboard:

```sh
STUDIO_APP_URL=http://127.0.0.1:3000 npm run --silent headless -- walkthrough.json artifacts/app-film
```

Local capture opens a fresh browser context with the storyboard’s viewport. On Linux, `npx playwright install --with-deps chromium` also installs system dependencies. Set `CHROMIUM_PATH` if you already have Chromium installed.

## Record the browser in a Cobalt task

1. Give the task a Studio checkout with dependencies installed and a storyboard for the target app. The task image must include the [Enclave](https://enclavehq.io) Playwright helper at `/opt/cobaltcode/browser/index.mjs`.
2. For an app running on the task computer, start the app, verify its port, call `register_preview` with that port and confirm the ID with `list_previews`. Open the registered preview at its authenticated URL. For an externally hosted app, open its URL in the selected browser. A laptop’s loopback address is only reachable on that laptop.
3. Set `PREVIEW_ID` in the shell to the selected preview’s ID. Run the command **inside the task**:

```sh
npm run --silent headless -- walkthrough.json artifacts/preview-film --preview-id "$PREVIEW_ID"
```

Studio runs the clips through Playwright on the selected page, using its current sign-in, theme and viewport. The storyboard’s `start` is a route within that app, such as `/settings`. Studio preserves the registered preview prefix on shared hosts. Enclave records the page pixels and measures each clip’s timing. Studio uses that video as the source for camera moves, effects and shader titles.

## Choose what to keep

For a script with imported audio, keep the project’s `audio/` folder beside the storyboard JSON so the renderer can copy the referenced audio files. Use a fresh output directory for each run. Studio renders the first declared presentation by default. Pass its ID with `--cut short`, or `--capture-only` to stop after recording and saving the project. Enclave capture-only needs FFmpeg and ffprobe on the task computer. Final film rendering also uses local Chromium.

On success the command prints one JSON object to stdout. Its paths are absolute:

| JSON field | File |
| --- | --- |
| `project` | Editable `project.json`. Keep the whole project directory so its source media stays with it. |
| `recording` | Source MP4 of the browser actions. |
| `captions` | WebVTT subtitles timed to the recorded clips. |
| `film` | Finished MP4 or WebM using the same compositor as Film in the editor. Present when a cut was rendered. |

Collect the project directory and desired MP4 as task outputs. To continue editing the first example, run `npm start -- --project artifacts/title-film`. See [Save and reopen projects](projects.md) for backups and [Export and share](export.md) for packaging.

---

[All Studio docs](README.md)
