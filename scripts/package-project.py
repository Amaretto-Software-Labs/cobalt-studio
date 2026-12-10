# SPDX-License-Identifier: MIT
"""Package an editable Cobalt Studio project and its active media."""
import argparse
import json
import re
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("project", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--stage", type=Path, help="Static capture target to include")
parser.add_argument("--library", type=Path, help="Storyboard library containing samples.json")
parser.add_argument("--default-script", help="Starter JSON filename in that library")
args = parser.parse_args()
if bool(args.library) != bool(args.default_script):
    parser.error("--library and --default-script must be supplied together")
project = json.loads((args.project / "project.json").read_text(encoding="utf-8"))
# Include only the runtime, tests, capture target and scripts. Other private projects
# and old takes in the checkout must stay out of an individual project archive.
files = {}
for directory in ("studio", "scripts", "examples", "licenses", ".agents/skills"):
    for source in (root / directory).rglob("*"):
        if source.is_file() and not any(part.startswith(".") or part == "__pycache__"
                                        for part in source.relative_to(root / directory).parts):
            files[source.relative_to(root)] = source
for name in ("package-lock.json", "LICENSE"):
    files[Path(name)] = root / name
files[Path("docs/portable.md")] = root / "docs/portable.md"
files[Path("README.md")] = root / "docs/portable.md"
if args.stage:
    if not (args.stage / "index.html").is_file():
        parser.error("--stage must contain index.html")
    for source in args.stage.rglob("*"):
        relative = source.relative_to(args.stage)
        if source.is_file() and not any(part.startswith(".") for part in relative.parts):
            files[Path("stage") / relative] = source
if args.library:
    catalog = args.library / "samples.json"
    files[Path("library/samples.json")] = catalog
    for sample in json.loads(catalog.read_text(encoding="utf-8")):
        if not isinstance(sample, str) or not re.fullmatch(r"[a-zA-Z0-9_-]+", sample):
            parser.error("Invalid sample ID")
        name = sample + ".json"
        files[Path("library") / name] = args.library / name
    if not re.fullmatch(r"[a-zA-Z0-9_-]+\.json", args.default_script):
        parser.error("Invalid starter filename")
    files[Path("library/starter.json")] = args.library / args.default_script

files[Path("project/project.json")] = args.project / "project.json"
if (args.project / "script-library.json").is_file():
    files[Path("project/script-library.json")] = args.project / "script-library.json"
# Include media still used by a saved script, even after its timeline clip was removed.
scripts_with_media = [project["storyboard"], project.get("scriptDraft", {})]
library_path = args.project / "script-library.json"
if library_path.is_file():
    scripts_with_media.extend(entry["storyboard"] for entry in json.loads(library_path.read_text(encoding="utf-8")))
media_cuts = list(project["cuts"].values())
for storyboard in scripts_with_media:
    media_cuts.extend(storyboard.get("cuts", {}).values())
for cut in media_cuts:
    for clip in cut.get("audioClips", []):
        asset = clip["asset"]
        if not isinstance(asset, str) or not re.fullmatch(r"[a-f0-9]{64}\.wav", asset):
            parser.error("Invalid imported audio asset.")
        for name in (asset, asset + ".json"):
            relative = Path("audio") / name
            files[Path("project") / relative] = args.project / relative

for cut in media_cuts:
    videos = [shot["video"] for shot in cut.get("shots", []) if "video" in shot]
    videos.extend(clip["video"] for clip in cut.get("pictureVideos", []))
    videos.extend(surface["source"]["video"] for surface in cut.get("projectionSurfaces", [])
                  if "video" in surface["source"])
    videos.extend(clip["video"] for lane in cut.get("videoLanes", []) for clip in lane)
    for video in videos:
        asset = video["asset"]
        if not isinstance(asset, str) or not re.fullmatch(r"[a-f0-9]{64}\.mp4", asset):
            parser.error("Invalid imported video asset.")
        for name in (asset, asset + ".json"):
            relative = Path("videos") / name
            files[Path("project") / relative] = args.project / relative
    image = cut.get("backgroundImage")
    if image is not None:
        if not isinstance(image, str) or not re.fullmatch(r"[a-f0-9]{64}\.(jpg|png|webp)", image):
            parser.error("Invalid film background image.")
        relative = Path("backgrounds") / image
        files[Path("project") / relative] = args.project / relative
capture_id = None
if project.get("capture"):
    capture = project["capture"]
    capture_id = capture.get("id")
    if not isinstance(capture_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", capture_id):
        parser.error("Invalid active capture ID.")
    take = Path("takes") / capture_id
    preview = capture.get("videoUrl")
    if not isinstance(preview, str) or preview not in {f"/media/takes/{capture_id}/demo.mp4", f"/media/takes/{capture_id}/preview.mp4"}:
        parser.error("Invalid active capture video path.")
    if capture.get("uiReplaySha256"):
        files[Path("project") / take / "ui-replay.json.gz"] = args.project / take / "ui-replay.json.gz"
    for name in {"demo.mp4", "manifest.json", "storyboard.json", Path(preview).name}:
        files[Path("project") / take / name] = args.project / take / name
for kind, url in project.get("exports", {}).items():
    if kind not in project["cuts"] or not re.fullmatch(r"[a-z][a-z0-9-]{0,63}", kind) or not isinstance(url, str) or not re.fullmatch(
        rf"/media/exports/{re.escape(capture_id or 'sequence')}/{kind}-[A-Za-z0-9_-]+\.(?:mp4|webm)", url
    ):
        parser.error("Invalid active capture export path.")
    relative = Path(url.removeprefix("/media/"))
    files[Path("project") / relative] = args.project / relative
package = json.loads((root / "package.json").read_text(encoding="utf-8"))
package["scripts"] = {
    "start": "node scripts/portable.mjs studio",
    "record": "node scripts/portable.mjs record",
    "headless": "node scripts/portable.mjs headless",
    "elements": "node scripts/element-edits.mjs",
    "mcp:elements": "node scripts/element-mcp.mjs",
    "test": 'node --test --test-concurrency=1 "scripts/*.test.mjs"',
}

bases = {"project": args.project, "stage": args.stage, "library": args.library}
for dest, source in files.items():
    base = bases.get(dest.parts[0], root)
    if not source.resolve().is_relative_to(base.resolve()) or not source.is_file():
        parser.error(f"Cannot package missing or external file {dest}.")

args.output.parent.mkdir(exist_ok=True, parents=True)
with ZipFile(args.output, "x", ZIP_DEFLATED) as archive:
    for dest, source in sorted(files.items()):
        archive.write(source, dest.as_posix())
    archive.writestr("package.json", json.dumps(package, indent=2) + "\n")
print(args.output.resolve())
