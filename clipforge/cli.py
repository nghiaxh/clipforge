"""ClipForge CLI entrypoint."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Literal

import typer

from clipforge import __version__
from clipforge.config import RuntimeConfig
from clipforge.pipeline import build_timeline, run_pipeline
from clipforge.schema import ProjectSpec
from clipforge.tts.vieneu import VieNeuTTS, write_srt

app = typer.Typer(help="ClipForge: Python 3D video workflow with Blender and VieNeu-TTS.")


@app.command()
def version() -> None:
    """Print ClipForge version."""
    typer.echo(f"clipforge {__version__}")


@app.command()
def doctor() -> None:
    """Check Python, Blender, FFmpeg, and VieNeu-TTS availability."""
    cfg = RuntimeConfig.detect()
    typer.echo(f"Python:     {sys.version.split()[0]}")
    typer.echo(f"Blender:    {cfg.blender_path or 'NOT FOUND (set CLIPFORGE_BLENDER_PATH)'}")
    typer.echo(f"FFmpeg:     {cfg.ffmpeg_path or 'NOT FOUND (set CLIPFORGE_FFMPEG_PATH)'}")
    tts_status = "OK" if VieNeuTTS.is_available() else "NOT INSTALLED (fallback: mock)"
    typer.echo(f"VieNeu-TTS: {tts_status}")


@app.command()
def validate(project_file: Path) -> None:
    """Validate a project script JSON against the schema."""
    spec = ProjectSpec.from_json_file(project_file)
    v = spec.video
    typer.echo(f"OK: '{spec.title}' ({len(spec.shots)} shots, {v.width}x{v.height}@{v.fps}fps)")


@app.command()
def init(output: Path = Path("projects/demo.json")) -> None:
    """Create a starter script project JSON."""
    sample = {
        "schema_version": "2.0",
        "title": "ClipForge Python Demo",
        "video": {
            "width": 1080,
            "height": 1920,
            "fps": 30,
            "quality": "preview",
            "background": "#0f172a",
        },
        "audio": {"caption_mode": "burn-in"},
        "shots": [
            {
                "id": "intro",
                "narration": {
                    "text": (
                        "Chào mừng đến với ClipForge phiên bản Python "
                        "kết hợp Blender và VieNeu TTS."
                    ),
                    "voice": "default",
                    "speed": 1.0,
                    "pause_after": 0.4,
                },
                "visual": {
                    "camera": {
                        "start_location": [0.0, -7.0, 2.5],
                        "end_location": [2.0, -6.0, 3.0],
                        "target": [0.0, 0.0, 0.8],
                    },
                    "objects": [
                        {
                            "id": "hero_cube",
                            "type": "cube",
                            "color": "#38bdf8",
                            "location": [0.0, 0.0, 1.0],
                            "spin_speed": 1.2,
                            "metallic": 0.4,
                            "roughness": 0.25,
                        },
                        {
                            "id": "floor",
                            "type": "plane",
                            "color": "#1e293b",
                            "location": [0.0, 0.0, 0.0],
                        },
                    ],
                },
            },
            {
                "id": "showcase",
                "narration": {
                    "text": (
                        "Mỗi cảnh được tự động đồng bộ thời lượng theo giọng đọc "
                        "và xuất phụ đề chuẩn xác."
                    ),
                    "voice": "default",
                    "speed": 1.0,
                    "pause_after": 0.5,
                },
                "visual": {
                    "camera": {
                        "start_location": [-4.0, -5.5, 2.5],
                        "end_location": [4.0, -5.5, 2.5],
                        "target": [0.0, 0.0, 1.0],
                    },
                    "objects": [
                        {
                            "id": "orb",
                            "type": "sphere",
                            "color": "#f59e0b",
                            "location": [-1.4, 0.0, 1.0],
                            "metallic": 0.6,
                            "roughness": 0.2,
                        },
                        {
                            "id": "ring",
                            "type": "torus",
                            "color": "#22c55e",
                            "location": [1.4, 0.0, 1.0],
                            "spin_speed": 2.0,
                        },
                        {
                            "id": "floor2",
                            "type": "plane",
                            "color": "#1e293b",
                            "location": [0.0, 0.0, 0.0],
                        },
                    ],
                },
            },
        ],
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(sample, indent=2, ensure_ascii=False), encoding="utf-8")
    typer.echo(f"Created {output}")


@app.command()
def tts(
    project_file: Path,
    mode: Literal["auto", "vieneu", "mock"] = "auto",
) -> None:
    """Synthesize narration audio and generate SRT subtitles without rendering video."""
    cfg = RuntimeConfig.detect()
    spec = ProjectSpec.from_json_file(project_file)
    engine = VieNeuTTS(cache_dir=cfg.cache_dir, mode=mode)
    _, clips, total = build_timeline(spec, engine)
    srt_path = write_srt(clips, cfg.cache_dir / project_file.stem / "captions.srt")
    typer.echo(f"Generated {len(clips)} audio clips ({total:.2f}s total). SRT: {srt_path}")


@app.command()
def render(
    project_file: Path,
    output: Path = Path("output/demo.mp4"),
    tts_mode: Literal["auto", "vieneu", "mock"] = "auto",
    blend_only: bool = False,
) -> None:
    """Render a project JSON to MP4 using VieNeu-TTS, Blender, and FFmpeg."""
    cfg = RuntimeConfig.detect()
    result = run_pipeline(
        project_path=project_file,
        output_path=output,
        config=cfg,
        tts_mode=tts_mode,
        save_blend_only=blend_only,
    )
    typer.echo(
        f"Done: {result.output_path} ({result.shot_count} shots, {result.total_duration:.2f}s)"
    )
