# Export and share

Publish an MP4 or WebM up to 4K, keep your project safe, and share the whole editable project as a ZIP.

▶ [Watch: Trimming a title on the timeline and exporting an MP4](https://studio.cobaltcode.ai/films/timeline-title.mp4)

## Publish a presentation

Choose the presentation on the left of the Timeline header, then open the **Publish** tab beside **Inspector**. Choose an **Aspect ratio** (Widescreen, Laptop, Ultrawide, Photo, Classic, Print or Square) and click the rotate button beside it for a portrait frame, then choose the resolution and file format. The resolution picker shows the exact width and height in pixels. Check framing and title placement in **Film**, then export and download the file. Publishing creates a local file you can upload to your chosen destination.

<picture><source media="(prefers-color-scheme: light)" srcset="media/publish-light.webp"><img src="media/publish.webp" alt="Rotate to 9:16, pick 1080 × 1920 and export an MP4" width="720"></picture><br><sub>Rotate to 9:16, pick 1080 × 1920 and export an MP4</sub>

| Where the video will appear | Example settings |
| --- | --- |
| YouTube or a website player | 16:9, 1920 × 1080 |
| YouTube Shorts, TikTok or a phone screen | 9:16, 1080 × 1920 |
| A square or portrait feed | 1:1, 1080 × 1080 or 4:5, 1080 × 1350 |

Choose MP4 for H.264 video and AAC audio, or WebM for VP9 video and Opus audio. The Audio lane supplies the soundtrack. Studio renders 24 frames per second.

The script’s `viewport` controls the browser window during capture. Set each presentation’s output independently in `cuts`. This example captures the app at 1440 × 900 and publishes two versions of the same recording.

```json
{
  "viewport": { "width": 1440, "height": 900 },
  "cuts": {
    "short": { "title": "Launch short", "aspectRatio": "9:16", "outputHeight": 1080, "format": "mp4" },
    "web": { "title": "Website demo", "aspectRatio": "16:9", "outputHeight": 1080, "format": "webm" }
  }
}
```

`outputHeight` sets the shorter output edge to 720, 1080, 1440 or 2160 pixels. Set a mobile capture viewport when you want to show the app’s mobile layout. Use a portrait presentation when you want to frame an existing recording vertically. [Work with presentations](dual-cuts.md) · [Render headlessly](headless.md)

## Check the file

Confirm the codec, size and frame rate with `ffprobe`:

```sh
ffprobe -v error -select_streams v:0 \
  -show_entries stream=codec_name,width,height,avg_frame_rate \
  -of default=noprint_wrappers=1 film.mp4
```

[Save and reopen your project](projects.md) to keep the edit and its source media.

## Share the project as a ZIP

Send teammates a project they can open and edit, or offer it next to a release video, with `npm run package:project`:

```sh
npm run package:project -- projects/launch launch.zip \
  --stage path/to/digital-twin/dist \
  --library path/to/scripts \
  --default-script launch.json
```

The ZIP holds Studio itself, the current take (with `ui-replay.json.gz`), each presentation, its imported video and audio, backgrounds, saved exports, the script library and the agent skills. Add `--stage` to include your [digital twin](digital-twin.md) and `--library` to include your own scripts.

To open it on another machine:

```sh
unzip launch.zip -d launch-project
cd launch-project
npm ci
npx playwright install chromium
npm start
```

[phase-showcase.zip](https://studio.cobaltcode.ai/projects/phase-showcase.zip) is one of these. It has the Phase light-studies app, its recording and both cuts.

## Rebuild the sample walkthroughs

To record the three sample walkthroughs and their projects again from a Studio checkout:

```sh
npm run walkthroughs -- artifacts/my-walkthroughs
```

---

[All Studio docs](README.md)
