"""TDD tests for ClipForge v3.0 persistent world + beats schema and timeline resolution."""

from pathlib import Path

import pytest
from pydantic import ValidationError

from clipforge.pipeline import build_timeline
from clipforge.schema import ProjectSpec
from clipforge.tts.vieneu import VieNeuTTS


def test_v3_world_and_beats_schema_validates_stateful_story() -> None:
    spec = ProjectSpec.model_validate(
        {
            "schema_version": "3.0",
            "title": "Trồng dâu tây mẫu",
            "world": {
                "style": "cozy_stylized",
                "kit": "garden_yard",
                "watermark": "@ClipForge3D",
                "props": [
                    {"id": "bed", "kind": "raised_bed", "location": [0.0, 0.0, 0.0]},
                    {"id": "berry_1", "kind": "strawberry_plant", "location": [0.0, 0.0, 0.6]},
                ],
            },
            "beats": [
                {
                    "id": "problem_rot",
                    "narration": {"text": "Quả dâu sát đất ướt rất dễ bị {red:thối rữa}."},
                    "camera": {"preset": "closeup", "transition": "cut"},
                    "actions": [
                        {"type": "morph", "target_id": "berry_1", "to_color": "#6b7280"},
                    ],
                },
                {
                    "id": "solution_straw",
                    "narration": {"text": "Bạn lót {yellow:lớp rơm khô} dưới từng gốc."},
                    "camera": {"preset": "isometric", "transition": "move"},
                    "actions": [
                        {
                            "type": "spawn",
                            "target_id": "straw",
                            "entrance": "drop",
                            "prop": {
                                "id": "straw",
                                "kind": "straw_mulch",
                                "location": [0.0, 0.0, 0.55],
                            },
                        },
                        {"type": "cutaway", "target_id": "bed", "cutaway_enabled": True},
                    ],
                    "overlays": [
                        {"kind": "step_badge", "text": "LỚP RƠM LÓT"},
                    ],
                    "sfx": [
                        {"sound": "pop", "offset": 0.1},
                    ],
                },
            ],
        }
    )
    assert spec.world.style == "cozy_stylized"
    assert len(spec.beats) == 2
    assert spec.beats[1].actions[0].type == "spawn"


def test_v3_rejects_duplicate_beat_ids() -> None:
    with pytest.raises(ValidationError, match="Duplicate beat id"):
        ProjectSpec.model_validate(
            {
                "title": "Dup Beat",
                "beats": [
                    {"id": "b1", "duration": 2.0},
                    {"id": "b1", "duration": 2.0},
                ],
            }
        )


def test_v3_rejects_action_targeting_unknown_prop() -> None:
    with pytest.raises(ValidationError, match="unknown prop"):
        ProjectSpec.model_validate(
            {
                "title": "Unknown Target",
                "beats": [
                    {
                        "id": "b1",
                        "duration": 2.0,
                        "actions": [
                            {"type": "move", "target_id": "ghost_fish", "to_location": [1, 0, 0]}
                        ],
                    }
                ],
            }
        )


def test_build_timeline_resolves_world_beats_sfx_and_overlays(tmp_path: Path) -> None:
    spec = ProjectSpec.model_validate(
        {
            "title": "Timeline V3",
            "world": {
                "style": "toon_outline",
                "props": [{"id": "paddy", "kind": "paddy_field"}],
            },
            "beats": [
                {
                    "id": "b1",
                    "narration": {"text": "Đổ nước ngập ruộng để diệt {red:cỏ dại}."},
                    "environment": "day",
                    "actions": [{"type": "morph", "target_id": "paddy", "water_level": 0.35}],
                    "sfx": [{"sound": "whoosh", "offset": 0.2}],
                },
                {
                    "id": "b2",
                    "narration": {"text": "Tới đêm nước rút xuống lòng đất."},
                    "environment": "night",
                    "camera": {"preset": "side_cutaway", "transition": "cut", "ortho": True},
                    "overlays": [{"kind": "time_skip", "text": ">> tối đêm"}],
                },
            ],
        }
    )
    tts = VieNeuTTS(cache_dir=tmp_path, mode="mock")
    plan, clips, total_duration = build_timeline(spec, tts)

    assert plan["world"]["style"] == "toon_outline"
    assert len(plan["beats"]) == 2
    assert len(clips) == 2
    assert plan["beats"][0]["start_frame"] == 1
    assert plan["beats"][1]["start_frame"] == plan["beats"][0]["end_frame"] + 1
    assert total_duration > 3.0
    assert len(plan["sfx_events"]) == 1
    assert len(plan["overlay_events"]) == 1
    assert plan["overlay_events"][0]["start_seconds"] > 0.0
