# Open the packaged project

Extract the ZIP into its own directory. Install Node.js 26 and FFmpeg with ffprobe, then run these commands from the extracted directory:

```sh
npm ci
npx playwright install chromium
npm start
```

Open the loopback address printed in the terminal. **Film** previews the selected presentation. **Publish** lets you select the aspect ratio, resolution and format, then export and download the local file. Edits autosave under `project/`.

A live 3D shot includes a model and a playable video. To render the shot again, [connect a compatible Cobalt3D provider](docs/studio-scenes.md). A frozen shot already contains its rendered video. You can edit the other layers and publish a frozen project with the included Studio.

The archive contains the presentations, the active take, their imported video, audio and image assets, and any saved exports and script library. When the author includes a static capture target and storyboards, **Record demo** uses them locally. Each storyboard lists its actions in a `clips` array. To record an independently running app, provide its loopback origin with `STUDIO_APP_URL` to a package without a bundled stage.
