# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :---: |
| 0.1.x | Yes |

## Reporting a Vulnerability

Please report vulnerabilities privately. Do not open a public issue.

- Use GitHub private vulnerability reporting (`Security` -> `Report a vulnerability`), or contact the maintainer (`nghiaxh`).
- Include the affected version or commit SHA, reproduction steps, and expected impact.
- You can expect an initial response within 7 days. Please allow time for a fix before public disclosure.

Relevant classes of issues include command injection in FFmpeg, Blender, or TTS arguments, path traversal outside project or cache directories, and code execution triggered by `project.json` data.

## Trust Boundaries

- **`project.json` is data only.** Files are validated with Pydantic (`clipforge/schema.py`) and must never execute code.
- **`projects/<slug>/assets.py` is code.** It runs inside Blender's bundled Python during `preview-assets` and `render`. Only run `assets.py` files from trusted sources.
- **Environment overrides are operator controlled.** `CLIPFORGE_BLENDER_PATH`, `CLIPFORGE_FFMPEG_PATH`, and `CLIPFORGE_TTS_CMD` configure local binaries. Never populate them from untrusted input.

## Dependency Advisories

| Advisory | Package | Status |
| :--- | :--- | :--- |
| [GHSA-rr9w-vmjp-9cg9](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9) | `pillow <= 13.0.0` (`ImageMath`) | Not affected. ClipForge does not use `PIL.ImageMath`, and Ruff bans the import (`TID251`). Upgrade once a patched Pillow release ships. |

Dependencies are pinned in `uv.lock` and monitored by Dependabot.
