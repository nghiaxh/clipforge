"""Host-side runner that invokes Blender in background mode."""

from __future__ import annotations

import subprocess
from pathlib import Path

BUILD_SCRIPT = Path(__file__).parent / "build_scene.py"


def render_with_blender(
    blender_path: Path,
    plan_json_path: Path,
    output_video_path: Path,
    save_blend_path: Path | None = None,
) -> Path:
    cmd = [
        str(blender_path),
        "--background",
        "--factory-startup",
        "--python-exit-code",
        "1",
        "--python",
        str(BUILD_SCRIPT),
        "--",
        str(plan_json_path),
        str(output_video_path),
    ]
    if save_blend_path:
        cmd.extend(["--save-blend", str(save_blend_path)])

    result = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise RuntimeError(
            f"Blender failed (code {result.returncode}):\n{result.stderr[-1200:]}"
        )
    return save_blend_path or output_video_path
