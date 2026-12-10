# Build a digital twin

Record a local replica of your app with sample data and a repeatable starting state.

A digital twin reproduces the screens and interactions your walkthrough needs. Use it when the live app depends on customer data, sign-in or services that are hard to reset between takes. Build it in your app’s demo folder and give it a known starting state.

## Build the screens your storyboard needs

1. Write down the walkthrough’s starting screen, actions and final result. Give your agent access to the relevant components, or to approved screenshots and a reference session.
2. Ask your agent to use the bundled [create-digital-twin skill](../.agents/skills/create-digital-twin/SKILL.md). Reuse your app’s components where possible, supply synthetic fixtures for data and model the loading, validation and success states that appear in the film. Serve scripts, fonts and other assets locally.
3. Build the twin to a directory with `index.html` and its assets. Write a [storyboard](storyboards.md) using the accessible roles and labels in the twin.

To animate a particular part of the twin after recording, mark its DOM node with a stable `data-studio-element` and a readable `data-studio-label`. For a conversation, use a unique ID for each reply. A DOM replay take records the named targets visible in each clip and allows you to animate them in Studio. See [Animate a named UI element](storyboards.md#animate-a-named-ui-element).

## Put the shipped skills to work

| Skill | When to use it |
| --- | --- |
| [Create a digital twin](../.agents/skills/create-digital-twin/SKILL.md) | Build the screens, fixtures and interactions for a repeatable scene. |
| [Author a storyboard](../.agents/skills/author-demo-storyboard/SKILL.md) | Turn those interactions into clips with timing, camera framing, captions and titles. |
| [Capture a running app](../.agents/skills/capture-running-app/SKILL.md) | Record a twin that runs its own server, or record the original app when it already has a repeatable demo state. |

For example, ask your agent: “Use the digital-twin and storyboard skills to recreate the upload flow. Start with an empty list, show one upload in progress, then show its completed row. Use a fixture file and record two takes.” See [Work with agents](agents.md) for setup.

## Record the twin

From the Studio checkout, point `STUDIO_STAGE_DIR` to the built folder:

```sh
STUDIO_STAGE_DIR=/absolute/path/to/twin/dist npm start -- --project projects/twin-demo
```

Open **File → Edit script…**, paste the storyboard JSON and click **Apply to timeline**. Studio serves the twin on a local port for each take. If the twin has its own server, use [the running-app workflow](capture.md). For WebGL, canvas or embedded video, set `STUDIO_CAPTURE_MODE=video` before starting Studio.

Run the walkthrough twice from a clean state and check that both takes reach the same result. Play the exported film through and describe any simulated behavior when you share it.

[Record from the command line](headless.md) or [share a ZIP with the twin and its editable project](export.md#share-the-project-as-a-zip). The [Phase sample project](https://studio.cobaltcode.ai/projects/phase-showcase.zip) includes the static app used for its recordings.

---

[All Studio docs](README.md)
