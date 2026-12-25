"""Unit and FFmpeg integration tests for ClipForge Python core."""

import os
import subprocess
import sys
from pathlib import Path

import pytest
from PIL import Image

from clipforge.composer import OverlayCardClip, SfxClip, build_ffmpeg_args, compose_video
from clipforge.config import RuntimeConfig
from clipforge.schema import AudioSettings, ProjectSpec
from clipforge.tts.captions import write_ass
from clipforge.tts.vieneu import (
    SpeechClip,
    VieNeuTTS,
    _write_tone_wav,
    format_srt_timestamp,
    write_srt,
)


def test_schema_validation_and_defaults() -> None:
    spec = ProjectSpec.model_validate(
        {
            "title": "Test Video",
            "beats": [
                {
                    "id": "b1",
                    "narration": {"text": "Xin chào thế giới"},
                }
            ],
        }
    )
    assert spec.video.width == 1080
    assert spec.video.fps == 30
    assert len(spec.beats) == 1


def test_srt_timestamp_formatting() -> None:
    assert format_srt_timestamp(0.0) == "00:00:00,000"
    assert format_srt_timestamp(65.432) == "00:01:05,432"


def test_vieneu_sdk_voices_discovery() -> None:
    assert VieNeuTTS.is_available() is True
    default_voice, presets = VieNeuTTS.list_builtin_voices()
    assert default_voice is not None
    assert len(presets) >= 5


def test_tts_mock_strips_markup_and_preserves_raw_text(tmp_path: Path) -> None:
    spec = ProjectSpec.model_validate(
        {
            "title": "TTS Test",
            "beats": [
                {
                    "id": "b1",
                    "narration": {"text": "Kiểm tra {yellow:giọng đọc} *mới*"},
                }
            ],
        }
    )
    tts = VieNeuTTS(cache_dir=tmp_path, mode="mock")
    clip = tts.synthesize("b1", spec.beats[0].narration)  # type: ignore[arg-type]
    assert clip.wav_path.exists()
    assert clip.text == "Kiểm tra giọng đọc mới"
    assert "{yellow:giọng đọc}" in clip.raw_text
    assert clip.duration_seconds > 0.5

    srt = write_srt([clip], tmp_path / "out.srt")
    content = srt.read_text(encoding="utf-8")
    assert "Kiểm tra giọng đọc mới" in content
    assert "{yellow:" not in content


def test_ffmpeg_args_builder_with_ass_sfx_and_ducked_bgm(tmp_path: Path) -> None:
    wav = tmp_path / "voice.wav"
    wav.write_bytes(b"0")
    bgm = tmp_path / "bgm.wav"
    bgm.write_bytes(b"0")
    sfx = tmp_path / "pop.wav"
    sfx.write_bytes(b"0")
    ass = tmp_path / "sub.ass"
    ass.write_text("[Script Info]\n", encoding="utf-8")

    args = build_ffmpeg_args(
        ffmpeg_path=Path("ffmpeg"),
        video_path=tmp_path / "raw.mp4",
        output_path=tmp_path / "final.mp4",
        speech_clips=[SpeechClip("s1", "Hi", wav, 1.0, 0.0)],
        audio_settings=AudioSettings(bgm_path=str(bgm), bgm_volume=0.25, caption_mode="burn-in"),
        srt_path=ass,
        sfx_clips=[SfxClip(wav_path=sfx, start_seconds=0.3, volume=0.8)],
    )
    joined = " ".join(args)
    assert "ass=" in joined
    assert "sidechaincompress=" in joined
    assert "sfx" in joined


def test_real_ffmpeg_compose_with_ass_overlays_sfx_and_bgm(tmp_path: Path) -> None:
    cfg = RuntimeConfig.detect()
    if not cfg.ffmpeg_path:
        pytest.skip("FFmpeg not installed")

    frames_dir = tmp_path / "frames"
    frames_dir.mkdir()
    for idx in range(1, 16):
        img = Image.new("RGB", (360, 640), color=(20, 40, 70))
        img.save(frames_dir / f"frame_{idx:04d}.png")

    card_png = tmp_path / "card.png"
    overlay_img = Image.new("RGBA", (360, 640), color=(0, 0, 0, 0))
    for x in range(60, 300):
        for y in range(60, 120):
            overlay_img.putpixel((x, y), (255, 220, 40, 230))
    overlay_img.save(card_png)

    speech_wav = tmp_path / "speech.wav"
    _write_tone_wav(speech_wav, duration=0.8)
    sfx_wav = tmp_path / "sfx.wav"
    _write_tone_wav(sfx_wav, duration=0.2)
    bgm_wav = tmp_path / "bgm.wav"
    _write_tone_wav(bgm_wav, duration=0.5)

    clip = SpeechClip(
        shot_id="b1",
        text="Lót lớp rơm khô dưới gốc.",
        wav_path=speech_wav,
        duration_seconds=0.8,
        start_seconds=0.0,
        raw_text="Lót {yellow:lớp rơm khô} dưới gốc.",
    )
    ass_path = write_ass([clip], tmp_path / "captions.ass", width=360, height=640)
    out_mp4 = tmp_path / "out.mp4"

    compose_video(
        ffmpeg_path=cfg.ffmpeg_path,
        video_path=frames_dir,
        output_path=out_mp4,
        speech_clips=[clip],
        audio_settings=AudioSettings(
            bgm_path=str(bgm_wav),
            bgm_volume=0.2,
            caption_mode="burn-in",
        ),
        srt_path=ass_path,
        sfx_clips=[SfxClip(wav_path=sfx_wav, start_seconds=0.1, volume=0.6)],
        overlay_cards=[OverlayCardClip(png_path=card_png, start_seconds=0.0, end_seconds=0.5)],
        fps=15,
        preset="ultrafast",
    )
    assert out_mp4.is_file()
    assert out_mp4.stat().st_size > 1000


def test_cli_outputs_vietnamese_cleanly_under_cp1252_pipe() -> None:
    env = {**os.environ, "PYTHONIOENCODING": "cp1252", "PYTHONUTF8": "0"}
    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "clipforge.cli",
            "validate",
            "projects/rice_fish_shorts/project.json",
        ],
        capture_output=True,
        env=env,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr.decode("utf-8", errors="replace")
    assert "Nuôi cá trong ruộng lúa".encode() in proc.stdout
