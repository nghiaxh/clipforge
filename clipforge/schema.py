"""Pydantic v2 schema for ClipForge script-first video projects."""

from __future__ import annotations

from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, field_validator


class VideoSettings(BaseModel):
    width: int = Field(default=1080, ge=320, le=3840)
    height: int = Field(default=1920, ge=320, le=3840)
    fps: int = Field(default=30, ge=12, le=60)
    quality: Literal["preview", "standard", "high", "cinematic"] = "standard"
    background: str = "#0f172a"

    @field_validator("background")
    @classmethod
    def validate_hex_color(cls, value: str) -> str:
        if not value.startswith("#") or len(value) != 7:
            raise ValueError("background must be a 7-char hex color like #0f172a")
        int(value[1:], 16)
        return value


class NarrationSpec(BaseModel):
    text: str = Field(min_length=1)
    voice: str = "default"
    speed: float = Field(default=1.0, ge=0.5, le=2.0)
    pause_after: float = Field(default=0.4, ge=0.0, le=5.0)


class ObjectSpec(BaseModel):
    id: str = Field(min_length=1)
    type: Literal["cube", "sphere", "cylinder", "cone", "torus", "plane", "glb"] = "cube"
    model_path: str | None = None
    color: str = "#38bdf8"
    location: tuple[float, float, float] = (0.0, 0.0, 0.0)
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0)
    scale: tuple[float, float, float] = (1.0, 1.0, 1.0)
    spin_speed: float = 0.0
    metallic: float = Field(default=0.1, ge=0.0, le=1.0)
    roughness: float = Field(default=0.4, ge=0.0, le=1.0)


class CameraSpec(BaseModel):
    start_location: tuple[float, float, float] = (0.0, -7.0, 2.8)
    end_location: tuple[float, float, float] | None = None
    target: tuple[float, float, float] = (0.0, 0.0, 0.8)
    lens: float = Field(default=50.0, ge=15.0, le=200.0)


class VisualSpec(BaseModel):
    title: str | None = None
    subtitle: str | None = None
    camera: CameraSpec = Field(default_factory=CameraSpec)
    objects: list[ObjectSpec] = Field(default_factory=list)
    key_light_energy: float = Field(default=4.0, ge=0.1, le=50.0)


class ShotSpec(BaseModel):
    id: str = Field(min_length=1)
    duration: float | None = Field(default=None, gt=0.2, le=120.0)
    narration: NarrationSpec | None = None
    visual: VisualSpec = Field(default_factory=VisualSpec)


class AudioSettings(BaseModel):
    bgm_path: str | None = None
    bgm_volume: float = Field(default=0.2, ge=0.0, le=1.0)
    caption_mode: Literal["burn-in", "soft", "none"] = "burn-in"


class ProjectSpec(BaseModel):
    schema_version: Literal["2.0"] = "2.0"
    title: str = Field(min_length=1)
    video: VideoSettings = Field(default_factory=VideoSettings)
    audio: AudioSettings = Field(default_factory=AudioSettings)
    shots: list[ShotSpec] = Field(min_length=1)

    @classmethod
    def from_json_file(cls, path: Path) -> ProjectSpec:
        return cls.model_validate_json(path.read_text(encoding="utf-8"))
