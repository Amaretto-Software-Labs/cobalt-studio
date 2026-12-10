# Write a storyboard

A storyboard is a JSON file that lists where the recording starts, what to click or type, and how long to hold each step.

Studio records from a storyboard file, so your demos live in version control and go through review like code. When your UI changes, run the same storyboard again to get a new take.

## A storyboard, line by line

This is the storyboard that recorded the **Phase** light-studies app in the films on this site:

```json
{
  "version": 1,
  "title": "Phase · Light studies",
  "viewport": { "width": 1440, "height": 810 },
  "start": "/",
  "theme": "dark",
  "ready": { "role": "button", "name": "Helix" },
  "clips": [
    {
      "id": "helix",
      "action": "expect",
      "role": "heading",
      "name": "Helix",
      "caption": "A helix woven from 156 filaments.",
      "hold": 2700
    },
    {
      "id": "fold",
      "action": "click",
      "role": "button",
      "name": "Fold",
      "caption": "Switch to Fold to change the surface.",
      "hold": 2500
    },
    {
      "id": "halo",
      "action": "click",
      "role": "button",
      "name": "Halo",
      "caption": "Halo twists the same filaments into a ring.",
      "hold": 2600
    },
    {
      "id": "return",
      "action": "click",
      "role": "button",
      "name": "Helix",
      "caption": "Return to the first light study.",
      "hold": 1800
    }
  ]
}
```

## Clip actions

Each clip is one Playwright action, found by its accessible **role** and exact **name**. A storyboard has 1–100 clips.

| Action | Required fields | What it does |
| --- | --- | --- |
| `click` | `role`, `name` | Clicks the control and saves its bounds (`target`) and the click point (`point`) for Showcase click pulses. |
| `type` | `role`, `name`, `text` | Clears the field and types one character at a time (`32ms` per key). |
| `press` | `role`, `name`, `text` | Presses a key or chord, such as `"Enter"` or `"Shift+Tab"`. |
| `select` | `role`, `name`, `text` | Chooses a native select option or opens a combobox and chooses its listbox option. Studio menus accept the visible label or the option value. |
| `expect` | `role`, `name` | Waits until that element is visible. |
| `expectText` | `text` | Waits for an element whose visible text matches `text` exactly. |

## Optional fields

- **`id`**: A unique name for the clip (1–80 ASCII characters). Keep IDs the same between revisions so captions and styles stay attached.
- **`caption`**: The subtitle for the clip (up to 300 characters). Set `""` for no caption; leave it out to use the target's name.
- **`hold`**: How long to pause after the action, in milliseconds (`0–30000`, default `500`). Leave enough time to read the result.
- **`zoom`**: Starting zoom for each presentation (`0.65–16`), centred on the target or the `focus` region.
- **`focus`**: `{ "role": "...", "name": "...", "selector": "..." }` frames a different element from the one clicked, such as the dialog a toolbar button opens.
- **`contains`**: Checks that the target contains this text after the action.
- **`theme`**: `"dark"` (default) or `"light"`.
- **`showActionLabels`**: Set `true` to show Playwright's action labels in the raw recording (default `false`).
- **`cuts`**: A map keyed by presentation ID. Set its `title`, `aspectRatio`, `format` and `outputHeight` for [publishing](export.md), plus settings for `titles`, `subtitles`, `captionStyle`, `beatCaptions`, `beatCaptionStyles`, `backgroundShader` and `pictureStartFrame`.

## Animate a named UI element

Studio can apply an entrance, pulse, or depth animation to captured elements in a DOM replay take. Give the node a stable `data-studio-element` ID in your [digital twin](digital-twin.md). Add `data-studio-label` for a readable name in the editor and search. Pick the element in the recorded clip and review it in Film.

Use `beatElementAnimations` on a presentation to define the same edit in JSON. This example adds a slide-up animation to the second reply.

```json
{
  "beatElementAnimations": {
    "read-second-reply": [
      {"id":"second-reply-entrance","target":"assistant-reply-2","preset":"slide-up","startFrame":8,"durationFrames":32}
    ]
  }
}
```

The map keys are storyboard clip IDs. `fade-in`, `slide-up` and `pulse` take a single `target`. Lift and Explode take an ordered `targets` array of distinct IDs from that clip. Use one to six for `lift` or two to six for `explode`. Lift raises the elements together. Explode stacks the first target closest to the screen, then spaces each later target farther out along the screen's normal.

```json
{"id":"separate-replies","preset":"explode","targets":["assistant-reply-1","assistant-reply-2"],"depth":0.8,
 "startFrame":8,"durationFrames":32,"liftFrames":8,"returnFrames":8}
```

All timing is in clip-local frames at 24 fps. This example spends eight frames lifting, holds for sixteen frames and returns over eight frames. `durationFrames - liftFrames - returnFrames` gives the hold. A zero lift or return makes that edge immediate. Use a `depth` between 0 and 1. It controls Lift height or the gap between Explode layers.

Fit the animation inside the clip. When discovery reports first and last observed frames, choose a time when the intended targets are visible together. The sampled interval may contain gaps, so preview the lift, hold and return. Video captures and imported video clips use their recorded pixels.

## Check, record and fix

Check the file before opening a browser:

```sh
npm run record -- --check light-studies.json
```

Record into a new folder. Studio keeps existing takes as they are:

```sh
STUDIO_STAGE_DIR=/path/to/phase STUDIO_CAPTURE_MODE=video npm run record -- light-studies.json artifacts/take-1
```

`manifest.json` holds each clip's timing and target bounds, and `result.png` shows the last frame. If a clip fails, Studio names it and saves `failure.png`, so you or your agent can see the screen and fix the locator.

## Manage storyboards in Studio

Choose **File → Edit script…** to edit the current project’s JSON and **Apply to timeline** to use it. If you only changed titles, captions, shaders or named element animations in `cuts`, **Apply to timeline** updates the current take straight away.

---

[All Studio docs](README.md)
