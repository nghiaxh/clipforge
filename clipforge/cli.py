"""ClipForge CLI entrypoint."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Annotated, Literal

import typer

from clipforge import __version__
from clipforge.config import RuntimeConfig
from clipforge.pipeline import build_timeline, project_slug, run_pipeline
from clipforge.previews import generate_assets_preview, generate_beats_preview
from clipforge.schema import ProjectSpec
from clipforge.tts.captions import write_ass
from clipforge.tts.vieneu import VieNeuTTS, write_srt

app = typer.Typer(help="ClipForge: Python 3D video workflow with Blender and VieNeu-TTS.")


@app.callback()
def _configure_stdio() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")


@app.command()
def version() -> None:
    """Print ClipForge version."""
    typer.echo(f"clipforge {__version__}")


@app.command()
def doctor() -> None:
    """Check Python, Blender, FFmpeg, and VieNeu Python SDK availability."""
    cfg = RuntimeConfig.detect()
    typer.echo(f"Python:     {sys.version.split()[0]}")
    typer.echo(f"Blender:    {cfg.blender_path or 'NOT FOUND (set CLIPFORGE_BLENDER_PATH)'}")
    typer.echo(f"FFmpeg:     {cfg.ffmpeg_path or 'NOT FOUND (set CLIPFORGE_FFMPEG_PATH)'}")
    if VieNeuTTS.is_available():
        default_v, presets = VieNeuTTS.list_builtin_voices()
        voice_info = f" ({len(presets)} voices, default: {default_v})" if presets else ""
        tts_status = f"OK{voice_info}"
    else:
        tts_status = "NOT INSTALLED (fallback: mock)"
    typer.echo(f"VieNeu-TTS: {tts_status}")


@app.command()
def voices() -> None:
    """List built-in preset Vietnamese voices from the vieneu SDK."""
    default_v, presets = VieNeuTTS.list_builtin_voices()
    if not presets:
        typer.echo("No built-in vieneu voices found.")
        return
    for name, desc in presets:
        marker = " (default)" if name == default_v else ""
        suffix = f" - {desc}" if desc else ""
        typer.echo(f"- {name}{marker}{suffix}")


@app.command()
def validate(project_file: Path) -> None:
    """Validate a project script JSON against schema v3.0."""
    spec = ProjectSpec.from_json_file(project_file)
    v = spec.video
    typer.echo(
        f"OK: '{spec.title}' ({len(spec.beats)} beats, style={spec.world.style}, "
        f"{v.width}x{v.height}@{v.fps}fps)"
    )


@app.command()
def init(output: Path = Path("projects/demo.json")) -> None:
    """Create a starter YouTube Shorts v3.0 project JSON."""
    sample = {
        "schema_version": "3.0",
        "title": "ClipForge Shorts Starter",
        "video": {
            "width": 1080,
            "height": 1920,
            "fps": 30,
            "quality": "preview",
            "background": "#87ceeb",
            "seed": 42,
        },
        "audio": {"caption_mode": "burn-in"},
        "world": {
            "style": "cozy_stylized",
            "kit": "garden_yard",
            "watermark": "@ClipForge3D",
            "props": [
                {"id": "bed", "kind": "raised_bed", "location": [0.0, 0.0, 0.0]},
            ],
        },
        "beats": [
            {
                "id": "intro",
                "narration": {
                    "text": "Chào mừng đến với {yellow:ClipForge} phiên bản Shorts 3D.",
                    "voice": "default",
                    "speed": 1.0,
                    "pause_after": 0.3,
                },
                "camera": {"preset": "isometric", "transition": "cut"},
                "actions": [
                    {
                        "type": "spawn",
                        "target_id": "plant",
                        "entrance": "pop",
                        "prop": {
                            "id": "plant",
                            "kind": "strawberry_plant",
                            "location": [0.0, 0.0, 0.65],
                        },
                    }
                ],
                "sfx": [{"sound": "pop", "offset": 0.1}],
            }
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
    """Synthesize narration audio and generate ASS + SRT subtitles without rendering video."""
    cfg = RuntimeConfig.detect()
    spec = ProjectSpec.from_json_file(project_file)
    engine = VieNeuTTS(cache_dir=cfg.cache_dir, mode=mode)
    try:
        _, clips, total = build_timeline(spec, engine)
    finally:
        engine.close()
    out_dir = cfg.cache_dir / project_slug(project_file)
    ass_path = write_ass(clips, out_dir / "captions.ass", spec.video.width, spec.video.height)
    srt_path = write_srt(clips, out_dir / "captions.srt")
    typer.echo(
        f"Generated {len(clips)} audio clips ({total:.2f}s). ASS: {ass_path} | SRT: {srt_path}"
    )


@app.command("preview-assets")
def preview_assets_cmd(
    target: Annotated[Path | None, typer.Argument()] = None,
    kinds: Annotated[
        str,
        typer.Option(help="Comma-separated procedural kinds (e.g. strawberry_plant,bird,fish)"),
    ] = "",
    style: Literal["cozy_stylized", "toon_outline"] = "cozy_stylized",
    output: Path = Path("output/asset_sheet.png"),
) -> None:
    """Build custom `assets.py` (if any) and render 4-angle asset contact sheet PNG."""
    cfg = RuntimeConfig.detect()
    kind_list = [k for k in kinds.split(",") if k.strip()] if kinds else None
    sheet = generate_assets_preview(
        target=target,
        kinds=kind_list,
        output_png=output,
        config=cfg,
        style=style,
    )
    typer.echo(f"Asset contact sheet saved: {sheet}")


@app.command("preview-beats")
def preview_beats_cmd(
    project_file: Path,
    output: Path = Path("output/storyboard_sheet.png"),
    tts_mode: Literal["auto", "vieneu", "mock"] = "mock",
) -> None:
    """Render 1 keyframe per beat with Shorts safe-zone guides into a contact sheet PNG."""
    cfg = RuntimeConfig.detect()
    sheet = generate_beats_preview(
        project_path=project_file,
        output_png=output,
        config=cfg,
        tts_mode=tts_mode,
    )
    typer.echo(f"Storyboard preview saved: {sheet}")


@app.command()
def render(
    project_file: Path,
    output: Path = Path("output/demo.mp4"),
    tts_mode: Literal["auto", "vieneu", "mock"] = "auto",
    blend_only: bool = False,
    draft: bool = False,
    beat: str | None = None,
) -> None:
    """Render a project JSON to MP4 using VieNeu-TTS, Blender, Pillow, and FFmpeg."""
    cfg = RuntimeConfig.detect()
    result = run_pipeline(
        project_path=project_file,
        output_path=output,
        config=cfg,
        tts_mode=tts_mode,
        save_blend_only=blend_only,
        draft=draft,
        only_beat=beat,
    )
    typer.echo(
        f"Done: {result.output_path} ({result.beat_count} beats, {result.total_duration:.2f}s)"
    )


if __name__ == "__main__":
    app()
