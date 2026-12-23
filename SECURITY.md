# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :---: |
| 0.1.x (MVP) | ✅ |

## Reporting a Vulnerability

ClipForge renders local scene JSON files and spawns local processes (Chromium via Playwright and FFmpeg). If you find a security issue — for example a path traversal in the local asset server, execution of arbitrary code from scene JSON, or unsafe handling of scene/asset paths — please report it privately rather than opening a public issue.

- Contact the maintainer through GitHub (repository owner `nghiaxh`) or open a draft security advisory on GitHub.
- Include reproduction steps, affected version/commit, and impact.
- Please allow reasonable time for a fix before public disclosure.

## Scope Notes

- Scene JSON is data-only; arbitrary JavaScript execution via scene files is explicitly out of scope by design and should be reported if found.
- The local asset server binds to `127.0.0.1` and is intended for local offline rendering only.
- Render jobs abort external network requests during capture; asset paths outside `assets/` are rejected.
