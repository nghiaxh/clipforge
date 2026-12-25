"""VieNeu-TTS adapter with deterministic caching and SRT generation."""

from __future__ import annotations

import hashlib
import math
import os
import shlex
import struct
import subprocess
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from clipforge.schema import NarrationSpec


@dataclass(frozen=True)
class SpeechClip:
    shot_id: str
    text: str
    wav_path: Path
    duration_seconds: float
    start_seconds: float = 0.0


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
    with wave.open(str(wav_path), "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate()
        if rate <= 0:
            raise ValueError(f"Invalid sample rate in {wav_path}")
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
            # Gentle fade in/out envelope
            env = min(1.0, t / 0.05, max(0.0, (duration - t) / 0.05))
            sample = int(2800 * env * math.sin(2 * math.pi * 220.0 * t))
            frames.extend(struct.pack("<h", sample))
        wf.writeframes(bytes(frames))


class VieNeuTTS:
    """Synthesizes Vietnamese speech via VieNeu-TTS (Python API, CLI, or mock)."""

    def __init__(
        self,
        cache_dir: Path,
        mode: Literal["auto", "vieneu", "mock"] = "auto",
    ) -> None:
        self.cache_dir = cache_dir / "tts"
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.mode = mode

    @staticmethod
    def is_available() -> bool:
        if os.environ.get("CLIPFORGE_TTS_CMD"):
            return True
        try:
            __import__("vieneu_tts")
            return True
        except ImportError:
            return False

    def _cache_key(self, spec: NarrationSpec, backend: str) -> str:
        raw = f"{backend}|{spec.voice}|{spec.speed:.3f}|{spec.text}"
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]

    def synthesize(self, shot_id: str, spec: NarrationSpec) -> SpeechClip:
        backend = self._resolve_backend()
        wav_path = self.cache_dir / f"{self._cache_key(spec, backend)}.wav"

        if not wav_path.exists():
            if backend == "mock":
                est_duration = max(1.5, len(spec.text.split()) / (2.8 * spec.speed))
                _write_tone_wav(wav_path, est_duration)
            elif backend == "cmd":
                self._synthesize_via_cmd(spec, wav_path)
            else:
                self._synthesize_via_python(spec, wav_path)

        duration = get_wav_duration(wav_path)
        return SpeechClip(
            shot_id=shot_id,
            text=spec.text,
            wav_path=wav_path,
            duration_seconds=duration,
        )

    def _resolve_backend(self) -> Literal["python", "cmd", "mock"]:
        if self.mode == "mock":
            return "mock"
        if os.environ.get("CLIPFORGE_TTS_CMD"):
            return "cmd"
        try:
            __import__("vieneu_tts")
            return "python"
        except ImportError:
            if self.mode == "vieneu":
                raise RuntimeError(
                    "VieNeu-TTS is not installed. Install `vieneu-tts` or set CLIPFORGE_TTS_CMD."
                ) from None
            return "mock"

    def _synthesize_via_cmd(self, spec: NarrationSpec, out_wav: Path) -> None:
        template = os.environ["CLIPFORGE_TTS_CMD"]
        cmd = [
            part.format(text=spec.text, voice=spec.voice, speed=spec.speed, output=str(out_wav))
            for part in shlex.split(template)
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if result.returncode != 0 or not out_wav.exists():
            raise RuntimeError(f"VieNeu-TTS CLI failed: {result.stderr.strip()}")

    def _synthesize_via_python(self, spec: NarrationSpec, out_wav: Path) -> None:
        import vieneu_tts  # type: ignore[import-not-found]

        tts = vieneu_tts.VieNeuTTS()
        audio = tts.infer(text=spec.text, voice=spec.voice, speed=spec.speed)
        tts.save(audio, str(out_wav))
