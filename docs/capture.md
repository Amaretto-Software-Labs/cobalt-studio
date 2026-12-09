# Record your app

Record your web app as it runs locally, or a digital twin of it filled with sample data.

▶ [Watch: Recording a take with Record demo in Cobalt Studio](https://studio.cobaltcode.ai/films/live-and-twin.mp4)

Studio can record any web app you can run locally. Record the app itself, or a **digital twin**: a lightweight copy of it built for recording demos.

## Your app or a digital twin

| | Your app (`STUDIO_APP_URL`) | Digital twin (`STUDIO_STAGE_DIR`) |
| --- | --- | --- |
| **Works well for** | Apps with a quick local dev server and seed scripts | Complex backends, data you can't show, third-party APIs and launch films |
| **Starting state** | You reset your local data between takes | The same starting state on every take |
| **Sign-in and data** | Script a demo login or use a local bypass | Sample data only |
| **Sharing** | Re-recording needs your app running | Ships inside a project `.zip` with `--stage` |

## Record your app

1. Start your app locally with demo data.
2. Point Studio at it on `localhost`, `127.0.0.1` or `[::1]`:

```sh
STUDIO_APP_URL=http://127.0.0.1:3000 npm start -- --project projects/product-tour
```

3. Set `"start"` in your storyboard to the page you want to open on, query string included, for example `"/releases?env=prod"`.
4. Load the storyboard with **File → Edit script…**, paste its JSON and choose **Apply to timeline**.

   <picture><source media="(prefers-color-scheme: light)" srcset="media/load-json-light.webp"><img src="media/load-json.webp" alt="Load a storyboard file onto the timeline" width="720"></picture><br><sub>Load a storyboard file onto the timeline</sub>

### How local capture works

- **Each local take starts with a fresh browser context.** The recorder opens your app without existing session cookies, so add a local demo bypass or script the sign-in at the start of your storyboard.
- **Only your app's origin loads.** Studio blocks third-party requests and service workers while recording, so takes stay fast and repeatable. If your app calls an API on another local port, proxy it through your dev server.

## Record a digital twin

[Build a digital twin](digital-twin.md) with sample data when your workflow relies on production accounts, customer records or services that are hard to reset. Point Studio at the built folder with `STUDIO_STAGE_DIR`.

## DOM replay or video capture

Set the local capture mode with `STUDIO_CAPTURE_MODE`:

- **DOM replay (`dom`)** is the default for `STUDIO_APP_URL` and `STUDIO_STAGE_DIR`. Studio saves a 24 fps preview and a snapshot of the page (`ui-replay.json.gz`) with its fonts, styles and images. On export, Chromium redraws each frame at full output size, up to 4K, so text stays sharp even at 16× zoom. Use it for single-page HTML apps.
- **Video capture (`video`)** is the default for Studio's own demo. Studio records Chromium's pixels at 24 fps. Use it for **WebGL, Canvas, embedded `<video>` or flows that load new pages**:

```sh
STUDIO_CAPTURE_MODE=video STUDIO_APP_URL=http://127.0.0.1:3000 \
  npm start -- --project projects/webgl-demo
```

## Open a take recorded in the terminal

Record from the terminal, then open the take in Studio. Add `--trim-top <px>` to crop a bar off the top:

```sh
STUDIO_STAGE_DIR=/path/to/twin npm run record -- storyboard.json artifacts/take-1
npm start -- --import-take artifacts/take-1 --project projects/my-edit
```

## Record from the terminal

[Run a headless recording](headless.md) to save an editable project and export its film in one command.

---

[All Studio docs](README.md)
