"""FFmpeg video, 2D PNG overlays, ASS/SRT subtitles, SFX, and ducked BGM composition."""

from __future__ import annotations

import subprocess
from dataclasses import dataclass
from pathlib import Path

from clipforge.schema import AudioSettings
from clipforge.tts.vieneu import SpeechClip


@dataclass(frozen=True)
class SfxClip:
    wav_path: Path
    start_seconds: float
    volume: float = 0.7


@dataclass(frozen=True)
class OverlayCardClip:
    png_path: Path
    start_seconds: float
    end_seconds: float


def _escape_subtitle_filter_path(path: Path) -> str:
    # FFmpeg subtitles/ass filter on Windows requires forward slashes and escaped colons
    raw = path.resolve().as_posix()
    return raw.replace(":", r"\:").replace("'", r"\'")


def build_ffmpeg_args(
    ffmpeg_path: Path,
    video_path: Path,
    output_path: Path,
    speech_clips: list[SpeechClip],
    audio_settings: AudioSettings,
    srt_path: Path | None = None,
    sfx_clips: list[SfxClip] | None = None,
    overlay_cards: list[OverlayCardClip] | None = None,
    fps: int | None = None,
    width: int | None = None,
    height: int | None = None,
    crf: int = 20,
    preset: str = "medium",
) -> list[str]:
    args: list[str] = [str(ffmpeg_path), "-y"]
    if video_path.is_dir():
        args.extend(["-framerate", str(fps or 30), "-i", str(video_path / "frame_%04d.png")])
    else:
        args.extend(["-i", str(video_path)])

    input_idx = 1
    filter_parts: list[str] = []

    # Normalize 3D frame resolution (e.g. draft/preview percentage renders) before 2D cards & ASS
    v_current = "0:v"
    if width and height:
        filter_parts.append(f"[0:v]scale={width}:{height}:flags=lanczos[vscaled]")
        v_current = "[vscaled]"

    for card_idx, card in enumerate(overlay_cards or []):
        if not card.png_path.is_file():
            continue
        args.extend(["-i", str(card.png_path)])
        v_next = f"vovl{card_idx}"
        start_s = max(0.0, card.start_seconds)
        end_s = max(start_s + 0.05, card.end_seconds)
        src = f"[{v_current}]" if not v_current.startswith("[") else v_current
        filter_parts.append(
            f"{src}[{input_idx}:v]overlay=0:0:enable='between(t,{start_s:.3f},{end_s:.3f})'[{v_next}]"
        )
        v_current = f"[{v_next}]"
        input_idx += 1

    # Video subtitle burn-in (.ass preferred for Shorts 1-3 word karaoke, .srt supported)
    if srt_path and srt_path.is_file() and audio_settings.caption_mode == "burn-in":
        escaped = _escape_subtitle_filter_path(srt_path)
        src = f"[{v_current}]" if not v_current.startswith("[") else v_current
        if srt_path.suffix.lower() == ".ass":
            filter_parts.append(f"{src}ass='{escaped}'[vout]")
        else:
            filter_parts.append(
                f"{src}subtitles='{escaped}':force_style='Fontsize=20,PrimaryColour=&HFFFFFF&,"
                f"OutlineColour=&H000000&,Outline=2,MarginV=40'[vout]"
            )
        v_current = "[vout]"

    # Speech tracks
    speech_labels: list[str] = []
    for clip in speech_clips:
        args.extend(["-i", str(clip.wav_path)])
        delay_ms = max(0, int(round(clip.start_seconds * 1000)))
        label = f"sp{input_idx}"
        filter_parts.append(f"[{input_idx}:a]adelay={delay_ms}|{delay_ms}[{label}]")
        speech_labels.append(f"[{label}]")
        input_idx += 1

    speech_bus: str | None = None
    if len(speech_labels) == 1:
        speech_bus = speech_labels[0]
    elif len(speech_labels) > 1:
        joined = "".join(speech_labels)
        filter_parts.append(
            f"{joined}amix=inputs={len(speech_labels)}:normalize=0:dropout_transition=0[spbus]"
        )
        speech_bus = "[spbus]"

    # Event SFX tracks
    sfx_labels: list[str] = []
    for sfx in sfx_clips or []:
        if not sfx.wav_path.is_file():
            continue
        args.extend(["-i", str(sfx.wav_path)])
        delay_ms = max(0, int(round(sfx.start_seconds * 1000)))
        label = f"sfx{input_idx}"
        filter_parts.append(
            f"[{input_idx}:a]volume={sfx.volume:.2f},adelay={delay_ms}|{delay_ms}[{label}]"
        )
        sfx_labels.append(f"[{label}]")
        input_idx += 1

    # BGM with optional auto-ducking under speech
    bgm_bus: str | None = None
    if audio_settings.bgm_path:
        bgm = Path(audio_settings.bgm_path)
        if bgm.is_file():
            args.extend(["-stream_loop", "-1", "-i", str(bgm)])
            raw_bgm = f"bgm{input_idx}"
            filter_parts.append(f"[{input_idx}:a]volume={audio_settings.bgm_volume:.2f}[{raw_bgm}]")
            input_idx += 1
            if speech_bus is not None:
                filter_parts.append(f"{speech_bus}asplit=2[spmain][spsc]")
                filter_parts.append(
                    f"[{raw_bgm}][spsc]sidechaincompress="
                    f"threshold=0.025:ratio=4:attack=25:release=280[bgmduck]"
                )
                speech_bus = "[spmain]"
                bgm_bus = "[bgmduck]"
            else:
                bgm_bus = f"[{raw_bgm}]"

    # Master audio mix
    mix_inputs = [bus for bus in (speech_bus, *sfx_labels, bgm_bus) if bus is not None]
    a_map: str | None = None
    if len(mix_inputs) == 1:
        a_map = mix_inputs[0]
    elif len(mix_inputs) > 1:
        joined = "".join(mix_inputs)
        # Looping BGM ends with the primary speech/video stream via -shortest
        duration_mode = "first" if bgm_bus is not None and speech_bus is not None else "longest"
        filter_parts.append(
            f"{joined}amix=inputs={len(mix_inputs)}:duration={duration_mode}:normalize=0[aout]"
        )
        a_map = "[aout]"

    if filter_parts:
        args.extend(["-filter_complex", ";".join(filter_parts)])

    args.extend(["-map", v_current])
    if a_map:
        args.extend(["-map", a_map])

    if (
        srt_path
        and srt_path.is_file()
        and audio_settings.caption_mode == "soft"
        and srt_path.suffix.lower() == ".srt"
    ):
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
    sfx_clips: list[SfxClip] | None = None,
    overlay_cards: list[OverlayCardClip] | None = None,
    fps: int | None = None,
    width: int | None = None,
    height: int | None = None,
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
        sfx_clips=sfx_clips,
        overlay_cards=overlay_cards,
        fps=fps,
        width=width,
        height=height,
        crf=crf,
        preset=preset,
    )
    result = subprocess.run(args, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise RuntimeError(f"FFmpeg failed (code {result.returncode}):\n{result.stderr[-1200:]}")
    return output_path
