# Save and reopen projects

Keep a complete editable film, reopen a project folder or save a storyboard for another recording.

Studio saves edits to a project folder. Use a separate folder for each film so its takes, cuts, scripts and media stay together.

## Save and reopen the whole edit

Start Studio with the folder you want to open or create:

```sh
npm start -- --project projects/product-tour
```

Studio uses `projects/default/` when you omit `--project`. It saves changes after an 800 ms pause. Choose **File → Save** to write them immediately. To resume, run the same command with the same project folder. When the source app lives outside the project, start Studio with the same [capture target](capture.md) to record another take.

Studio locks the project folder while the server is running. Stop the previous server before opening that folder in a new one. If another tab saves changes, click **Reload project** when prompted to load that version.

Keep a copy of the entire project folder for backups. `project.json` refers to recordings and other media in neighboring folders. To move a project with a bundled copy of Studio, [package it as a ZIP](export.md#share-the-project-as-a-zip). Packaged projects save edits under `project/`.

## Save and load a storyboard

1. Open **File → Load**.
2. Choose **Save to library** to store a script version in this project, or **Download JSON** to share the storyboard or commit it to source control.
3. Choose a saved version from **Script library**, or use **Load JSON** to open a storyboard file. Click **Load to Timeline** to use it with the current capture target.

<picture><source media="(prefers-color-scheme: light)" srcset="media/script-library-light.webp"><img src="media/script-library.webp" alt="Save a script to the library, pick it and load it to the timeline" width="720"></picture><br><sub>Save a script to the library, pick it and load it to the timeline</sub>

**Load JSON** and the library picker put the chosen script in the editor as a draft. **Load to Timeline** applies it. When only editorial settings have changed, Studio reuses the active take. A change to the recorded actions starts a new recording. **Restore script** replaces the draft with the active project’s storyboard.

A storyboard JSON file carries the script and its authored settings. Open the complete project folder to recover the recorded takes, imported media and editable cuts. [Write a storyboard](storyboards.md).

---

[All Studio docs](README.md)
