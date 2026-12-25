"""End-to-end ClipForge pipeline: validate -> TTS -> Blender -> FFmpeg."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from clipforge.blender.runner import render_with_blender
from clipforge.composer import compose_video
from clipforge.config import RuntimeConfig
from clipforge.schema import ProjectSpec
from clipforge.tts.vieneu import SpeechClip, VieNeuTTS, write_srt


@dataclass(frozen=True)
class RenderResult:
    output_path: Path
    srt_path: Path | None
    total_duration: float
    shot_count: int


def build_timeline(
    project: ProjectSpec,
    tts: VieNeuTTS,
) -> tuple[dict, list[SpeechClip], float]:
    """Run TTS for narrated shots and compute exact frame ranges."""
    fps = project.video.fps
    current_time = 0.0
    speech_clips: list[SpeechClip] = []
    resolved_shots: list[dict] = []

    for shot in project.shots:
        shot_duration = shot.duration or 3.0
        if shot.narration:
            clip = tts.synthesize(shot.id, shot.narration)
            aligned = SpeechClip(
                shot_id=clip.shot_id,
                text=clip.text,
                wav_path=clip.wav_path,
                duration_seconds=clip.duration_seconds,
                start_seconds=current_time,
            )
            speech_clips.append(aligned)
            narration_total = clip.duration_seconds + shot.narration.pause_after
            shot_duration = max(shot.duration or 0.0, narration_total)

        start_frame = int(round(current_time * fps)) + 1
        end_frame = max(start_frame + 1, int(round((current_time + shot_duration) * fps)))
        resolved_shots.append(
            {
                "id": shot.id,
                "start_frame": start_frame,
                "end_frame": end_frame,
                "duration": shot_duration,
                "visual": shot.visual.model_dump(),
            }
        )
        current_time += shot_duration

    plan = {
        "title": project.title,
        "video": project.video.model_dump(),
        "shots": resolved_shots,
    }
    return plan, speech_clips, current_time


def run_pipeline(
    project_path: Path,
    output_path: Path,
    config: RuntimeConfig,
    tts_mode: Literal["auto", "vieneu", "mock"] = "auto",
    save_blend_only: bool = False,
) -> RenderResult:
    project = ProjectSpec.from_json_file(project_path)
    if not config.blender_path:
        raise RuntimeError(
            "Blender not found. Install Blender or set CLIPFORGE_BLENDER_PATH."
        )

    work_dir = config.cache_dir / project_path.stem
    work_dir.mkdir(parents=True, exist_ok=True)

    tts = VieNeuTTS(cache_dir=config.cache_dir, mode=tts_mode)
    plan, speech_clips, total_duration = build_timeline(project, tts)

    plan_path = work_dir / "timeline.json"
    plan_path.write_text(json.dumps(plan, indent=2, ensure_ascii=False), encoding="utf-8")

    srt_path: Path | None = None
    if speech_clips:
        srt_path = write_srt(speech_clips, work_dir / "captions.srt")

    if save_blend_only:
        blend_out = output_path.with_suffix(".blend")
        render_with_blender(
            blender_path=config.blender_path,
            plan_json_path=plan_path,
            output_video_path=output_path,
            save_blend_path=blend_out,
        )
        return RenderResult(
            output_path=blend_out,
            srt_path=srt_path,
            total_duration=total_duration,
            shot_count=len(project.shots),
        )

    if not config.ffmpeg_path:
        raise RuntimeError(
            "FFmpeg not found. Install FFmpeg or set CLIPFORGE_FFMPEG_PATH."
        )

    frames_dir = work_dir / "frames"
    render_with_blender(
        blender_path=config.blender_path,
        plan_json_path=plan_path,
        output_video_path=frames_dir,
    )

    final_path = compose_video(
        ffmpeg_path=config.ffmpeg_path,
        video_path=frames_dir,
        output_path=output_path,
        speech_clips=speech_clips,
        audio_settings=project.audio,
        srt_path=srt_path,
        fps=project.video.fps,
    )

    return RenderResult(
        output_path=final_path,
        srt_path=srt_path,
        total_duration=total_duration,
        shot_count=len(project.shots),
    )
