# ClipForge

**Agent-first Python 3D YouTube Shorts engine powered by Blender 5.3, `vieneu` TTS SDK, Pillow, and FFmpeg.**

ClipForge turns a validated `project.json` storyboard (and optional per-project procedural Blender `assets.py` builders) into vertical `1080x1920` 3D explainer videos with Vietnamese narration, 1-3 word highlighted `.ass` captions, 2D retention cards, event SFX, and auto-ducked background music.

## Features

- **Stateful 3D World (`world` + `beats`, Schema v3.0)**: Keeps one persistent 3D environment across the entire video. Props `spawn` (pop/drop/grow), `move` along waypoints, `morph` (color, root growth, water level), `spin`, `hide`, and reveal underground/underwater layers via live Boolean `cutaway`.
- **Two Stylized Render Modes**: `cozy_stylized` (warm 3-point sunlight + procedural bump materials) and `toon_outline` (stepped cel-shading + Freestyle ink outlines on Blender 5.3 EEVEE).
- **Procedural 3D Asset Library + Custom `assets.py`**: Built-in parametric generators for raised beds, flooded rice paddies, plants, growing roots, straw mulch, weeds, hoop nets, drip pipes, traps, bamboo gates, birds, fish, slugs, crabs, and rain, plus automatic `.glb` export from `projects/<slug>/assets.py`.
- **Visual Self-Inspection Gates for AI Agents**:
  - `clipforge preview-assets`: exports custom `.glb` models and renders a 4-angle (`front`, `side`, `iso`, `top`) contact sheet PNG.
  - `clipforge preview-beats`: renders 1 keyframe per beat with YouTube Shorts UI safe-zone guides into a storyboard grid PNG.
- **On-Device Vietnamese Speech (`vieneu` SDK)**: Uses VieNeu-TTS v3 Turbo (48 kHz, 25 built-in regional voices, torch-free CPU ONNX or CUDA) with deterministic SHA-256 WAV caching.
- **Shorts Retention Layer**: 1-3 word rhythmic `.ass` captions with `{yellow:...}` / `{red:...}` keyword coloring, Pillow 2D transparent overlay cards (`time_skip`, `step_badge`, `wrong_mark`, `callout`, `inset_card`), procedural/library SFX, and sidechain-ducked BGM.

## Requirements

- **Python >= 3.11** (managed with `uv`)
- **Blender 5.x** in `PATH` or `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe` (override via `CLIPFORGE_BLENDER_PATH`)
- **FFmpeg** with `libx264`, `aac`, and `libass` filter support in `PATH` (override via `CLIPFORGE_FFMPEG_PATH`)

## Quick Start

```powershell
# 1. Sync Python environment (includes vieneu v3 Turbo SDK)
uv sync

# 2. Check Python, Blender, FFmpeg, and vieneu voices
.venv\Scripts\clipforge.exe doctor
.venv\Scripts\clipforge.exe voices

# 3. Validate a project and render agent inspection sheets
.venv\Scripts\clipforge.exe validate projects/demo.json
.venv\Scripts\clipforge.exe preview-assets projects/demo.json --output output/demo_assets.png
.venv\Scripts\clipforge.exe preview-beats projects/demo.json --output output/demo_storyboard.png

# 4. Render final 1080x1920 MP4
.venv\Scripts\clipforge.exe render projects/demo.json --output output/demo.mp4
```

## CLI Commands

| Command | Purpose |
| :--- | :--- |
| `clipforge doctor` | Check Python, Blender, FFmpeg, and `vieneu` SDK status |
| `clipforge voices` | List built-in Vietnamese preset voices in `vieneu` |
| `clipforge init [path]` | Generate a starter v3.0 Shorts project JSON |
| `clipforge validate <project.json>` | Validate schema v3.0 and stateful prop ID references |
| `clipforge preview-assets [target]` | Build `assets.py` -> `.glb` and render 4-angle contact sheet PNG |
| `clipforge preview-beats <project.json>` | Render storyboard contact sheet PNG with Shorts safe-zone guides |
| `clipforge tts <project.json>` | Synthesize WAV clips and generate `.ass` + `.srt` subtitles |
| `clipforge render <project.json>` | Render full MP4 (`--draft`, `--beat <id>`, `--tts-mode auto\|vieneu\|mock`) |

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): System architecture and 5-step Agent-First pipeline
- [docs/SCENE_FORMAT.md](docs/SCENE_FORMAT.md): Project JSON Schema v3.0 reference
- [docs/TESTING.md](docs/TESTING.md): Unit, lint, and integration testing guide
- [docs/ROADMAP.md](docs/ROADMAP.md): Implementation roadmap
- [.agents/skills/clipforge-shorts/SKILL.md](.agents/skills/clipforge-shorts/SKILL.md): Agent skill for autonomous Shorts creation
