# Contributing to ClipForge

Thanks for your interest in improving ClipForge! This guide covers the basics.

## Development Setup

```bash
npm install
npx playwright install chromium
npm run build
npm run test:unit
```

Requirements:

- Node.js >= 22
- FFmpeg with `libx264` and `aac` in `PATH` (or set `CLIPFORGE_FFMPEG_PATH`) for integration tests and rendering
- Chromium installed via Playwright for browser/integration tests

## Project Layout

| Path | Responsibility |
| :--- | :--- |
| `src/shared` | Isomorphic schema, types, presets, PRNG (no DOM, Node, or Three.js) |
| `src/engine` | Browser-only runtime: scene lifecycle, animation, rendering, overlays, assets |
| `src/components` | Component registry and built-in components |
| `src/templates` | Template registry and pure `(params) => SceneDefinition` builders |
| `src/node` | CLI, offline render pipeline, FFmpeg composer, GPU diagnostics |
| `src/preview` | Minimal Vite preview UI |
| `tests/unit` | Fast Vitest tests (no browser/GPU required) |
| `tests/integration` | Playwright + FFmpeg end-to-end tests |

## Adding a Component

1. Create or extend a module under `src/components/builtin/` and call `registry.register({ ... })`.
2. Define a Zod `schema` for its props and validate/return an `object3D` plus an optional deterministic `update(frame)`.
3. Register any GPU resources through `ctx.trackObject()` / `ctx.trackDisposable()`.
4. Do **not** use `Math.random()` or wall-clock time — use `ctx.createRng(salt)` and `frame.timeSeconds` / `frame.progress`.
5. Add or update a template that exercises the component and run the template smoke tests.

## Adding a Template

1. Add `src/templates/<id>.ts` exporting a `TemplateDefinition` with `paramsSchema`, `defaultParams`, presets, and `buildScene(params)`.
2. `buildScene` must be a pure function returning a `parseSceneDefinition(...)`-validated scene.
3. Register it in `src/templates/registry.ts`.
4. Run `npm run examples:export` and commit the generated `examples/<id>.json`.
5. Run `npm run typecheck && npm run test:unit`.

## Coding Standards

- TypeScript strict mode; avoid `any`.
- Keep shared code free of DOM/Node/Three.js imports.
- Use seeded PRNG (`createPrng`) rather than `Math.random()` in deterministic code.
- Match the repository style: 2-space indentation, double quotes, trailing commas (see `.editorconfig`).
- Write clear commit messages (Conventional Commits style such as `feat:`, `fix:`, `test:`, `docs:`).

## Scripts

| Script | Description |
| :--- | :--- |
| `npm run lint` | Check source, scripts, tests and configuration using Biome |
| `npm run format` | Apply Biome formatting before committing |
| `npm run format:check` | Check formatting without writing files, as in CI |
| `npm run typecheck` | Strict TypeScript check |
| `npm run build` | Build browser bundle and Node CLI |
| `npm run test:unit` | Unit tests |
| `npm run test:integration` | Playwright + FFmpeg integration tests |
| `npm test` | All tests |
| `npm run examples:export` | Regenerate `examples/*.json` from templates |
| `npm run assets:generate` | Regenerate procedural sample assets |
| `npm run clipforge -- <cmd>` | Run the CLI from source via `tsx` |

## Pull Requests

- Keep changes focused and describe the motivation.
- Add or update tests for behavior changes.
- Ensure `npm run typecheck && npm run build && npm run test:unit` passes locally.
- Integration tests (`npm run test:integration`) must pass when touching the render pipeline or templates.
- Update `README.md`, `CHANGELOG.md`, and relevant docs when user-facing behavior changes.

## Reporting Issues

Use the GitHub issue templates and include:

- ClipForge version / commit
- OS, Node version, FFmpeg version
- Output of `node dist/node/cli.js doctor`
- Minimal `scene.json` or template ID reproducing the problem
