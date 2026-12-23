# ClipForge Examples

This folder contains ready-to-validate scene JSON files generated from the 8 built-in templates with their default parameters (1280×720, 30 FPS, 6 seconds, landscape).

| File | Template |
| :--- | :--- |
| `architectural-cutaway.json` | Rainwater cutaway house, terrain, pipes, tank, rain, and flow particles |
| `mechanical-exploded.json` | Exploded mechanical assembly with reassembly |
| `scientific-solar.json` | Deterministic inner solar system orbits |
| `size-comparison.json` | Height comparison lineup with labels |
| `product-showcase.json` | Local GLB speaker product turntable |
| `data-visualization.json` | Animated 3D bar chart with counter and legend |
| `process-workflow.json` | Connected workflow stages with flow particles |
| `construction-animation.json` | Staged multi-floor building construction |

## Usage

```bash
# Validate an example
node dist/node/cli.js validate examples/data-visualization.json

# Render it to MP4
node dist/node/cli.js render examples/data-visualization.json -o output/data-visualization.mp4 --quality preview
```

## Regenerating

The files are generated deterministically from the template registry. After changing a template, run:

```bash
npm run examples:export

# Optional: choose a template preset or output directory
npx tsx scripts/export-examples.ts --preset vertical-9x16 examples-vertical
```

Unit tests verify that every committed example matches the current default template output.
