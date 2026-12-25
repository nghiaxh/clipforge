"""Pydantic v2 schema (v3.0) for ClipForge stateful YouTube Shorts 3D projects."""

from __future__ import annotations

from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

PropKind = Literal[
    "cube",
    "sphere",
    "cylinder",
    "cone",
    "torus",
    "plane",
    "glb",
    "raised_bed",
    "paddy_field",
    "soil_cutaway",
    "water_body",
    "plant_row",
    "strawberry_plant",
    "rice_cluster",
    "weed_patch",
    "straw_mulch",
    "hoop_net",
    "drip_pipe",
    "cup_trap",
    "bamboo_gate",
    "bird",
    "fish",
    "slug",
    "crab",
    "watering_can",
    "farm_hut",
    "fence",
    "tree_backdrop",
]

MaterialPreset = Literal[
    "auto",
    "wood",
    "soil_dry",
    "soil_wet",
    "mud",
    "straw",
    "leaf",
    "water",
    "bamboo",
    "metal",
    "stone",
    "glass",
]


def _validate_hex(value: str, field_name: str = "color") -> str:
    if not value.startswith("#") or len(value) != 7:
        raise ValueError(f"{field_name} must be a 7-char hex color like #38bdf8")
    int(value[1:], 16)
    return value


class VideoSettings(BaseModel):
    width: int = Field(default=1080, ge=320, le=3840)
    height: int = Field(default=1920, ge=320, le=3840)
    fps: int = Field(default=30, ge=12, le=60)
    quality: Literal["draft", "preview", "standard", "high", "cinematic"] = "standard"
    background: str = "#87ceeb"
    seed: int = 42

    @field_validator("background")
    @classmethod
    def validate_hex_color(cls, value: str) -> str:
        return _validate_hex(value, "background")


class NarrationSpec(BaseModel):
    text: str = Field(min_length=1)
    voice: str = "default"
    speed: float = Field(default=1.0, ge=0.5, le=2.0)
    pause_after: float = Field(default=0.25, ge=0.0, le=5.0)


class PropSpec(BaseModel):
    id: str = Field(min_length=1)
    kind: PropKind = "cube"
    model_path: str | None = None
    color: str = "#38bdf8"
    material: MaterialPreset = "auto"
    location: tuple[float, float, float] = (0.0, 0.0, 0.0)
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0)
    scale: tuple[float, float, float] = (1.0, 1.0, 1.0)
    metallic: float = Field(default=0.05, ge=0.0, le=1.0)
    roughness: float = Field(default=0.6, ge=0.0, le=1.0)
    params: dict[str, float | int | str | bool | list[float]] = Field(default_factory=dict)

    @field_validator("color")
    @classmethod
    def validate_color(cls, value: str) -> str:
        return _validate_hex(value, "color")

    @model_validator(mode="after")
    def check_glb_path(self) -> PropSpec:
        if self.kind == "glb" and not self.model_path:
            raise ValueError(f"Prop '{self.id}' with kind='glb' requires model_path")
        return self


class WorldSpec(BaseModel):
    style: Literal["cozy_stylized", "toon_outline"] = "cozy_stylized"
    kit: Literal["none", "garden_yard", "rice_paddy"] = "none"
    watermark: str | None = None
    props: list[PropSpec] = Field(default_factory=list)


class CameraBeatSpec(BaseModel):
    preset: Literal[
        "custom",
        "isometric",
        "wide",
        "closeup",
        "side_cutaway",
        "top_down",
        "low_angle",
    ] = "isometric"
    transition: Literal["cut", "move"] = "cut"
    location: tuple[float, float, float] | None = None
    end_location: tuple[float, float, float] | None = None
    target: tuple[float, float, float] = (0.0, 0.0, 0.5)
    end_target: tuple[float, float, float] | None = None
    lens: float = Field(default=42.0, ge=15.0, le=200.0)
    ortho: bool = False
    ortho_scale: float = Field(default=5.5, gt=0.5, le=40.0)


class ActionSpec(BaseModel):
    type: Literal["spawn", "move", "morph", "cutaway", "hide", "spin"]
    target_id: str = Field(min_length=1)
    prop: PropSpec | None = None
    entrance: Literal["pop", "drop", "grow", "instant"] = "pop"
    offset: float = Field(default=0.0, ge=0.0, le=60.0)
    duration: float | None = Field(default=None, gt=0.05, le=120.0)
    to_location: tuple[float, float, float] | None = None
    waypoints: list[tuple[float, float, float]] = Field(default_factory=list)
    to_rotation: tuple[float, float, float] | None = None
    to_scale: tuple[float, float, float] | None = None
    to_color: str | None = None
    grow_factor: float | None = Field(default=None, ge=0.0, le=3.0)
    water_level: float | None = Field(default=None, ge=-2.0, le=5.0)
    cutaway_enabled: bool | None = None
    spin_speed: float = 0.0

    @field_validator("to_color")
    @classmethod
    def validate_to_color(cls, value: str | None) -> str | None:
        if value is not None:
            return _validate_hex(value, "to_color")
        return None

    @model_validator(mode="after")
    def validate_action_fields(self) -> ActionSpec:
        if self.type == "spawn":
            if self.prop is None:
                raise ValueError(f"spawn action for '{self.target_id}' requires 'prop'")
            if self.prop.id != self.target_id:
                raise ValueError(
                    f"spawn target_id '{self.target_id}' must match prop.id '{self.prop.id}'"
                )
        return self


class OverlaySpec(BaseModel):
    kind: Literal["time_skip", "step_badge", "wrong_mark", "callout", "inset_card"]
    text: str = Field(min_length=1)
    secondary_text: str | None = None
    position: Literal["top", "upper_center", "center", "left", "right"] = "top"
    offset: float = Field(default=0.0, ge=0.0, le=60.0)
    duration: float | None = Field(default=None, gt=0.1, le=120.0)


class SfxEventSpec(BaseModel):
    sound: str = Field(min_length=1)
    offset: float = Field(default=0.0, ge=0.0, le=60.0)
    volume: float = Field(default=0.65, ge=0.0, le=2.0)


class BeatSpec(BaseModel):
    id: str = Field(min_length=1)
    duration: float | None = Field(default=None, gt=0.2, le=120.0)
    narration: NarrationSpec | None = None
    environment: Literal["day", "night", "rain", "sunset"] = "day"
    camera: CameraBeatSpec = Field(default_factory=CameraBeatSpec)
    actions: list[ActionSpec] = Field(default_factory=list)
    overlays: list[OverlaySpec] = Field(default_factory=list)
    sfx: list[SfxEventSpec] = Field(default_factory=list)


class AudioSettings(BaseModel):
    bgm_path: str | None = None
    bgm_volume: float = Field(default=0.18, ge=0.0, le=1.0)
    caption_mode: Literal["burn-in", "soft", "none"] = "burn-in"


_KIT_BUILTIN_IDS: dict[str, set[str]] = {
    "none": {"world", "cutaway_box"},
    "garden_yard": {"world", "cutaway_box", "stage_ground", "stage_bed"},
    "rice_paddy": {"world", "cutaway_box", "stage_ground", "stage_paddy", "stage_water"},
}


class ProjectSpec(BaseModel):
    schema_version: Literal["3.0"] = "3.0"
    title: str = Field(min_length=1)
    video: VideoSettings = Field(default_factory=VideoSettings)
    audio: AudioSettings = Field(default_factory=AudioSettings)
    world: WorldSpec = Field(default_factory=WorldSpec)
    beats: list[BeatSpec] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_story_consistency(self) -> ProjectSpec:
        known_props: set[str] = set(_KIT_BUILTIN_IDS.get(self.world.kit, {"world"}))
        for prop in self.world.props:
            if prop.id in known_props:
                raise ValueError(f"Duplicate world prop id '{prop.id}'")
            known_props.add(prop.id)

        seen_beats: set[str] = set()
        for beat in self.beats:
            if beat.id in seen_beats:
                raise ValueError(f"Duplicate beat id '{beat.id}'")
            seen_beats.add(beat.id)

            for action in beat.actions:
                if action.type == "spawn":
                    if action.target_id in known_props:
                        raise ValueError(
                            f"Beat '{beat.id}' spawns already existing prop '{action.target_id}'"
                        )
                    known_props.add(action.target_id)
                elif action.type != "cutaway" and action.target_id not in known_props:
                    raise ValueError(
                        f"Beat '{beat.id}' action '{action.type}' references unknown prop "
                        f"'{action.target_id}'"
                    )

        return self

    @classmethod
    def from_json_file(cls, path: Path) -> ProjectSpec:
        return cls.model_validate_json(path.read_text(encoding="utf-8"))
