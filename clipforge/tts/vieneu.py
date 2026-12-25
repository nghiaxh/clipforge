"""VieNeu Python SDK (`vieneu`) adapter with deterministic caching and subtitle support."""

from __future__ import annotations

import hashlib
import json
import math
import os
import shlex
import struct
import subprocess
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

from clipforge.schema import NarrationSpec
from clipforge.tts.captions import strip_caption_tags


@dataclass(frozen=True)
class SpeechClip:
    shot_id: str
    text: str
    wav_path: Path
    duration_seconds: float
    start_seconds: float = 0.0
    raw_text: str = ""


def format_srt_timestamp(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    hours, rem = divmod(ms_total, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    secs, ms = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{ms:03d}"


def write_srt(clips: list[SpeechClip], out_path: Path) -> Path:
    lines: list[str] = []
    for idx, clip in enumerate(clips, start=1):
        start = format_srt_timestamp(clip.start_seconds)
        end = format_srt_timestamp(clip.start_seconds + clip.duration_seconds)
        lines.append(f"{idx}\n{start} --> {end}\n{clip.text}\n")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines), encoding="utf-8")
    return out_path


def get_wav_duration(wav_path: Path) -> float:
    try:
        import soundfile as sf

        info = sf.info(str(wav_path))
        if info.samplerate <= 0:
            raise ValueError(f"Invalid sample rate in {wav_path}")
        return float(info.frames) / float(info.samplerate)
    except ImportError:
        with wave.open(str(wav_path), "rb") as wf:
            frames = wf.getnframes()
            rate = wf.getframerate()
            if rate <= 0:
                raise ValueError(f"Invalid sample rate in {wav_path}") from None
            return frames / float(rate)


def _write_tone_wav(wav_path: Path, duration: float, sample_rate: int = 24000) -> None:
    """Write a soft sine-wave placeholder WAV for mock/test mode."""
    wav_path.parent.mkdir(parents=True, exist_ok=True)
    num_samples = max(1, int(duration * sample_rate))
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(num_samples):
            t = i / sample_rate
            env = min(1.0, t / 0.05, max(0.0, (duration - t) / 0.05))
            sample = int(2800 * env * math.sin(2 * math.pi * 220.0 * t))
            frames.extend(struct.pack("<h", sample))
        wf.writeframes(bytes(frames))


class VieNeuTTS:
    """Synthesizes Vietnamese speech via official `vieneu` Python SDK, CLI, or mock."""

    def __init__(
        self,
        cache_dir: Path,
        mode: Literal["auto", "vieneu", "mock"] = "auto",
        sdk_mode: str = "v3turbo",
    ) -> None:
        self.cache_dir = cache_dir / "tts"
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.mode = mode
        self.sdk_mode = sdk_mode
        self._engine: Any = None

    @staticmethod
    def is_available() -> bool:
        if os.environ.get("CLIPFORGE_TTS_CMD"):
            return True
        try:
            __import__("vieneu")
            return True
        except ImportError:
            return False

    @staticmethod
    def list_builtin_voices() -> tuple[str | None, list[tuple[str, str]]]:
        """Inspect bundled v3 preset voices without loading the heavy ONNX/PyTorch weights."""
        try:
            import vieneu

            voices_path = Path(vieneu.__file__).parent / "assets" / "voices_v3_turbo.json"
            if not voices_path.is_file():
                return None, []
            data = json.loads(voices_path.read_text(encoding="utf-8"))
            default_voice = data.get("default_voice")
            presets = [
                (name, entry.get("description", ""))
                for name, entry in data.get("presets", {}).items()
            ]
            return default_voice, presets
        except Exception:
            return None, []

    def _cache_key(self, clean_text: str, spec: NarrationSpec, backend: str) -> str:
        raw = f"{backend}|{self.sdk_mode}|{spec.voice}|{spec.speed:.3f}|{clean_text}"
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]

    def synthesize(self, shot_id: str, spec: NarrationSpec) -> SpeechClip:
        clean_text = strip_caption_tags(spec.text)
        backend = self._resolve_backend()
        wav_path = self.cache_dir / f"{self._cache_key(clean_text, spec, backend)}.wav"

        if not wav_path.exists():
            if backend == "mock":
                est_duration = max(1.5, len(clean_text.split()) / (2.8 * spec.speed))
                _write_tone_wav(wav_path, est_duration)
            elif backend == "cmd":
                self._synthesize_via_cmd(clean_text, spec, wav_path)
            else:
                self._synthesize_via_sdk(clean_text, spec, wav_path)

        duration = get_wav_duration(wav_path)
        return SpeechClip(
            shot_id=shot_id,
            text=clean_text,
            wav_path=wav_path,
            duration_seconds=duration,
            raw_text=spec.text,
        )

    def close(self) -> None:
        if self._engine is not None and hasattr(self._engine, "close"):
            self._engine.close()
            self._engine = None

    def _resolve_backend(self) -> Literal["sdk", "cmd", "mock"]:
        if self.mode == "mock":
            return "mock"
        if os.environ.get("CLIPFORGE_TTS_CMD"):
            return "cmd"
        try:
            __import__("vieneu")
            return "sdk"
        except ImportError:
            if self.mode == "vieneu":
                raise RuntimeError(
                    "Gói `vieneu` chưa được cài đặt. Chạy `uv sync` hoặc đặt CLIPFORGE_TTS_CMD."
                ) from None
            return "mock"

    def _get_engine(self) -> Any:
        if self._engine is None:
            from vieneu import Vieneu

            self._engine = Vieneu(mode=self.sdk_mode)
        return self._engine

    def _synthesize_via_cmd(self, clean_text: str, spec: NarrationSpec, out_wav: Path) -> None:
        template = os.environ["CLIPFORGE_TTS_CMD"]
        cmd = [
            part.format(text=clean_text, voice=spec.voice, speed=spec.speed, output=str(out_wav))
            for part in shlex.split(template)
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if result.returncode != 0 or not out_wav.exists():
            raise RuntimeError(f"VieNeu-TTS CLI failed: {result.stderr.strip()}")

    def _synthesize_via_sdk(self, clean_text: str, spec: NarrationSpec, out_wav: Path) -> None:
        import numpy as np

        engine = self._get_engine()
        voice_arg = None if spec.voice in ("", "default") else spec.voice
        audio = engine.infer(text=clean_text, voice=voice_arg, apply_watermark=False)
        audio_arr = np.asarray(audio, dtype=np.float32)

        if abs(spec.speed - 1.0) > 1e-3 and audio_arr.size > 0:
            import librosa

            audio_arr = librosa.effects.time_stretch(audio_arr, rate=spec.speed)

        out_wav.parent.mkdir(parents=True, exist_ok=True)
        engine.save(audio_arr, str(out_wav))
