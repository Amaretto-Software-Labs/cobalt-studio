# Save and reopen projects

Keep a complete editable film, reopen a project folder or save a storyboard for another recording.

Studio saves edits to a project folder. Use a separate folder for each film so its takes, cuts, scripts and media stay together.

## Save and reopen the whole edit

Start Studio with the folder you want to open or create:

```sh
npm start -- --project projects/product-tour
```

Studio uses `projects/default/` when you omit `--project`. It saves changes after an 800 ms pause. Choose **File → Save now** to write them immediately. To resume, run the same command with the same project folder. When the source app lives outside the project, start Studio with the same [capture target](capture.md) to record another take.

Studio locks the project folder while the server is running. Stop the previous server before opening that folder in a new one. If another tab saves changes, click **Reload project** when prompted to load that version.

Keep a copy of the entire project folder for backups. `project.json` refers to recordings and other media in neighboring folders. To move a project with a bundled copy of Studio, [package it as a ZIP](export.md#share-the-project-as-a-zip). Packaged projects save edits under `project/`.

## Save and load a storyboard

Choose **File → Edit script…** to edit the storyboard or paste JSON from a file. Studio autosaves the draft. Choose **Apply to timeline** to use it. When only editorial settings have changed, Studio reuses the active take. A change to the recorded actions starts a new recording. **Restore script** replaces the draft with the active project’s storyboard.

A storyboard JSON file carries the script and its authored settings. Open the complete project folder to recover the recorded takes, imported media and editable cuts. [Write a storyboard](storyboards.md).

---

[All Studio docs](README.md)
