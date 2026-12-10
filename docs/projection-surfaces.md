# Project a recording onto a surface

A projection surface plays a recording inside the 3D scene. It can span several clips, share footage with another screen, or show a single element from a digital double. **Split** shows the surface in Stage and the finished shot in Film.

## Put a desktop recording in a window

1. Open **Timeline → Add → Video**. Choose an MP4, MOV, or WebM, select **New projection surface**, and insert it. This also works in an empty project.
2. Select its clip on the **Surfaces** lane. In the inspector, give it a name and turn on **Desktop frame** under **Placement**.
3. In Stage, drag the center to move across the surface plane. Use the red and green handles for individual axes, the blue handle for depth, or the rotation ring to turn the panel. The inspector provides numerical position, size, rotation and pivot controls.
4. To include sound, place the playhead at the start of the recording and choose **Add → Audio**. Choose the same original file. Studio extracts the soundtrack into an audio clip with its own trim, volume and fades. One audio clip can serve any number of copies of the picture.

Select an existing video and click **Project on surface** in its inspector. To keep both the original and a magnified view, clear **Hide original video** and crop the new surface to the detail. Both pictures follow the same trim and timeline position. **Hide original video** displays the projection alone while the surface is active.

## Fit a screen to a prop or a room

Choose **Flat** to fit an ordinary monitor. Drag the four corner handles or use **Four-corner adjustment** for precise placement. Work clockwise from the top left. The four corners must form a convex quadrilateral. This works over a still background, including a photograph of a desk.

Choose **Curved** to wrap the texture around an arc. **Wall and floor** bends it across a horizontal seam. Adjust **Curvature** to set the bend. Under **Surface setups**, save a named placement to reuse its geometry, pins, frame and shadow settings in this browser. Applying a setup keeps the receiving surface's content and timing.

## Animate a surface and pull focus

Set its start and duration on the timeline. Move the playhead to the first pose, add a keyframe under **Keyframes**, then repeat at the end of the move and change the transform. A pivot near a panel edge makes it swing like a hinged monitor.

**Frame camera on surface** adjusts the shot framing. **Camera follows surface** keeps the moving subject in view. For a focus pull, enable projection depth of field, add a focus key on the near panel, then advance and add another on the far panel. Give them different depths so the change is visible. **Lighting** sets the shared light position and intensity. Each surface independently casts and receives shadows.

## Lift an element out of a window

Start with a [digital double](digital-twin.md) recorded with named elements. Add one surface with **Captured page** as its source and enable **Desktop frame**. Turn on **Hide original recording** to display the framed copy on its own.

Add a second surface and set **Source type** to **Named element**. Choose a visible element, enable **Breakout** and choose the first surface under **Breakout from**. Set the child’s start to the moment the element should detach. Keyframe its depth or rotation. Studio reveals the underlying app on the parent while the child is in flight. To show a second view of a component while retaining the original, leave Breakout off.

## Cut from Slack to your app

Record the Slack interaction in a demo channel. Keep the request and its reply in the same take so their timing survives the edit. Import that recording as a video surface. To bring a reply closer, project the same timeline video onto a second surface and crop it to the message. Both surfaces will show the reply on the same frame.

Bring the app recording or digital double into view when the user opens the result. For a side-by-side shot, place the two surfaces at different depths and keyframe a focus pull from the Slack message to the result. For a cut within one desktop frame, apply the same saved surface setup to both and line up their ends on the Surfaces lane.

An imported video gives you a full picture or a rectangular crop. To lift a button or message with its own silhouette and reveal the content behind it, use a tagged element from the digital double.

## Save, share and export

Surface edits autosave with the presentation and participate in Undo and Redo. A saved storyboard can describe the same surfaces, media references and focus keys. Package the project to include its media files. The [agent guide](agents.md) covers editing an open project, and the [Publish guide](export.md) covers resolution, aspect and output.
