# Libraries and licenses

The open-source projects behind Cobalt Studio’s shaders, recording tools and editor.

## Shaders and fonts

- **Radiant** by Paul Bakaus supplies the 88 animated presets in the Shader Gallery. Studio uses them for backgrounds and for fills inside titles and subtitles. [Radiant source](https://github.com/pbakaus/radiant) · [Bundled MIT license](../licenses/LICENSE-Radiant.txt)
- **Inter** by Rasmus Andersson is the bundled typeface for titles and subtitles. [Inter source](https://github.com/rsms/inter) · [Bundled SIL Open Font License 1.1](../licenses/LICENSE-Inter.txt)

## Recording and export

- **Playwright** drives Chromium through the actions in your storyboard. [Playwright source and Apache 2.0 license](https://github.com/microsoft/playwright)
- **rrweb** captures page changes for recordings that use DOM replay. [rrweb source and MIT license](https://github.com/rrweb-io/rrweb)
- **FFmpeg** and **ffprobe** process media and encode MP4 and WebM exports. Studio runs the tools installed on your machine. FFmpeg licensing depends on the build. [FFmpeg licensing](https://ffmpeg.org/legal.html)

## Editor and project files

- **React** and **React DOM** render the editor. [React source and MIT license](https://github.com/facebook/react)
- **react-colorful** powers the saturation, brightness and hue controls for title, caption and effect colours. [react-colorful source and MIT license](https://github.com/omgovich/react-colorful)
- **Lucide** provides the editor icons. [Lucide ISC license and MIT notice for Feather-derived icons](https://lucide.dev/license)
- **Vite** serves and bundles the editor. [Vite source and MIT license](https://github.com/vitejs/vite)
- **proper-lockfile** locks a project while Studio writes it. [proper-lockfile source and MIT license](https://github.com/moxystudio/node-proper-lockfile)

Cobalt Studio itself is released under the MIT license. [Studio license](../LICENSE)

For a working example of a new preset, see [Add a shader to the gallery](add-a-shader.md).

---

[All Studio docs](README.md)
