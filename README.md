# ClipForge

General-purpose, programmable, procedural 3D video generation engine built with TypeScript, Three.js, GSAP, `postprocessing`, `n8ao`, `three-bvh-csg`, Zod, Vite, Playwright, and FFmpeg.

## Quick Start

```bash
npm install
npx playwright install chromium
npm run build
node dist/node/cli.js doctor
```

## CLI Commands

```bash
# Check Node.js, FFmpeg (libx264/aac), and Chromium WebGL2 GPU backend
node dist/node/cli.js doctor

# List all 8 built-in templates or export one to JSON
node dist/node/cli.js templates
node dist/node/cli.js templates export architectural-cutaway scenes/cutaway.json

# Validate a scene JSON against the Zod v1.0 schema
node dist/node/cli.js validate scenes/hello-cube.json

# Open the minimal browser preview UI (Vite dev server)
node dist/node/cli.js preview

# Render a scene JSON offline to MP4 (H.264 + AAC)
node dist/node/cli.js render scenes/hello-cube.json -o output/hello-cube.mp4 --quality standard

# Batch render all .json scenes in a folder
node dist/node/cli.js batch ./scenes -o output/batch --quality preview
```

## Built-in Templates (8 MVP Categories)

1. `architectural-cutaway` - Cutaway house (CSG), terrain, pipes, tank, rain, and flow particles.
2. `mechanical-exploded` - Exploded mechanical assembly with rotating gear and reassembly.
3. `scientific-solar` - Procedural inner solar system with deterministic orbits.
4. `size-comparison` - Configurable height comparison with camera dolly and world labels.
5. `product-showcase` - Local GLB model turntable with HDRI lighting and callouts.
6. `data-visualization` - Animated 3D bar chart with numeric counter and legend.
7. `process-workflow` - Connected workflow stages with flow particles and progress bar.
8. `construction-animation` - Multi-floor staged building construction.

## Testing

```bash
npm run typecheck
npm run build
npm test
```

See `docs/PLAN.md` for architecture, design decisions, and roadmap.
