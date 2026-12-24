# ClipForge

**Programmable, procedural 3D video engine: turn validated scene JSON into deterministic MP4 videos.**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow?style=flat-square)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.1.0-38bdf8?style=flat-square)](package.json)
[![Stage](https://img.shields.io/badge/stage-MVP-f59e0b?style=flat-square)](docs/ROADMAP.md)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](tsconfig.json)
[![Three.js](https://img.shields.io/badge/Three.js-r187-000000?style=flat-square&logo=three.js&logoColor=white)](https://threejs.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![Vitest](https://img.shields.io/badge/Tests-Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white)](https://vitest.dev/)
[![Playwright](https://img.shields.io/badge/Render-Playwright%20%2B%20Chromium-2EAD33?style=flat-square&logo=playwright&logoColor=white)](https://playwright.dev/)
[![FFmpeg](https://img.shields.io/badge/Encode-FFmpeg%20H.264%20%2B%20AAC-007808?style=flat-square&logo=ffmpeg&logoColor=white)](https://ffmpeg.org/)

---

ClipForge is a general-purpose, programmable, procedural 3D video generation engine built with TypeScript, Three.js, GSAP, `postprocessing`, `n8ao`, `three-bvh-csg`, Zod, Vite, Playwright, and FFmpeg.

It takes a validated `scene.json` (or one of 8 built-in templates), renders every frame deterministically in headless Chromium, and encodes an H.264 + AAC MP4 offline. No AI service, no cloud dependency, no manual editor.

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Requirements](#requirements)
- [Quick Start](#quick-start)
- [CLI Reference](#cli-reference)
- [Built-in Templates](#built-in-templates)
- [Example Scenes](#example-scenes)
- [Scene JSON](#scene-json)
- [Quality Presets](#quality-presets)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Assets & Offline Integrity](#assets--offline-integrity)
- [Testing](#testing)
- [Contributing](#contributing)
- [Roadmap](#roadmap)
- [Documentation](#documentation)
- [License](#license)

## Features

- **Schema-validated scene format (v1.0)**: Zod validation with field-level error paths, JSON-only scenes (no arbitrary code execution), configurable video size, FPS, duration, and seed.
- **Deterministic animation**: discrete clock (`timeSeconds = frameIndex / fps`), paused GSAP master timeline, seeded PRNG, and stateless procedural effects; seeking to any frame yields the same result.
- **Component registry**: 12 built-in components across geometry, architecture, mechanical, environment, effects, charts, and scientific categories. Extend by registering a Zod schema + `create()` factory.
- **Procedural geometry**: primitives (box, sphere, cylinder, cone, plane, torus), tube paths, terrain slices, CSG boolean operations (`three-bvh-csg`), and local GLB/glTF models.
- **Rendering & post-processing**: PBR materials, local HDRI lighting, soft shadows, tone mapping (ACES, AgX, Neutral, Linear), exposure control, SMAA, N8AO ambient occlusion, bloom, and color grading.
- **2D/3D overlays**: screen-space and world-projected titles, subtitles, labels, callouts, animated counters, progress bars, legends, and images.
- **Audio & captions**: multi-track audio mixing with delay, volume, fade in/out; SRT caption generation with burn-in or soft-subtitle output.
- **8 built-in templates**: architectural cutaway, mechanical exploded view, solar system, size comparison, product showcase, 3D data visualization, process workflow, and construction animation, each with 16:9 and 9:16 presets.
- **Offline render pipeline**: local static server, Playwright-controlled Chromium, PNG frame capture, FFmpeg encoding with atomic output, render report JSON, and external-network blocking.
- **Minimal preview UI**: template picker, quality preset, play/pause, frame stepping, scrubber, live JSON editing with Zod validation and rollback on error, and render statistics.
- **CLI**: `doctor`, `templates`, `validate`, `preview`, `render`, and `batch`.

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| Runtime | Node.js ≥ 22 (ESM) |
| Language | TypeScript 5 (strict, `noUncheckedIndexedAccess`) |
| 3D Engine | Three.js, GSAP, `postprocessing`, `n8ao`, `three-mesh-bvh`, `three-bvh-csg` |
| Validation | Zod 4 |
| Build & Preview | Vite 8 (Vanilla TypeScript) |
| Offline Rendering | Playwright + Chromium |
| Encoding | FFmpeg (`libx264`, `aac`, `yuv420p`, `+faststart`) |
| Testing | Vitest |

## Requirements

- **Node.js ≥ 22** (developed and tested on Node.js 26)
- **FFmpeg** available in `PATH`, or set `CLIPFORGE_FFMPEG_PATH` to the executable
  - Must include the `libx264` encoder and `aac` audio encoder
- **Chromium** installed through Playwright (`npx playwright install chromium`)
- Windows or Linux; a hardware GPU is recommended (`clipforge doctor` reports the detected WebGL2 backend)

## Quick Start

```bash
# 1. Install dependencies and the Chromium runtime
npm install
npx playwright install chromium

# 2. Build the browser bundle and Node.js CLI
npm run build

# 3. Verify the environment (Node, FFmpeg codecs, Chromium WebGL2 GPU)
node dist/node/cli.js doctor

# 4. Validate and render the sample scene to MP4
node dist/node/cli.js validate scenes/hello-cube.json
node dist/node/cli.js render scenes/hello-cube.json -o output/hello-cube.mp4 --quality standard
```

> During development you can run the CLI from source with `npm run clipforge -- <command>`.

## CLI Reference

Use `clipforge --version` or `-v` for the installed version and `--help` for usage.

### `doctor`

Checks Node.js, FFmpeg (`libx264` / `aac`), and Chromium WebGL2 support, and prints the detected GPU vendor, renderer, and backend.

```bash
node dist/node/cli.js doctor [--gpu auto|d3d11|vulkan|egl|swiftshader]
```

### `templates`

Lists all built-in templates or exports one to a valid scene JSON file using its default parameters.

```bash
node dist/node/cli.js templates
node dist/node/cli.js templates export architectural-cutaway scenes/cutaway.json
```

### `validate`

Validates a scene JSON file against the Zod v1.0 schema and reports errors by field path.

```bash
node dist/node/cli.js validate scenes/hello-cube.json
```

### `preview`

Starts the Vite dev server with the browser preview UI (template picker, quality preset, scrubber, JSON editor, stats).

```bash
node dist/node/cli.js preview
```

### `render`

Renders a scene JSON offline to MP4 (H.264 + AAC) or keeps the intermediate PNG frames.

```bash
node dist/node/cli.js render <scene.json> [-o output.mp4] [--format mp4|sequence] [--quality preview|standard|high|cinematic] [--gpu auto|d3d11|vulkan|egl|swiftshader] [--caption-mode burn-in|soft|none] [--keep-frames] [--width N] [--height N] [--fps N] [--duration seconds] [--seed N]
```

- Use `--width`, `--height`, `--fps`, `--duration` (seconds) and `--seed` for a draft. Shorter durations trim segments without retiming animations. Extra time shows the background.
- `--format mp4|sequence` defaults to MP4. Sequence writes numbered PNGs to a new directory specified by `-o` (default `output/<scene-name>`), without audio or subtitles.
- Render and batch accept `--caption-mode burn-in|soft|none` (default burn-in) and `--keep-frames`. Progress includes estimated seconds remaining for frame capture.
- Default output: `output/<scene-name>.mp4`
- Always writes a render report next to the output (`<output>.report.json`)
- `--keep-frames` preserves the temporary PNG sequence under `.clipforge-tmp/`
- Press `Ctrl+C` to cancel cleanly; the browser and temporary directory are closed in `finally`

### `batch`

Renders every `.json` scene in a directory sequentially to the output folder. Batch reuses one local server and one Chromium instance for all scenes, stops cleanly on `SIGINT`/`SIGTERM`, and prints how many scenes succeeded. The render-only flags (`--format`, `--width`, `--height`, `--fps`, `--duration`, `--seed`) are rejected here; use `render` for a draft override.

```bash
node dist/node/cli.js batch <scenes-dir> [-o out-dir] [--quality preview|standard|high|cinematic] [--gpu auto|d3d11|vulkan|egl|swiftshader] [--caption-mode burn-in|soft|none] [--keep-frames]
```

### Command Summary

| Command | Purpose |
| :--- | :--- |
| `doctor` | Environment and GPU diagnostics |
| `templates` | List or export built-in templates |
| `validate` | Validate scene JSON against schema v1.0 |
| `preview` | Launch the browser preview UI |
| `render` | Render one scene offline to MP4 |
| `batch` | Render all scenes in a folder |

## Built-in Templates

All templates expose typed parameters, default values, and `vertical-9x16` / `landscape-16x9` presets. Use `clipforge templates export <id>` to get an editable `scene.json`.

| # | Template ID | What it demonstrates | Key parameters |
| :-: | :--- | :--- | :--- |
| 1 | `architectural-cutaway` | Cutaway house (CSG), terrain, pipe, tank, rain, flow particles | `width`, `height`, `fps`, `durationSeconds`, `rainCount`, `tankEndFill`, `seed` |
| 2 | `mechanical-exploded` | Exploded gear/assembly with labels and reassembly | `width`, `height`, `fps`, `durationSeconds`, `explodeDistance`, `accentColor`, `showReassembly`, `seed` |
| 3 | `scientific-solar` | Procedural inner solar system with deterministic orbits | `width`, `height`, `fps`, `durationSeconds`, `orbitSpeedScale`, `seed` |
| 4 | `size-comparison` | Height comparison lineup with camera dolly and labels | `items[]` (`name`, `height`, `color`), `spacing`, video parameters, `seed` |
| 5 | `product-showcase` | Local GLB product turntable, HDRI lighting, callouts | `modelPath`, `accentColor`, `productTitle`, video parameters, `seed` |
| 6 | `data-visualization` | Animated 3D bar chart with counter and legend | `title`, `dataset[]` (`label`, `value`, `color`), video parameters, `seed` |
| 7 | `process-workflow` | Connected workflow stages, flow particles, progress bar | `stages[]` (`title`, `color`), video parameters, `seed` |
| 8 | `construction-animation` | Multi-floor staged building construction | `floors`, `accentColor`, video parameters, `seed` |

## Example Scenes

Ready-to-use scene JSON files generated from all 8 templates are committed under [`examples/`](examples/README.md).

```bash
# Validate and preview an example
node dist/node/cli.js validate examples/data-visualization.json
node dist/node/cli.js render examples/data-visualization.json -o output/chart.mp4 --quality preview

# Regenerate examples from the template registry after template changes
npm run examples:export
```

All examples are validated in unit tests to ensure they stay in sync with the templates.

## Scene JSON

A scene is a versioned JSON document validated by Zod. See [`src/shared/schema/scene.schema.ts`](src/shared/schema/scene.schema.ts) for the full schema and [`scenes/hello-cube.json`](scenes/hello-cube.json) for a complete example.

> **v0.1 scope notes:** segments support cuts and fade-ins, `fragments` are parsed but not resolved yet, and depth-of-field configuration (`postprocessing.dof`) is reserved for a future release. See [`docs/ROADMAP.md`](docs/ROADMAP.md) for the roadmap.

```json
{
  "schemaVersion": "1.0",
  "metadata": { "title": "Hello Cube" },
  "video": { "width": 1080, "height": 1920, "fps": 30, "durationSeconds": 6 },
  "seed": 42,
  "render": {
    "quality": "standard",
    "background": "#0f172a",
    "toneMapping": "aces",
    "shadows": true
  },
  "scenes": [
    {
      "id": "main",
      "camera": { "type": "perspective", "position": [6, 5, 8], "target": [0, 1, 0] },
      "lights": [
        { "id": "key", "type": "directional", "intensity": 2.2, "position": [8, 12, 8] }
      ],
      "entities": [
        {
          "id": "cube",
          "geometry": { "type": "box", "width": 1.5, "height": 1.5, "depth": 1.5 },
          "color": "#38bdf8",
          "transform": { "position": [0, 1, 0] }
        }
      ],
      "animations": [
        {
          "target": "cube",
          "property": "rotation",
          "keyframes": [
            { "time": 0, "value": [0, 0, 0] },
            { "time": 6, "value": [0, 6.283, 0] }
          ]
        }
      ],
      "overlays": [
        { "id": "title", "space": "screen", "type": "title", "props": { "text": "Hello ClipForge" } }
      ]
    }
  ],
  "audio": { "tracks": [] },
  "captions": []
}
```

## Quality Presets

| Preset | Resolution scale | Shadow map | Antialiasing | AO | Bloom | Color grading | FFmpeg CRF / preset |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `preview` | 0.5 | Off (512) | None | Off | Off | Off | 26 / `veryfast` |
| `standard` | 1.0 | 1024 | SMAA Low | Off | Off | On | 20 / `medium` |
| `high` | 1.0 | 2048 | SMAA High | Half-res | On | On | 17 / `slow` |
| `cinematic` | 1.25 | 4096 | SMAA Ultra | Full-res | On | On | 14 / `slow` |

The resolution scale sets the internal canvas size (`renderSize` in `src/shared/presets.ts`); the browser then stretches the canvas to the scene video size before the PNG capture, so output frames always match `video.width` x `video.height`. `clipforge render --quality` overrides the scene-level `render.quality` value.

## Architecture

ClipForge separates concerns into three layers with strict module boundaries:

```text
Scene JSON
   │  Zod validation (src/shared)
   ▼
Node.js Orchestrator (src/node)
   │  LocalServer → Playwright Chromium → PNG frames → FFmpeg → MP4
   ▼
Browser Runtime (src/engine)
   │  SceneEngine → ComponentRegistry, AnimationEngine, RenderingEngine, OverlayEngine, AssetLoader
   ▼
Components (src/components) + Templates (src/templates)
```

- `src/shared`: isomorphic schema, types, presets, seeded PRNG (no DOM, no Node, no Three.js)
- `src/engine`: browser-only scene lifecycle, geometry, animation, rendering, overlays, asset loading, runtime bridge
- `src/components`: component registry and built-in component implementations
- `src/templates`: template registry and the 8 pure `(params) => SceneDefinition` builders
- `src/node`: CLI commands, render pipeline, local server, Playwright controller, FFmpeg composer, GPU diagnostics
- `src/preview`: minimal Vite preview application (mounted only outside `?mode=render`)

Key runtime contracts:

- `window.__CLIPFORGE__` exposes `loadScene(scene, { quality })`, `renderFrame(frameIndex)`, and `dispose()` for Playwright.
- Rendering is offline-only: all non-localhost requests are aborted during capture.
- All GPU resources are registered with `ResourceTracker` and disposed on scene change or shutdown.

## Project Structure

```text
clipforge/
├── assets/                  # Local GLB, HDRI, audio, manifest.json
├── docs/
│   ├── ARCHITECTURE.md      # System design, module boundaries, pipeline
│   ├── SCENE_FORMAT.md      # Scene JSON schema v1.0 reference
│   ├── TESTING.md           # Test strategy, test matrix, CI, troubleshooting
│   └── ROADMAP.md           # Status, gaps, phased improvement plan
├── examples/                # Committed scene JSON for all 8 templates
├── scenes/                  # Sample and generated scene JSON files
├── scripts/
│   ├── export-examples.ts   # Exports templates to examples/*.json
│   └── generate-assets.ts   # Procedurally generates sample assets
├── src/
│   ├── components/          # Component registry + built-in components
│   ├── engine/              # Browser 3D runtime (Three.js)
│   ├── node/                # CLI, pipeline, FFmpeg, Playwright, assets
│   ├── preview/             # Minimal browser preview UI
│   ├── shared/              # Schema, types, presets, PRNG
│   └── templates/           # 8 built-in templates + registry
├── tests/
│   ├── unit/                # Schema, PRNG, FFmpeg args, templates
│   └── integration/         # Vertical slice render, template smoke tests
├── package.json
├── tsconfig.json
├── vite.config.ts
└── vitest.config.ts
```

## Assets & Offline Integrity

- `assets/manifest.json` describes every local asset with `id`, `type`, `path`, `license`, `author`, and optional `attribution`/`sha256`.
- Sample assets (6 GLB models, 5 HDRIs, 6 audio tracks, 2 textures) are **procedurally generated** by `scripts/generate-assets.ts` under CC0-1.0, so the repository is self-contained.
- During offline render, Playwright aborts every request that is not `127.0.0.1`, `localhost`, `data:`, or `blob:`, and records a warning for blocked requests.
- Asset paths are resolved inside `assets/` only; path traversal outside the assets root is rejected.

## Testing

```bash
npm run lint              # Biome lint
npm run format:check      # Biome format check
npm run typecheck         # TypeScript strict type check
npm run build             # Build browser bundle + Node CLI
npm run test:unit         # Fast unit tests (no browser/GPU required)
npm test                  # All unit + integration tests
npm run test:integration  # Playwright + FFmpeg end-to-end tests
```

Test coverage includes:

- Scene schema validation (defaults, rich scenes, invalid scenes, error formatting)
- Seeded PRNG determinism and a guard forbidding `Math.random()` in deterministic code
- `ResourceTracker` disposal behavior
- FFmpeg argument builder (video, multi-track audio, burn-in captions) and SRT timestamps
- All 8 templates and their presets producing Zod-valid scenes
- Committed examples staying in sync with template defaults
- Asset manifest integrity, including SHA-256 verification through `AssetManager.verifyAll()`
- Quality preset resolution scaling and effect selection
- CLI draft overrides (`--width`, `--height`, `--fps`, `--duration`, `--seed`) trimming segments without mutating the input scene
- Vertical-slice end-to-end render to a playable MP4, plus a CLI PNG-sequence render with progress ETA output
- Deterministic frame output across repeated renders
- Smoke render of every template without browser errors

Integration tests require `ffmpeg`/`ffprobe` in `PATH` and the Playwright Chromium browser. CI runs quality checks on Ubuntu and Windows and integration tests on Ubuntu.

## Contributing

Contributions are welcome! See [`CONTRIBUTING.md`](CONTRIBUTING.md) for development setup, project layout, and guidelines for adding components and templates. Please report bugs and feature requests through the GitHub issue templates and report security issues privately as described in [`SECURITY.md`](SECURITY.md).

- Use `npm run clipforge -- <command>` to run the CLI from TypeScript sources during development.
- Run `npm run examples:export` after changing templates.
- Update [`CHANGELOG.md`](CHANGELOG.md) for user-facing changes.

## Roadmap

- **MVP (current)**: core engine with multi-segment scenes and fade-ins, 8 templates, CLI with draft overrides and PNG-sequence output, offline MP4 pipeline, preview UI, and test suite.
- **Next**: fragments resolver, depth of field, preview UI file loading and template parameter forms, resumable render jobs, and component library expansion.
- **Later**: direct frame streaming to FFmpeg, Docker and release artifacts, AI extension, deterministic physics, and WebGPU exploration.

See [`docs/ROADMAP.md`](docs/ROADMAP.md) for the full status, known gaps, and prioritized improvement plan.

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): layers, module boundaries, runtime lifecycle, render pipeline, limitations
- [`docs/SCENE_FORMAT.md`](docs/SCENE_FORMAT.md): scene JSON v1.0 field reference and built-in components
- [`docs/TESTING.md`](docs/TESTING.md): test matrix, local test commands, CI, troubleshooting
- [`docs/ROADMAP.md`](docs/ROADMAP.md): current status, gaps, suggestions, phased plan
- [`src/shared/schema/scene.schema.ts`](src/shared/schema/scene.schema.ts): scene JSON schema v1.0
- [`scenes/hello-cube.json`](scenes/hello-cube.json): minimal example scene

## License

ClipForge is released under the [MIT License](LICENSE).

Third-party dependencies retain their own licenses. In particular, GSAP is used under its Standard "No Charge" License, which allows use in this programmable engine but restricts building competing visual no-code/low-code animation builders. See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#13-third-party-license-notes) for details.
