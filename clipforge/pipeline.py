"""End-to-end ClipForge v3.0 pipeline: validate, TTS, timeline, Blender, Overlays, FFmpeg."""

from __future__ import annotations

import json
import math
import shutil
import struct
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from clipforge.blender.runner import render_with_blender
from clipforge.composer import OverlayCardClip, SfxClip, compose_video
from clipforge.config import RuntimeConfig
from clipforge.schema import ProjectSpec, PropSpec
from clipforge.tts.captions import write_ass
from clipforge.tts.vieneu import SpeechClip, VieNeuTTS, write_srt


def project_slug(project_path: Path) -> str:
    resolved = project_path.resolve()
    if resolved.stem == "project" and resolved.parent.name:
        return resolved.parent.name
    return resolved.stem


@dataclass(frozen=True)
class RenderResult:
    output_path: Path
    srt_path: Path | None
    total_duration: float
    beat_count: int


_BUILTIN_AUDIO_MAP: dict[str, str] = {
    "whoosh": "assets/audio/whoosh-transition.wav",
    "chime": "assets/audio/chime-notify.wav",
    "impact": "assets/audio/impact-cinematic.wav",
    "ambient_bed": "assets/audio/ambient-bed.wav",
    "ambient_deep": "assets/audio/ambient-deep.wav",
    "ambient_warm": "assets/audio/ambient-warm.wav",
}


def _synthesize_procedural_sfx(kind: str, out_wav: Path, sample_rate: int = 24000) -> Path:
    """Synthesize clean offline UI/object SFX ('pop', 'drop', 'buzz', 'water') on demand."""
    if out_wav.is_file():
        return out_wav
    out_wav.parent.mkdir(parents=True, exist_ok=True)

    if kind == "pop":
        duration, f0, f1, amp = 0.09, 260.0, 680.0, 11000
    elif kind == "drop":
        duration, f0, f1, amp = 0.13, 360.0, 115.0, 11000
    elif kind in ("buzz", "wrong"):
        duration, f0, f1, amp = 0.24, 155.0, 145.0, 9500
    else:  # water / drip / default plink
        duration, f0, f1, amp = 0.10, 580.0, 960.0, 9000

    n = max(1, int(duration * sample_rate))
    phase = 0.0
    frames = bytearray()
    for i in range(n):
        progress = i / float(n)
        freq = f0 + (f1 - f0) * progress
        phase += 2.0 * math.pi * freq / sample_rate
        env = min(1.0, progress / 0.08) * ((1.0 - progress) ** 1.7)
        val = math.sin(phase)
        if kind in ("buzz", "wrong"):
            val = 0.65 * val + 0.35 * math.sin(phase * 2.03)
        sample = max(-32767, min(32767, int(amp * env * val)))
        frames.extend(struct.pack("<h", sample))

    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(bytes(frames))
    return out_wav


def resolve_sfx_path(
    sound: str,
    cache_dir: Path,
    project_dir: Path | None = None,
) -> Path | None:
    mapped = _BUILTIN_AUDIO_MAP.get(sound, sound)
    candidates = [Path(mapped)]
    if project_dir is not None:
        candidates.insert(0, project_dir / mapped)
    for cand in candidates:
        if cand.is_file():
            return cand.resolve()

    if sound in ("pop", "drop", "buzz", "wrong", "water", "drip"):
        return _synthesize_procedural_sfx(sound, cache_dir / "sfx" / f"{sound}.wav")
    return None


def _resolve_prop_paths(prop: PropSpec, project_dir: Path | None) -> dict:
    dumped = prop.model_dump()
    raw_mp = dumped.get("model_path")
    if raw_mp and project_dir is not None and not Path(raw_mp).is_absolute():
        rel_cand = project_dir / raw_mp
        if rel_cand.is_file() or not Path(raw_mp).is_file():
            dumped["model_path"] = str(rel_cand.resolve())
        else:
            dumped["model_path"] = str(Path(raw_mp).resolve())
    return dumped


def build_timeline(
    project: ProjectSpec,
    tts: VieNeuTTS,
    project_dir: Path | None = None,
) -> tuple[dict, list[SpeechClip], float]:
    """Run TTS for narrated beats and compute non-overlapping frame ranges + event timings."""
    fps = project.video.fps
    current_time = 0.0
    next_start_frame = 1
    speech_clips: list[SpeechClip] = []
    resolved_beats: list[dict] = []
    sfx_events: list[dict] = []
    overlay_events: list[dict] = []

    for beat in project.beats:
        beat_duration = beat.duration or 3.0
        if beat.narration:
            clip = tts.synthesize(beat.id, beat.narration)
            aligned = SpeechClip(
                shot_id=clip.shot_id,
                text=clip.text,
                wav_path=clip.wav_path,
                duration_seconds=clip.duration_seconds,
                start_seconds=current_time,
                raw_text=clip.raw_text,
            )
            speech_clips.append(aligned)
            narration_total = clip.duration_seconds + beat.narration.pause_after
            beat_duration = max(beat.duration or 0.0, narration_total)

        start_frame = next_start_frame
        end_frame = max(start_frame + 1, int(round((current_time + beat_duration) * fps)))
        next_start_frame = end_frame + 1

        actions_dump: list[dict] = []
        for act in beat.actions:
            act_dict = act.model_dump()
            if act.prop is not None:
                act_dict["prop"] = _resolve_prop_paths(act.prop, project_dir)
            actions_dump.append(act_dict)

        for ov in beat.overlays:
            ov_start = current_time + min(ov.offset, max(0.0, beat_duration - 0.1))
            ov_dur = ov.duration if ov.duration is not None else max(0.2, beat_duration - ov.offset)
            ov_end = min(current_time + beat_duration, ov_start + ov_dur)
            overlay_events.append(
                {
                    "beat_id": beat.id,
                    "kind": ov.kind,
                    "text": ov.text,
                    "secondary_text": ov.secondary_text,
                    "position": ov.position,
                    "start_seconds": round(ov_start, 3),
                    "end_seconds": round(max(ov_start + 0.1, ov_end), 3),
                }
            )

        for sfx in beat.sfx:
            sfx_events.append(
                {
                    "beat_id": beat.id,
                    "sound": sfx.sound,
                    "start_seconds": round(current_time + sfx.offset, 3),
                    "volume": sfx.volume,
                }
            )

        resolved_beats.append(
            {
                "id": beat.id,
                "start_frame": start_frame,
                "end_frame": end_frame,
                "start_seconds": round(current_time, 3),
                "duration": round(beat_duration, 3),
                "environment": beat.environment,
                "camera": beat.camera.model_dump(),
                "actions": actions_dump,
            }
        )
        current_time += beat_duration

    world_dump = project.world.model_dump()
    world_dump["props"] = [_resolve_prop_paths(p, project_dir) for p in project.world.props]

    plan = {
        "schema_version": project.schema_version,
        "title": project.title,
        "video": project.video.model_dump(),
        "world": world_dump,
        "beats": resolved_beats,
        "overlay_events": overlay_events,
        "sfx_events": sfx_events,
    }
    return plan, speech_clips, current_time


def run_pipeline(
    project_path: Path,
    output_path: Path,
    config: RuntimeConfig,
    tts_mode: Literal["auto", "vieneu", "mock"] = "auto",
    save_blend_only: bool = False,
    draft: bool = False,
    only_beat: str | None = None,
) -> RenderResult:
    project = ProjectSpec.from_json_file(project_path)
    if draft:
        project.video.quality = "draft"

    if not config.blender_path:
        raise RuntimeError("Blender not found. Install Blender or set CLIPFORGE_BLENDER_PATH.")

    project_dir = project_path.resolve().parent
    work_dir = config.cache_dir / project_slug(project_path)
    work_dir.mkdir(parents=True, exist_ok=True)

    tts = VieNeuTTS(cache_dir=config.cache_dir, mode=tts_mode)
    try:
        plan, speech_clips, total_duration = build_timeline(project, tts, project_dir=project_dir)
    finally:
        tts.close()

    if only_beat is not None:
        matched = [b for b in plan["beats"] if b["id"] == only_beat]
        if not matched:
            raise ValueError(f"Beat '{only_beat}' not found in {project_path}")
        plan["render_range"] = {
            "start_frame": matched[0]["start_frame"],
            "end_frame": matched[0]["end_frame"],
        }

    plan_path = work_dir / "timeline.json"
    plan_path.write_text(json.dumps(plan, indent=2, ensure_ascii=False), encoding="utf-8")

    srt_path: Path | None = None
    ass_path: Path | None = None
    if speech_clips:
        srt_path = write_srt(speech_clips, work_dir / "captions.srt")
        ass_path = write_ass(
            speech_clips,
            work_dir / "captions.ass",
            width=project.video.width,
            height=project.video.height,
        )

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
            srt_path=ass_path or srt_path,
            total_duration=total_duration,
            beat_count=len(project.beats),
        )

    if not config.ffmpeg_path:
        raise RuntimeError("FFmpeg not found. Install FFmpeg or set CLIPFORGE_FFMPEG_PATH.")

    frames_dir = work_dir / "frames"
    shutil.rmtree(frames_dir, ignore_errors=True)
    render_with_blender(
        blender_path=config.blender_path,
        plan_json_path=plan_path,
        output_video_path=frames_dir,
    )

    sfx_clips: list[SfxClip] = []
    for ev in plan["sfx_events"]:
        wav = resolve_sfx_path(ev["sound"], config.cache_dir, project_dir=project_dir)
        if wav is not None:
            sfx_clips.append(
                SfxClip(wav_path=wav, start_seconds=ev["start_seconds"], volume=ev["volume"])
            )

    overlay_cards: list[OverlayCardClip] = []
    if plan["overlay_events"]:
        try:
            from clipforge.overlays import render_overlay_cards

            overlay_cards = render_overlay_cards(
                overlay_events=plan["overlay_events"],
                out_dir=work_dir / "overlays",
                width=project.video.width,
                height=project.video.height,
                watermark=project.world.watermark,
                total_duration=total_duration,
            )
        except ImportError:
            pass
    elif project.world.watermark:
        try:
            from clipforge.overlays import render_overlay_cards

            overlay_cards = render_overlay_cards(
                overlay_events=[],
                out_dir=work_dir / "overlays",
                width=project.video.width,
                height=project.video.height,
                watermark=project.world.watermark,
                total_duration=total_duration,
            )
        except ImportError:
            pass

    subtitle_file = ass_path if project.audio.caption_mode == "burn-in" else srt_path
    final_path = compose_video(
        ffmpeg_path=config.ffmpeg_path,
        video_path=frames_dir,
        output_path=output_path,
        speech_clips=speech_clips,
        audio_settings=project.audio,
        srt_path=subtitle_file,
        sfx_clips=sfx_clips,
        overlay_cards=overlay_cards,
        fps=project.video.fps,
        width=project.video.width,
        height=project.video.height,
    )

    return RenderResult(
        output_path=final_path,
        srt_path=subtitle_file,
        total_duration=total_duration,
        beat_count=len(project.beats),
    )
