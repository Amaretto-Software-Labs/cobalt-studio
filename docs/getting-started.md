# Getting started

Install Studio, record your first walkthrough and export it as an MP4.

▶ [Watch: Phase light studies, recorded and edited in Cobalt Studio](https://studio.cobaltcode.ai/films/hero-launch.mp4)

Cobalt Studio is an open-source video editor that runs on your machine. You describe a walkthrough to Codex or Claude Code, Studio records it in your web app, and you can create named presentations from the same recording. When your UI changes, you record the same storyboard again.

## 1. Install Studio

You need **Git**, **Node.js 26+** and **FFmpeg** (with `ffprobe`) on your `PATH`.

Clone the public repository to run Studio locally. To publish changes to the code or contribute them upstream, [fork the repository and clone your fork](contributing.md). For a copy with private access on GitHub, create an independent private repository and push your local clone into it.

```sh
git clone https://github.com/Amaretto-Software-Labs/cobalt-studio.git
cd cobalt-studio
npm ci
npx playwright install chromium
npm start -- --project projects/first-film
```

Open the address printed in your terminal. The default is **http://127.0.0.1:4195**. On Linux, run `npx playwright install --with-deps chromium` to install Chromium's system libraries as well.

> **Tip:** To use a Chrome or Chromium you already have, set `CHROMIUM_PATH=/path/to/chrome` before `npm start`.

### Push an independent private copy

Create an empty **private** repository on GitHub. From your Studio clone, replace `YOUR-GITHUB-USER` and `YOUR-PRIVATE-REPO` with its owner and name:

```sh
git remote rename origin upstream
git remote add origin https://github.com/YOUR-GITHUB-USER/YOUR-PRIVATE-REPO.git
git push -u origin main
```

Keep your storyboard JSON in a tracked folder such as `storyboards/` and your twin’s source under `twin/`. Studio ignores `projects/` and `artifacts/` by default. Back up the entire project folder to keep its takes and timeline edits. [Save and reopen projects](projects.md).

Your `origin` now points to the private repository. Use `git fetch upstream` to get updates from the public project. GitHub forks of the public editor are public. [GitHub fork visibility](https://docs.github.com/en/pull-requests/reference/forks#visibility-of-forks).

## 2. Get your first take

Pick one of three starting points:

1. **Record the built-in demo.** Click **Record demo** in the top bar. Studio opens a second copy of itself, runs a sample storyboard and puts the take on your timeline.

   <picture><source media="(prefers-color-scheme: light)" srcset="media/record-demo-light.webp"><img src="media/record-demo.webp" alt="Record demo runs the sample storyboard and fills the timeline" width="720"></picture><br><sub>Record demo runs the sample storyboard and fills the timeline</sub>
2. **Open the sample project.** [Download phase-showcase.zip](https://studio.cobaltcode.ai/projects/phase-showcase.zip), unzip it into an empty folder and run `npm ci && npx playwright install chromium && npm start`. It has both cuts, the recording and the Phase light-studies app.
3. **Record your own app.** Start your app locally, then start Studio with `STUDIO_APP_URL`:

```sh
STUDIO_APP_URL=http://127.0.0.1:3000 npm start -- --project projects/my-app
```

## 3. Edit with your agent or by hand

With a take on the timeline:

- **Ask your agent for changes.** Open the **Chat** tab, choose **Codex** or **Claude Code** and describe the edit, for example *"Add a Gradient sweep opening title for 2 seconds and turn on captions for Tutorial."* Title and caption edits apply straight away.

  <picture><source media="(prefers-color-scheme: light)" srcset="media/agent-menu-light.webp"><img src="media/agent-menu.webp" alt="Choose your agent under the message box" width="720"></picture><br><sub>Choose your agent under the message box</sub>
- **Compare the cuts.** In the Phase sample, choose **Tutorial** or **Showcase** in the presentation selector. Tutorial is flat and captioned; Showcase uses 3D angles, depth of field and click pulses.

  <picture><source media="(prefers-color-scheme: light)" srcset="media/presentation-switch-light.webp"><img src="media/presentation-switch.webp" alt="Switch presentations from the Timeline header" width="720"></picture><br><sub>Switch presentations from the Timeline header</sub>
- **Move the camera.** Click **Split** in the Program bar to see the 3D **Stage** next to the **Film** preview. Drag the camera handles in Stage, or set exact values in the **Shot** inspector.

  <picture><source media="(prefers-color-scheme: light)" srcset="media/split-view-light.webp"><img src="media/split-view.webp" alt="Film, Stage and Split in the Program bar" width="720"></picture><br><sub>Film, Stage and Split in the Program bar</sub>
- **Export.** Open **Publish**, choose an aspect ratio, resolution and format, and export the file.

  <picture><source media="(prefers-color-scheme: light)" srcset="media/publish-light.webp"><img src="media/publish.webp" alt="Publish a vertical 1080 × 1920 MP4" width="720"></picture><br><sub>Publish a vertical 1080 × 1920 MP4</sub>

![Cobalt Studio editor showing Stage, Film preview, timeline, and inspector](editor.jpg)

## Choose your editor theme

Open the chevron beside the sun or moon at the far right of the app header to preview the built-in palettes. Choose **System** to follow your device with separate light and dark favorites. To use a Cobalt theme exported as JSON, choose **Import Cobalt theme pack** at the bottom of the picker. Studio remembers the palettes in this browser.

<picture><source media="(prefers-color-scheme: light)" srcset="media/theme-picker-light.webp"><img src="media/theme-picker.webp" alt="Pick a palette from the theme menu" width="720"></picture><br><sub>Pick a palette from the theme menu</sub>

## Next steps

[Save and reopen your project](projects.md), [build a digital twin for repeatable takes](digital-twin.md), or [run a storyboard without opening the editor](headless.md).

---

[All Studio docs](README.md)
