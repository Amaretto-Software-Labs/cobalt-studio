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

Studio sends the CLI your storyboard (including your edits to the current cut), which cut is active (`tutorial` or `showcase`), earlier chat turns, the captured named elements in that presentation, the 88 Radiant shader presets and the storyboard guide. The CLI runs in a read-only sandbox with no tools. Studio checks the JSON it returns, then acts on it:

| You ask for | Studio |
| --- | --- |
| An answer (*"Which clip clicks Ship to 100%?"*) | Replies in Chat and leaves the timeline as it is. |
| **A change to the edit**: titles, captions, named element animations, the subtitle toggle, shader fills, `backgroundShader` or the opening delay `pictureStartFrame` | Applies it to the current take and adds a step you can undo with `⌘Z`. |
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

When your agent has written a storyboard file, open it in Studio with **File → Edit script…**, paste its JSON and choose **Apply to timeline**, or record it from the terminal with `npm run record`.


## Edit elements in an open Studio project with MCP

Start local Studio on the project containing your recorded digital double. Register this stdio server with your agent. Replace the checkout path and port with the values for your running editor.

```json
{
  "mcpServers": {
    "studio": {
      "command": "node",
      "args": ["/absolute/path/to/cobalt-studio/scripts/element-mcp.mjs", "http://127.0.0.1:4195"]
    }
  }
}
```

Ask the agent to “slide the second reply into view over 32 frames.” It can call `inspect_clip` to search by label, `preview_frames` to see the candidate at specific clip-local frames, and `apply_edits` with the revision from inspection. Approve edits in your agent client when prompted. Studio applies the batch to the open project. Undo restores the previous settings in each affected presentation.

For a depth edit, ask the agent to “explode the two replies in reading order, hold for a second, then return.” It can send an ordered `targets` list, a normalized `depth`, and clip-local `liftFrames`, `returnFrames` and `durationFrames` with `apply_edits`. Use `preview_frames` at the lift, hold and return to check how the layers move. [Storyboard fields and timing](storyboards.md#animate-a-named-ui-element)

This connection uses the local Studio server. Record the instrumented digital double in DOM mode to include named elements and browser replay data in the take.

## Review a film and apply a batch

The element MCP server also exposes `inspect_film`, `preview_film`, `verify_film` and `apply_film_edits`. Inspect the current revision, then compare the same frames before and after a proposed edit. Keep the same `expectedRevision` through verification and apply. Studio puts the batch in one undo step. A concurrent change requires a fresh inspection. See [the film workflow](studio-scenes.md#check-the-edit) for limits and [the operation schemas](../scripts/film-schema.mjs) for scene, motion, audio and review controls.

## Batch-edit named elements from the terminal

Discover the targets captured in a specific presentation and clip. `--query` searches element IDs and labels.

```sh
npm run --silent elements -- discover projects/demo --cut main --clip read-second-reply --query 'reply 2'
```

Save the requested changes as `patch.json`. An animation with a new ID is added. Reusing an ID updates that animation in the same clip. To remove an animation, supply its ID in `remove`.

```json
[
  {"cut":"main","clip":"read-second-reply","upsert":[
    {"id":"second-reply-entrance","target":"assistant-reply-2","preset":"slide-up","startFrame":8,"durationFrames":32}
  ]}
]
```

Preview the edited composition at a clip-local frame. The project stays untouched during preview. Add `--film` in place of `--frame` to render the full presentation to a fresh folder. Stop the local project server before applying the batch. Set `REVISION` to the value returned by discovery or preview. If Studio reports a newer revision, discover and preview again before saving.

```sh
npm run --silent elements -- preview projects/demo patch.json artifacts/reply-preview --frame 16
npm run --silent elements -- apply projects/demo patch.json --revision "$REVISION"
```

## Run a storyboard from a task

An agent can record a storyboard, save an editable project and export its film in one command. Follow the [headless recording guide](headless.md) for local capture or a signed-in preview in [Enclave](https://enclavehq.io).

## Edit projection surfaces with MCP

Use the same local MCP server described above. Call `inspect_surfaces` with the presentation ID to retrieve available video clips, surface definitions, focus keys, shared light and the current revision. Call `edit_surfaces` with that revision, the presentation ID and complete surface definitions in `upsert`. Keep IDs stable when replacing a surface. Edit an ordinary recording or start with an imported video alone. For a named element, use `inspect_clip` to discover the captured ID first.

An agent can also edit `cuts.<id>.projectionSurfaces` directly in the storyboard. See the [projection guide](projection-surfaces.md) for placement, breakout, timing and focus.

---

[All Studio docs](README.md)
