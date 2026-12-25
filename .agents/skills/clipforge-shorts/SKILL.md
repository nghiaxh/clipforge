---
name: clipforge-shorts
description: Research, script, procedurally generate 3D assets in Blender 5.3, visually inspect contact sheets, and render vertical 1080x1920 YouTube Shorts explainers in Vietnamese with VieNeu-TTS. Use whenever asked to create, script, or render a 3D video or YouTube Short in ClipForge.
---

# ClipForge YouTube Shorts 3D Workflow

Follow this 5-step closed loop whenever creating a YouTube Shorts video in ClipForge. Never jump straight to full HD rendering without visually inspecting both the 4-angle asset contact sheet and the beat storyboard sheet first.

## 1. Research & Cause-and-Effect Storyboard

Structure every 45-75s Short (`1080x1920`, `30fps`, 8 to 14 `beats`) as a continuous **Problem -> Failed Attempt / Consequence -> Smart Mechanism -> Time-Skip Payoff** chain taking place on **one persistent 3D stage (`world`)**:

1. **Hook (Beat 1, 0-4s)**: Immediate goal + visual setup on the stage (`isometric` or `wide`).
2. **Escalating Obstacles & Fixes (Beats 2..N-1)**:
   - Show the failure mode visually first (`morph` color to rot/wilt, spawn pests/weeds, drain water).
   - Flag common mistakes with `overlays: [{"kind": "wrong_mark", "text": "..."}]` + `sfx: [{"sound": "buzz"}]`.
   - Reveal underground or underwater mechanisms by enabling `{"type": "cutaway", "target_id": "world", "cutaway_enabled": true}` and cutting camera to `"side_cutaway"`.
   - Lock in each key mechanism with `overlays: [{"kind": "step_badge", "text": "..."}]` + `sfx: [{"sound": "chime"}]`.
   - Show time progression with `overlays: [{"kind": "time_skip", "text": ">> 2 tuần sau"}]` + `sfx: [{"sound": "whoosh"}]`.
3. **Narration Markup**:
   - Keep each beat's `narration.text` concise (10-22 Vietnamese words).
   - Wrap 1-2 key phrases per beat in `{yellow:...}`, `{red:...}`, `{cyan:...}`, or `{green:...}` so ClipForge automatically colors them in the 1-3 word `.ass` captions while stripping tags before `vieneu` TTS synthesis.

## 2. Procedural 3D Assets (`generators/` + `projects/<slug>/assets.py`)

1. Check built-in `PropKind` generators in `clipforge/schema.py` first:
   - Stage kits (`world.kit`): `"garden_yard"` (creates `stage_ground`, `stage_bed`, `cutaway_box`), `"rice_paddy"` (creates `stage_ground`, `stage_paddy`, `stage_water`, `cutaway_box`), or `"none"`.
   - Built-in props: `raised_bed`, `paddy_field`, `strawberry_plant`, `rice_cluster`, `weed_patch`, `straw_mulch`, `hoop_net`, `drip_pipe`, `cup_trap`, `bamboo_gate`, `watering_can`, `farm_hut`, `tree_backdrop`, `bird`, `fish`, `slug`, `crab`, plus `glb`.
2. For topic-specific props not covered by built-ins, create `projects/<slug>/assets.py` exposing `BUILDERS: dict[str, Callable[[bpy.types.Scene], None]]`:
   - Build stylized geometry at origin `(0, 0, 0)` using real-world meter scale (`0.2m - 1.5m`), `Curves` (`bevel_depth`), `Modifiers` (`SUBSURF`, `BEVEL`, `WIREFRAME`, `SIMPLE_DEFORM`), and `make_stylized_material(..., style_name="cozy_stylized")` (always use `"cozy_stylized"` inside `assets.py` so Blender's glTF/GLB exporter writes standard `Principled BSDF` base colors).
   - Reference exported models in `project.json` with `"kind": "glb", "model_path": "models/<asset_id>.glb"`.

## 3. Visual Gate 1: Inspect 4-Angle Asset Contact Sheet

Run:

```powershell
.venv\Scripts\clipforge.exe preview-assets projects/<slug> --output output/<slug>_assets.png
```

Read `output/<slug>_assets.png` (`front`, `side`, `iso`, `top` views). Fix floating parts, bad proportions, or dull colors in `assets.py` before proceeding.

## 4. Validate & Visual Gate 2: Inspect Beat Storyboard Sheet

1. Validate schema & prop lifecycle consistency:
   ```powershell
   .venv\Scripts\clipforge.exe validate projects/<slug>/project.json
   ```
2. Render the annotated storyboard sheet (with YouTube Shorts safe-zone guides):
   ```powershell
   .venv\Scripts\clipforge.exe preview-beats projects/<slug>/project.json --output output/<slug>_storyboard.png
   ```
3. Read `output/<slug>_storyboard.png` and verify:
   - Main 3D action sits inside the central safe zone (not hidden under the top yellow header line, right red icon strip, or bottom cyan caption box).
   - `side_cutaway` beats clearly expose underground roots, buried traps, or underwater fish along the `y = 0` cut plane.
   - No Z-fighting or unintended object intersections.

## 5. Synthesize Voice & Render Final MP4

Run full pipeline with `vieneu` Vietnamese TTS, Pillow 2D cards, SFX, ducked BGM, and `.ass` 1-3 word captions:

```powershell
.venv\Scripts\clipforge.exe render projects/<slug>/project.json --output output/<slug>.mp4 --tts-mode vieneu
```

Use `--draft` or `--beat <beat_id>` during rapid animation tuning, and omit `--draft` for final `1080x1920` delivery.
