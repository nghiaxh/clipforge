# Contributing to ClipForge

Thanks for your interest in improving ClipForge! This guide covers local setup, architecture boundaries, and quality checks.

## Development Setup

```powershell
uv sync --extra dev
uv run clipforge doctor
uv run pytest -q
```

Requirements:

- **Python >= 3.11** and [`uv`](https://docs.astral.sh/uv/)
- **FFmpeg** with `libx264`, `aac`, and `libass` in `PATH` (or `CLIPFORGE_FFMPEG_PATH`) for FFmpeg composition tests and video rendering
- **Blender 5.x** in `PATH` (or `CLIPFORGE_BLENDER_PATH`) for 3D asset previews, beat storyboards, and full renders
- **eSpeak NG** installed on the system if testing real Vietnamese synthesis with `vieneu` (`--tts-mode mock` works without it)

## Project Layout

| Path | Responsibility |
| :--- | :--- |
| `clipforge/cli.py` | Typer CLI commands (`version`, `doctor`, `voices`, `init`, `validate`, `tts`, `preview-assets`, `preview-beats`, `render`) |
| `clipforge/schema.py` | Pydantic v2 Schema v3.0 (`world`, `beats`, `actions`, `overlays`, `sfx`) and cross-beat prop validation |
| `clipforge/pipeline.py` | End-to-end orchestration: TTS -> `timeline.json` -> Blender -> Pillow overlays -> FFmpeg |
| `clipforge/previews.py` | 4-angle asset contact sheets and Shorts safe-zone storyboard preview sheets |
| `clipforge/overlays.py` | Pillow RGBA 2D retention cards and watermark renderer |
| `clipforge/composer.py` | FFmpeg `filter_complex` builder for frames, PNG overlays, `.ass` captions, SFX, and ducked BGM |
| `clipforge/tts/` | `vieneu` SDK adapter, WAV caching, `.srt` and 1-3 word colored `.ass` subtitle generation |
| `clipforge/blender/` | Scripts executed inside Blender's bundled Python (`bpy`, `bmesh`, `mathutils`): styles, animator, scene builder, and procedural `generators/` |
| `projects/` | Starter and reference Shorts projects (`demo.json`, `rice_fish_shorts/`) |
| `tests/` | `pytest` unit and FFmpeg integration tests |

## Architecture Boundaries

- **Isolate Blender imports**: Only modules under `clipforge/blender/` (and per-project `projects/<slug>/assets.py`) may import `bpy`, `bmesh`, or `mathutils`. Host Python communicates with Blender exclusively via serialized JSON (`timeline.json`) and CLI arguments.
- **Deterministic generation**: Any procedural scatter (straw, weeds, rain, trees) must derive randomness from a fixed `seed` so frame output is reproducible.
- **Keep `mock` TTS working offline**: Unit tests and CI run without downloading large TTS weights or requiring GPU/Blender binaries unless explicitly testing local 3D renders.

## Adding a Procedural 3D Prop Generator

1. Implement the geometry builder under `clipforge/blender/generators/` (`terrain.py`, `flora.py`, `props.py`, or `creatures_fx.py`) using real-world meter scale and materials from `generators/materials.py`.
2. Register the new kind in `clipforge/blender/generators/registry.py` and add its literal name to `PropKind` in `clipforge/schema.py`.
3. Inspect the model from 4 angles before using it in a scene:
   ```powershell
   uv run clipforge preview-assets --kinds <new_kind> --output output/test_asset.png
   ```
4. Add or update schema/unit tests under `tests/`.

For one-off topic-specific props, keep the core registry clean and define `BUILDERS` inside `projects/<slug>/assets.py` instead.

## Quality Commands

| Command | Description |
| :--- | :--- |
| `uv run ruff check .` | Lint all Python source and test files |
| `uv run ruff format .` | Format Python code (100-char line length, 4-space indent) |
| `uv run ruff format --check .` | Verify formatting without modifying files (used in CI) |
| `uv run pytest -q` | Run unit and FFmpeg composition tests |
| `uv run clipforge validate <path>` | Validate a `project.json` against Schema v3.0 |

## Pull Requests

- Keep changes focused and follow Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `ci:`, `chore:`).
- Ensure `uv run ruff check .`, `uv run ruff format --check .`, and `uv run pytest -q` pass locally.
- Validate example projects (`projects/demo.json`, `projects/rice_fish_shorts/project.json`) if touching `clipforge/schema.py` or `clipforge/pipeline.py`.
- Update `README.md`, `CHANGELOG.md`, and `docs/` when user-facing behavior or Schema v3.0 fields change.

## Reporting Issues

Use the GitHub issue templates and include:

- ClipForge version (`uv run clipforge version`) or commit SHA
- OS, Python version, Blender version, and FFmpeg version
- Output of `uv run clipforge doctor`
- Minimal `project.json` (and `assets.py` if applicable) reproducing the issue
