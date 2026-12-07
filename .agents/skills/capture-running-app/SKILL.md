---
name: capture-running-app
description: Record a walkthrough of an existing local web app in Walkthrough Studio. Use when the app can run locally and the user wants its real interactions captured and exported.
---

# Capture a running app

1. Start the target with its own development or preview command. Use a disposable demo account and data appropriate for the video. The storyboard's clicks and form submissions act on this app. A take starts in a new browser context, so a login in the user's browser will not carry over.
2. Get the target's loopback origin and the route where the walkthrough begins. Start Studio separately, for example with `STUDIO_APP_URL=http://127.0.0.1:3000 npm start -- --project projects/my-app`. Set the storyboard's `start` to the route, including any query string. The recorder allows requests to the target origin. If your app uses another API origin, serve it behind the app's local development proxy.
3. Inspect the target's accessible roles and names. Write a v1 storyboard using the [storyboard skill](../author-demo-storyboard/SKILL.md). Assert the visible outcome after the last action. Restore the initial demo data before another take if the app persists writes.
4. For a canvas, WebGL app or video player set `STUDIO_CAPTURE_MODE=video` when launching Studio. For single-document HTML, the default DOM replay can redraw text at export resolution. Choose a viewport large enough for the final crop when using pixel capture.
5. Check the script with `npm run record -- --check walkthrough.json`. In Studio open **Load / save scripts**, import the JSON and click **Load to Timeline**. Or run `STUDIO_APP_URL=http://127.0.0.1:3000 npm run record -- walkthrough.json artifacts/take-1` and start Studio with `--import-take artifacts/take-1 --project projects/cut-1` in a fresh project.
6. Review Film, export MP4 and inspect the actual file. A successful structure check alone does not exercise the app. Keep private captures, DOM replays, scripts and project chat out of public commits.
