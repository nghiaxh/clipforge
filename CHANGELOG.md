# Changelog

All notable changes to ClipForge are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-26

First public release of the Python + Blender + VieNeu-TTS engine.

### Added

- **Python + Blender 5.x + VieNeu-TTS Engine**: Rebuilt ClipForge as an agent-first Python 3.11+ package managed with `uv` (`pyproject.toml`, `uv.lock`) and Typer CLI (`version`, `doctor`, `voices`, `init`, `validate`, `tts`, `preview-assets`, `preview-beats`, `render`).
- **Stateful Shorts Schema v3.0 (`clipforge/schema.py`)**: Persistent 3D `world` + sequential `beats` model with cross-beat prop lifecycle validation, camera presets (`isometric`, `wide`, `closeup`, `side_cutaway`, `top_down`, `low_angle`, `custom`) with `cut`/`move` transitions, environment lighting (`day`, `sunset`, `night`, `rain`), and stateful actions (`spawn`, `move`, `morph`, `cutaway`, `spin`, `hide`).
- **Procedural Blender 3D Asset Library (`clipforge/blender/`)**:
  - Two stylized rendering styles (`cozy_stylized` and `toon_outline` with Freestyle ink outlines) and procedural node-based materials (`wood`, `soil_dry`, `soil_wet`, `mud`, `straw`, `leaf`, `water`, `bamboo`, `metal`, `stone`, `glass`).
  - Built-in stage kits (`garden_yard`, `rice_paddy`, `none`) with live Boolean underground/underwater `cutaway` support and parametric generators for terrain, flora, farm props, creatures, and weather FX.
  - Per-project custom Blender builders via `projects/<slug>/assets.py` with automatic `.glb` export.
- **Agent Visual Self-Inspection Gates (`clipforge/previews.py`)**: `preview-assets` 4-angle (`front`, `side`, `iso`, `top`) contact sheets and `preview-beats` storyboard grids overlaid with YouTube Shorts UI safe-zone guides.
- **Vietnamese Narration & Rhythmic Captions (`clipforge/tts/`)**: Official `vieneu` v3 Turbo Python SDK integration (25 preset regional voices, SHA-256 WAV caching, `librosa` speed stretching, `CLIPFORGE_TTS_CMD` override, and offline `mock` mode) plus 1-3 word SubStation Alpha (`.ass`) and `.srt` subtitle generation with `{color:...}` and `*...*` keyword highlighting.
- **2D Retention Cards & Ducked Audio Mixer (`clipforge/overlays.py`, `clipforge/composer.py`)**: Pillow RGBA overlay cards (`time_skip`, `step_badge`, `wrong_mark`, `callout`, `inset_card`, plus persistent `watermark`) and FFmpeg `filter_complex` composition with timed SFX and `sidechaincompress`-ducked background music.
- **Sample Projects, Skill & Tests**:
  - Example Shorts projects in `projects/demo.json` and `projects/rice_fish_shorts/`.
  - Autonomous Shorts production workflow skill in `.agents/skills/clipforge-shorts/SKILL.md`.
  - `pytest` + `ruff` test and quality suite (`tests/test_core.py`, `tests/test_captions.py`, `tests/test_overlays.py`, `tests/test_schema_v3.py`) and updated GitHub Actions CI for Ubuntu and Windows.

### Security

- Configured UTF-8 stdout/stderr in the CLI so Vietnamese output never fails on legacy Windows code pages.
- Banned `PIL.ImageMath` imports via Ruff to stay unaffected by GHSA-rr9w-vmjp-9cg9 until Pillow ships a fix.

[0.1.0]: https://github.com/nghiaxh/clipforge/releases/tag/v0.1.0
