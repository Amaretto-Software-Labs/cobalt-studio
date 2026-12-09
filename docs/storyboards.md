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

Studio can apply an entrance or pulse to a specific element in a DOM replay take. Give the node a stable `data-studio-element` ID in your [digital twin](digital-twin.md). Add `data-studio-label` for a readable name in the editor and search. Pick the element in the recorded clip and review it in Film.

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

The map keys are storyboard clip IDs. The target must have been visible in that clip's recorded UI. Use `fade-in`, `slide-up` or `pulse`. Start and duration are relative to the clip at 24 frames per second. Fit the start and duration inside the clip. When discovery reports first and last observed frames, use them to find the target on screen. The sampled interval may contain gaps. Studio applies animations wherever the named element is visible during their interval, so use a frame inside the time when the element is on screen. Video captures and imported video clips use their recorded pixels.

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
