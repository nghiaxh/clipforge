"""FFmpeg video/audio/subtitle composition."""

from __future__ import annotations

import subprocess
from pathlib import Path

from clipforge.schema import AudioSettings
from clipforge.tts.vieneu import SpeechClip


def _escape_srt_filter_path(path: Path) -> str:
    # FFmpeg subtitles filter on Windows requires forward slashes and escaped colons
    raw = path.resolve().as_posix()
    return raw.replace(":", r"\:").replace("'", r"\'")


def build_ffmpeg_args(
    ffmpeg_path: Path,
    video_path: Path,
    output_path: Path,
    speech_clips: list[SpeechClip],
    audio_settings: AudioSettings,
    srt_path: Path | None = None,
    fps: int | None = None,
    crf: int = 20,
    preset: str = "medium",
) -> list[str]:
    args: list[str] = [str(ffmpeg_path), "-y"]
    if video_path.is_dir():
        args.extend(["-framerate", str(fps or 30), "-i", str(video_path / "frame_%04d.png")])
    else:
        args.extend(["-i", str(video_path)])

    input_idx = 1
    audio_labels: list[str] = []
    filter_parts: list[str] = []

    for clip in speech_clips:
        args.extend(["-i", str(clip.wav_path)])
        delay_ms = int(round(clip.start_seconds * 1000))
        label = f"v{input_idx}"
        filter_parts.append(f"[{input_idx}:a]adelay={delay_ms}|{delay_ms}[{label}]")
        audio_labels.append(f"[{label}]")
        input_idx += 1

    if audio_settings.bgm_path:
        bgm = Path(audio_settings.bgm_path)
        if bgm.is_file():
            args.extend(["-stream_loop", "-1", "-i", str(bgm)])
            label = f"bgm{input_idx}"
            filter_parts.append(
                f"[{input_idx}:a]volume={audio_settings.bgm_volume:.2f}[{label}]"
            )
            audio_labels.append(f"[{label}]")
            input_idx += 1

    # Video filter (burn-in subtitles)
    v_map = "0:v"
    if srt_path and srt_path.is_file() and audio_settings.caption_mode == "burn-in":
        escaped = _escape_srt_filter_path(srt_path)
        filter_parts.append(
            f"[0:v]subtitles='{escaped}':force_style='Fontsize=20,PrimaryColour=&HFFFFFF&,"
            f"OutlineColour=&H000000&,Outline=2,MarginV=40'[vout]"
        )
        v_map = "[vout]"

    # Audio mix
    a_map: str | None = None
    if len(audio_labels) == 1:
        a_map = audio_labels[0]
    elif len(audio_labels) > 1:
        joined = "".join(audio_labels)
        filter_parts.append(
            f"{joined}amix=inputs={len(audio_labels)}:duration=longest:dropout_transition=2[aout]"
        )
        a_map = "[aout]"

    if filter_parts:
        args.extend(["-filter_complex", ";".join(filter_parts)])

    args.extend(["-map", v_map])
    if a_map:
        args.extend(["-map", a_map])

    if srt_path and srt_path.is_file() and audio_settings.caption_mode == "soft":
        args.extend(["-i", str(srt_path), "-map", f"{input_idx}:s", "-c:s", "mov_text"])

    args.extend(
        [
            "-c:v",
            "libx264",
            "-preset",
            preset,
            "-crf",
            str(crf),
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
        ]
    )
    if a_map:
        args.extend(["-c:a", "aac", "-b:a", "192k", "-shortest"])

    args.append(str(output_path))
    return args


def compose_video(
    ffmpeg_path: Path,
    video_path: Path,
    output_path: Path,
    speech_clips: list[SpeechClip],
    audio_settings: AudioSettings,
    srt_path: Path | None = None,
    fps: int | None = None,
    crf: int = 20,
    preset: str = "medium",
) -> Path:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    args = build_ffmpeg_args(
        ffmpeg_path=ffmpeg_path,
        video_path=video_path,
        output_path=output_path,
        speech_clips=speech_clips,
        audio_settings=audio_settings,
        srt_path=srt_path,
        fps=fps,
        crf=crf,
        preset=preset,
    )
    result = subprocess.run(args, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise RuntimeError(f"FFmpeg failed (code {result.returncode}):\n{result.stderr[-1000:]}")
    return output_path
