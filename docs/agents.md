# Work with agents

Edit from the Chat tab with Codex or Claude Code, or let your own coding agent drive Studio with three bundled skills.

▶ [Watch: Editing a film with a coding agent inside Cobalt Studio](https://studio.cobaltcode.ai/films/agent-workflow.mp4)

Your agent writes the storyboard, sets up the recording, adds titles and rewrites captions. You watch the preview and take over in the editor whenever you want to adjust something by hand.

## Chat with Codex or Claude Code

Studio's left panel opens on the **Chat** tab. It runs the `codex` or `claude` CLI you already have installed and signed in, on your own machine, so your app and your credentials stay local.

### Set up

Install the CLI on the machine that runs Studio and sign in once:

```sh
# Codex
codex login

# Claude Code (v2.1.330 or newer)
claude auth login
```

In Studio, choose **Codex** or **Claude Code** from the **Agent** menu on the second line of the message box, then send a message. If Claude reports an expired session, run `claude auth login` as the user running Studio. Click **Retry message** on the failed turn to send it again. Studio keeps any new text in the composer.

<picture><source media="(prefers-color-scheme: light)" srcset="media/agent-menu-light.webp"><img src="media/agent-menu.webp" alt="Choose Codex or Claude Code from the Agent menu" width="720"></picture><br><sub>Choose Codex or Claude Code from the Agent menu</sub>

### What Studio does with your message

Studio sends the CLI your storyboard (including your edits to the current cut), which cut is active (`tutorial` or `showcase`), earlier chat turns, the 88 Radiant shader presets and the storyboard guide. The CLI runs in a read-only sandbox with no tools. Studio checks the JSON it returns, then acts on it:

| You ask for | Studio |
| --- | --- |
| An answer (*"Which clip clicks Ship to 100%?"*) | Replies in Chat and leaves the timeline as it is. |
| **A change to the edit**: titles, captions, the subtitle toggle, shader fills, `backgroundShader` or the opening delay `pictureStartFrame` | Applies it to the current take and adds a step you can undo with `⌘Z`. |
| **A change to the walkthrough**: clicks, typing, viewport, the `start` route or the `ready` check | Saves the previous version under `takes/` and records a new take with Playwright. |

The conversation is saved in the storyboard (`conversation`), and each finished turn is added to the project's script library. Click **Stop** to cancel a request.

## Example prompts

Try these in the **Chat** tab:

- **Opening title:** *"On Showcase, delay Picture by 1 second, add a centered title 'Light studies' at frame 0 for 2 seconds, and give it the Gradient sweep shader."*
- **Follow-up:** *"Keep that title's timing, move it slightly lower, and switch the fill to Aurora Veil."*
- **One caption:** *"Turn on subtitles for Tutorial. On the promote-release clip, change the caption to 'Ship to 100% of production traffic' and leave all other captions alone."*
- **A new step:** *"Before clicking Ship to 100%, click Run smoke check and hold for 800ms so viewers see the check pass."*

## Use the bundled skills from your own agent

Open the `cobalt-studio` repository in Codex, Claude Code or any agent that reads `.agents/skills/`. Three skills cover the whole process:

1. **[capture-running-app](../.agents/skills/capture-running-app/SKILL.md)** connects Studio to your running app, checks accessible roles and names, picks DOM replay or video capture, and checks the take.
2. **[create-digital-twin](../.agents/skills/create-digital-twin/SKILL.md)** builds a [local replica with sample data](digital-twin.md) for repeatable takes.
3. **[author-demo-storyboard](../.agents/skills/author-demo-storyboard/SKILL.md)** teaches the agent the v1 storyboard format, camera zooms, focus regions and the 88 Radiant shader IDs.

When your agent has written a storyboard file, open it in Studio with **File → Load → Load JSON → Load to Timeline**, or record it from the terminal with `npm run record`.

<picture><source media="(prefers-color-scheme: light)" srcset="media/load-json-light.webp"><img src="media/load-json.webp" alt="File → Load → Load JSON → Load to Timeline" width="720"></picture><br><sub>File → Load → Load JSON → Load to Timeline</sub>

## Run a storyboard from a task

An agent can record a storyboard, save an editable project and export its film in one command. Follow the [headless recording guide](headless.md) for local capture or a signed-in preview in [Enclave](https://enclavehq.io).

---

[All Studio docs](README.md)
