---
name: capture-running-app
description: Record a walkthrough of a running web app or an existing Enclave preview in Cobalt Studio. Use when the app can run locally and the user wants its real interactions captured and exported.
---

# Capture a running app

For a **Studio Cloud** project, follow [Choose the recording target](../author-demo-storyboard/SKILL.md#choose-the-recording-target). Ask for a public preview or HTTPS tunnel URL if the app runs on the user’s localhost. The hosted recorder needs to reach the app from Enclave.

## Record with local Studio

1. Start the target with its own development or preview command. Use a disposable demo account and data appropriate for the video. The storyboard's clicks and form submissions act on this app. Local capture starts in a new browser context, so a login in the user's browser will not carry over.
2. Get the target's loopback origin and the route where the walkthrough begins. Start Studio separately, for example with `STUDIO_APP_URL=http://127.0.0.1:3000 npm start -- --project projects/my-app`. Set the storyboard's `start` to the route, including any query string. The recorder allows requests to the target origin. If your app uses another API origin, serve it behind the app's local development proxy.
3. Inspect the target's accessible roles and names. Write a v1 storyboard using the [storyboard skill](../author-demo-storyboard/SKILL.md). Assert the visible outcome after the last action. Restore the initial demo data before another take if the app persists writes.
4. For a canvas, WebGL app or video player set `STUDIO_CAPTURE_MODE=video` when launching Studio. For single-document HTML, the default DOM replay can redraw text at export resolution. Choose a viewport large enough for the final crop when using pixel capture.
5. Check the script with `npm run record -- --check walkthrough.json`. In Studio open **File → Edit script…**, paste the JSON and click **Apply to timeline**. Or run `STUDIO_APP_URL=http://127.0.0.1:3000 npm run record -- walkthrough.json artifacts/take-1` and start Studio with `--import-take artifacts/take-1 --project projects/cut-1` in a fresh project.
6. Review Film, export MP4 and inspect the actual file. A successful structure check alone does not exercise the app. Keep private captures, DOM replays, scripts and project chat out of public commits.


## Run without opening Studio

Use `npm run --silent headless -- walkthrough.json artifacts/film --cut showcase` to capture a storyboard and render the finished film. Set `STUDIO_APP_URL` for local apps. For a server running on the task computer, register its listening port with `register_preview`, confirm the ID with `list_previews`, and open the preview. For an external app, open its reachable URL in the selected task browser. In either case pass `--preview-id "$PREVIEW_ID"` to use that page, including its current login and viewport. The storyboard start route resolves against the app root, including the preview URL prefix on shared ingress. The managed browser uses pixel capture. The task needs the bundled Enclave Playwright helper.

Read the JSON result from stdout. Save the whole project directory for editing, the `recording` and `captions` for the raw take, and `film` for the final cut. A capture-only result omits `film`. Use a new output directory per recording. `--capture-only` skips the finished film and still produces an editable project. Managed capture-only runs need FFmpeg and ffprobe. Local capture and final film rendering also require Chromium.
