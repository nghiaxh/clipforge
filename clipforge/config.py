"""Runtime configuration and binary discovery for ClipForge."""

from __future__ import annotations

import os
import shutil
from dataclasses import dataclass
from pathlib import Path


def _find_blender() -> Path | None:
    env_path = os.environ.get("CLIPFORGE_BLENDER_PATH")
    if env_path:
        candidate = Path(env_path)
        if candidate.is_file():
            return candidate

    which = shutil.which("blender")
    if which:
        return Path(which)

    # Common Windows install locations
    program_files = Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
    blender_root = program_files / "Blender Foundation"
    if blender_root.is_dir():
        candidates = sorted(blender_root.glob("Blender */blender.exe"), reverse=True)
        if candidates:
            return candidates[0]

    return None


def _find_ffmpeg() -> Path | None:
    env_path = os.environ.get("CLIPFORGE_FFMPEG_PATH")
    if env_path:
        candidate = Path(env_path)
        if candidate.is_file():
            return candidate

    which = shutil.which("ffmpeg")
    if which:
        return Path(which)

    scoop_ffmpeg = Path.home() / "scoop" / "shims" / "ffmpeg.exe"
    if scoop_ffmpeg.is_file():
        return scoop_ffmpeg

    return None


@dataclass(frozen=True)
class RuntimeConfig:
    blender_path: Path | None
    ffmpeg_path: Path | None
    cache_dir: Path
    output_dir: Path

    @classmethod
    def detect(cls, workdir: Path | None = None) -> RuntimeConfig:
        base = workdir or Path.cwd()
        return cls(
            blender_path=_find_blender(),
            ffmpeg_path=_find_ffmpeg(),
            cache_dir=base / ".clipforge-cache",
            output_dir=base / "output",
        )
