"""Blender 5.3 headless entrypoint: builds stateful 3D world, animates beats, and renders."""

from __future__ import annotations

import json
import sys
from pathlib import Path

REPO_ROOT = str(Path(__file__).resolve().parents[2])
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

import bpy  # type: ignore[import-not-found]  # noqa: E402

from clipforge.blender.animator import (  # noqa: E402
    PropHandle,
    animate_camera_beat,
    animate_environment_beat,
    apply_beat_actions,
    create_tracked_camera,
)
from clipforge.blender.generators import build_stage_kit, create_prop  # noqa: E402
from clipforge.blender.styles import (  # noqa: E402
    configure_render_and_style,
    setup_lighting_rig,
)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_and_render(
    plan_path: Path,
    output_dir: Path,
    save_blend: Path | None = None,
    preview_mode: bool = False,
) -> None:
    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    video = plan["video"]
    world_cfg = plan.get("world") or {"style": "cozy_stylized", "kit": "none", "props": []}
    beats = plan["beats"]
    style_name = world_cfg.get("style", "cozy_stylized")
    seed = int(video.get("seed", 42))
    fps = int(video["fps"])

    clear_scene()
    scene = bpy.context.scene

    render_video_cfg = dict(video)
    if preview_mode:
        render_video_cfg["quality"] = "draft"
    configure_render_and_style(scene, render_video_cfg, style_name)

    rig = setup_lighting_rig(scene, video.get("background", "#87ceeb"))
    cam_obj, target_empty = create_tracked_camera(scene)

    handles, cutaway_handle, water_handle, rain_handle = build_stage_kit(
        scene=scene,
        kit_name=world_cfg.get("kit", "none"),
        style_name=style_name,
        seed=seed,
    )
    cutaway_obj = cutaway_handle.root if cutaway_handle is not None else None

    def _spawn(prop_spec: dict) -> PropHandle:
        return create_prop(
            scene=scene,
            spec=prop_spec,
            style_name=style_name,
            seed=seed,
            cutaway_obj=cutaway_obj,
        )

    for prop_spec in world_cfg.get("props", []):
        h = _spawn(prop_spec)
        handles[prop_spec["id"]] = h

    total_frames = 1
    for idx, beat in enumerate(beats):
        start_f = int(beat["start_frame"])
        end_f = int(beat["end_frame"])
        total_frames = max(total_frames, end_f)

        animate_environment_beat(
            rig=rig,
            rain_emitter=rain_handle,
            env_name=beat.get("environment", "day"),
            default_sky_hex=video.get("background", "#87ceeb"),
            start_f=start_f,
            end_f=end_f,
        )
        animate_camera_beat(
            cam_obj=cam_obj,
            target_empty=target_empty,
            cam_spec=beat.get("camera", {}),
            start_f=start_f,
            end_f=end_f,
            is_first_beat=(idx == 0),
        )
        apply_beat_actions(
            actions=beat.get("actions", []),
            handles=handles,
            cutaway_handle=cutaway_handle,
            water_handle=water_handle,
            spawn_callback=_spawn,
            start_f=start_f,
            end_f=end_f,
            fps=fps,
        )

    render_range = plan.get("render_range")
    scene.frame_start = int(render_range["start_frame"]) if render_range else 1
    scene.frame_end = int(render_range["end_frame"]) if render_range else total_frames

    if save_blend:
        save_blend.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(save_blend.resolve()))
        return

    output_dir.mkdir(parents=True, exist_ok=True)
    scene.render.image_settings.file_format = "PNG"

    if preview_mode:
        for idx, beat in enumerate(beats):
            sf = int(beat["start_frame"])
            ef = int(beat["end_frame"])
            sample_f = sf + int((ef - sf) * 0.72)
            scene.frame_set(sample_f)
            scene.render.filepath = str((output_dir / f"beat_{idx:02d}.png").resolve())
            bpy.ops.render.render(write_still=True)
        return

    scene.render.filepath = str((output_dir / "frame_").resolve())
    bpy.ops.render.render(animation=True)


def main() -> None:
    if "--" not in sys.argv:
        raise SystemExit(
            "Expected `-- <plan.json> <output_dir> [--save-blend <path>] [--preview-beats]`"
        )
    args = sys.argv[sys.argv.index("--") + 1 :]
    plan_path = Path(args[0])
    output_dir = Path(args[1])
    save_blend: Path | None = None
    if "--save-blend" in args:
        sb_idx = args.index("--save-blend")
        save_blend = Path(args[sb_idx + 1])
    preview_mode = "--preview-beats" in args
    build_and_render(plan_path, output_dir, save_blend=save_blend, preview_mode=preview_mode)


if __name__ == "__main__":
    main()
