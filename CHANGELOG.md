# Changelog

All notable changes to ClipForge are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- MIT `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md`, `.editorconfig`, and GitHub issue/PR templates.
- GitHub Actions CI workflow (typecheck, build, unit tests on Ubuntu and Windows; Playwright + FFmpeg integration on Ubuntu).
- Committed example scenes for all 8 templates under `examples/` with `npm run examples:export`.
- npm scripts `test:unit`, `test:integration`, `examples:export`, and `assets:generate`.
- Unit tests for `ResourceTracker`, expanded schema coverage, and a determinism guard forbidding `Math.random()`.
- Documentation comments marking reserved schema/preset fields not yet applied in v0.1.
- Expanded local asset library to 19 generated assets (6 GLB models, 5 HDRI environments, 6 audio tracks, 2 PNG textures) with `sha256` checksums in `assets/manifest.json`.

### Changed

- README rewritten with badges, CLI reference, template table, architecture overview, and roadmap links.
- Docs reorganized into `ARCHITECTURE.md`, `SCENE_FORMAT.md`, `TESTING.md`, and `ROADMAP.md` (replacing the old `PLAN.md` and `IMPROVEMENT_PLAN.md`).

## [0.1.0] - 2026-12-22

### Added

- Core scene engine with Zod v1.0 schema validation, deterministic GSAP timeline, seeded PRNG, and resource tracking.
- Three.js renderer with HDRI, shadows, tone mapping, SMAA, N8AO ambient occlusion, bloom, and color grading.
- Component registry with 12 built-in components (GLB, tube path, cutaway house, terrain slice, staged building, ground grid, rain field, flow particles, water level, exploded assembly, 3D bar chart, solar system).
- 8 built-in templates with 16:9 and 9:16 presets.
- Offline render pipeline: local HTTP server, Playwright Chromium frame capture, FFmpeg H.264/AAC encoding, multi-track audio mixing, SRT captions (burn-in/soft), and JSON render reports.
- CLI commands: `doctor`, `templates`, `validate`, `preview`, `render`, `batch`.
- Minimal browser preview UI with template/quality selection, play/pause, frame stepping, scrubber, JSON editing, and render stats.
- Procedurally generated local sample assets (GLB model, studio HDRI, ambient audio) with manifest metadata.
- Vitest unit and integration test suites covering schema, PRNG, FFmpeg args, templates, render determinism, and template smoke rendering.
