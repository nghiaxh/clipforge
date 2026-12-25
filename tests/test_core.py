"""Unit tests for ClipForge Python core."""

from pathlib import Path

from clipforge.composer import build_ffmpeg_args
from clipforge.schema import AudioSettings, ProjectSpec
from clipforge.tts.vieneu import SpeechClip, VieNeuTTS, format_srt_timestamp, write_srt


def test_schema_validation_and_defaults() -> None:
    spec = ProjectSpec.model_validate(
        {
            "title": "Test Video",
            "shots": [
                {
                    "id": "s1",
                    "narration": {"text": "Xin chào thế giới"},
                }
            ],
        }
    )
    assert spec.video.width == 1080
    assert spec.video.fps == 30
    assert len(spec.shots) == 1


def test_srt_timestamp_formatting() -> None:
    assert format_srt_timestamp(0.0) == "00:00:00,000"
    assert format_srt_timestamp(65.432) == "00:01:05,432"


def test_tts_mock_and_srt_output(tmp_path: Path) -> None:
    spec = ProjectSpec.model_validate(
        {
            "title": "TTS Test",
            "shots": [{"id": "s1", "narration": {"text": "Kiểm tra giọng đọc"}}],
        }
    )
    tts = VieNeuTTS(cache_dir=tmp_path, mode="mock")
    clip = tts.synthesize("s1", spec.shots[0].narration)  # type: ignore[arg-type]
    assert clip.wav_path.exists()
    assert clip.duration_seconds > 0.5

    srt = write_srt([clip], tmp_path / "out.srt")
    content = srt.read_text(encoding="utf-8")
    assert "Kiểm tra giọng đọc" in content
    assert "00:00:00,000 -->" in content


def test_ffmpeg_args_builder(tmp_path: Path) -> None:
    wav = tmp_path / "voice.wav"
    wav.write_bytes(b"")
    srt = tmp_path / "sub.srt"
    srt.write_text("1\n00:00:00,000 --> 00:00:01,000\nHi\n", encoding="utf-8")

    args = build_ffmpeg_args(
        ffmpeg_path=Path("ffmpeg"),
        video_path=tmp_path / "raw.mp4",
        output_path=tmp_path / "final.mp4",
        speech_clips=[SpeechClip("s1", "Hi", wav, 1.0, 0.0)],
        audio_settings=AudioSettings(caption_mode="burn-in"),
        srt_path=srt,
    )
    assert "-c:v" in args
    assert "libx264" in args
    assert "-c:a" in args
    assert "aac" in args
