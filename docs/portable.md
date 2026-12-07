# Open the packaged project

Extract the ZIP into its own directory. Install Node.js 26 and FFmpeg with ffprobe, then run these commands from the extracted directory:

```sh
npm ci
npx playwright install chromium
npm start
```

Open the loopback address printed in the terminal. **Film** previews the selected cut. **Export MP4** renders it and **Download MP4** saves the file. Edits autosave under `project/`.

The archive contains both cuts, the active take, imported media those cuts use, and any saved exports and script library. When the author includes a static capture target and storyboards, **Record demo** uses them locally. Each storyboard lists its actions in a `clips` array. To record an independently running app, provide its loopback origin with `STUDIO_APP_URL` to a package without a bundled stage.
