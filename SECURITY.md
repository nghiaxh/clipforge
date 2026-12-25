# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :---: |
| 0.2.x | Yes |
| < 0.2.0 | No |

## Reporting a Vulnerability

ClipForge parses local `project.json` storyboards and invokes local subprocesses (Blender, FFmpeg, and optional custom TTS commands). If you discover a security vulnerability — such as command injection when constructing FFmpeg/Blender/TTS arguments, unsafe path traversal outside project/cache directories, or unintended code execution from `project.json` data — please report it privately rather than opening a public issue.

- Open a private security advisory on GitHub (`Security` -> `Report a vulnerability`) or contact the repository owner (`nghiaxh`).
- Include reproduction steps, affected version or commit SHA, and potential impact.
- Please allow reasonable time for verification and remediation before public disclosure.

## Scope & Trust Boundaries

- **`project.json` is data-only**: Schema v3.0 JSON files are validated via Pydantic (`clipforge/schema.py`) and must never trigger arbitrary code execution on their own.
- **`projects/<slug>/assets.py` executes Python inside Blender**: Custom `assets.py` files are Python scripts executed directly by Blender's bundled Python interpreter during `preview-assets` and `render`. Only run `assets.py` from trusted sources, just like any other Python script.
- **Environment command overrides**: `CLIPFORGE_BLENDER_PATH`, `CLIPFORGE_FFMPEG_PATH`, and `CLIPFORGE_TTS_CMD` are operator-controlled environment variables intended for local binary configuration; do not expose them to untrusted external input.
