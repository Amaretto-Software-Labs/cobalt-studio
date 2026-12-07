---
name: create-digital-twin
description: Build a local, deterministic UI replica for a Walkthrough Studio recording when a product, account, or remote service is unavailable for capture.
---

# Create a digital twin for a walkthrough

Start with the exact interaction and visible result the user wants to show. Use approved screenshots, source or a running reference to establish the screen layout, wording, delays and state transitions. List any behavior you are simulating so viewers can distinguish it from a live service.

Build the twin in the target project's demo folder, outside the Studio editor. Reuse the target's UI components when permitted. Put synthetic fixtures and request handlers at the service boundary. Implement the clickable controls, loading state, validation and result needed for the story. Keep sensitive data and calls to real accounts out of the replica.

Provide a reproducible initial state for a fresh browser session. Keep assets, fonts and API responses local. For a static twin, build a directory containing an index.html and assets. Start the editor with:

```sh
STUDIO_STAGE_DIR=/absolute/path/to/twin/dist npm start -- --project projects/twin
```

Studio serves the directory on an ephemeral loopback port for each take. For a twin with its own server, use the [running-app workflow](../capture-running-app/SKILL.md).

Write the interactions using the [storyboard skill](../author-demo-storyboard/SKILL.md). Record the same journey twice from a clean state, confirm that both runs reach the expected result, and inspect the exported film. Tell the user which screen or behavior was simulated and where the twin, storyboard and MP4 live.
