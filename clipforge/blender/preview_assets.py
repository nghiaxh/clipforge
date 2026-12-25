"""Blender 5.3 headless script: builds custom `assets.py` -> `.glb` and renders 4-angle previews."""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path

REPO_ROOT = str(Path(__file__).resolve().parents[2])
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

import bpy  # type: ignore[import-not-found]  # noqa: E402
from mathutils import Vector  # type: ignore[import-not-found]  # noqa: E402

from clipforge.blender.animator import create_tracked_camera  # noqa: E402
from clipforge.blender.generators import create_prop  # noqa: E402
from clipforge.blender.styles import (  # noqa: E402
    configure_render_and_style,
    setup_lighting_rig,
)


def _compute_bounds(scene: bpy.types.Scene) -> tuple[Vector, float]:
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    found = False
    for obj in scene.objects:
        if obj.type not in ("MESH", "CURVE") or obj.hide_render:
            continue
        for corner in obj.bound_box:
            world_pt = obj.matrix_world @ Vector(corner)
            mins.x = min(mins.x, world_pt.x)
            mins.y = min(mins.y, world_pt.y)
            mins.z = min(mins.z, world_pt.z)
            maxs.x = max(maxs.x, world_pt.x)
            maxs.y = max(maxs.y, world_pt.y)
            maxs.z = max(maxs.z, world_pt.z)
            found = True
    if not found:
        return Vector((0.0, 0.0, 0.2)), 1.0
    center = (mins + maxs) * 0.5
    radius = max(0.35, (maxs - mins).length * 0.55)
    return center, radius


def _render_four_angles(
    scene: bpy.types.Scene,
    cam_obj: bpy.types.Object,
    target_empty: bpy.types.Object,
    asset_id: str,
    renders_dir: Path,
) -> None:
    bpy.context.view_layer.update()
    center, radius = _compute_bounds(scene)
    dist = radius * 2.55
    angles = {
        "front": (center.x, center.y - dist, center.z + radius * 0.30),
        "side": (center.x + dist, center.y, center.z + radius * 0.30),
        "iso": (center.x + dist * 0.76, center.y - dist * 0.76, center.z + dist * 0.62),
        "top": (center.x, center.y - dist * 0.14, center.z + dist * 1.15),
    }
    target_empty.location = center
    for angle_name, cam_loc in angles.items():
        cam_obj.location = cam_loc
        bpy.context.view_layer.update()
        scene.render.filepath = str((renders_dir / f"{asset_id}_{angle_name}.png").resolve())
        bpy.ops.render.render(write_still=True)


def run_asset_job(spec_path: Path, renders_dir: Path) -> None:
    job = json.loads(spec_path.read_text(encoding="utf-8"))
    style_name = job.get("style", "cozy_stylized")
    seed = int(job.get("seed", 42))
    renders_dir.mkdir(parents=True, exist_ok=True)

    # 1. Optional custom `assets.py` module -> builds & exports `.glb` files first
    assets_script = job.get("assets_script")
    models_dir = Path(job["models_dir"]) if job.get("models_dir") else None
    exported_ids: list[str] = []
    exported_glbs: set[str] = set()

    if assets_script and Path(assets_script).is_file():
        script_path = Path(assets_script).resolve()
        mod_spec = importlib.util.spec_from_file_location("project_custom_assets", script_path)
        if mod_spec and mod_spec.loader:
            module = importlib.util.module_from_spec(mod_spec)
            mod_spec.loader.exec_module(module)
            builders = getattr(module, "BUILDERS", {})
            for asset_id, builder_fn in builders.items():
                bpy.ops.wm.read_factory_settings(use_empty=True)
                scene = bpy.context.scene
                builder_fn(scene)
                if models_dir is not None:
                    models_dir.mkdir(parents=True, exist_ok=True)
                    glb_out = (models_dir / f"{asset_id}.glb").resolve()
                    bpy.ops.export_scene.gltf(
                        filepath=str(glb_out),
                        export_format="GLB",
                    )
                    exported_glbs.add(str(glb_out))
                configure_render_and_style(
                    scene,
                    {"width": 480, "height": 480, "fps": 30, "quality": "preview"},
                    style_name,
                )
                setup_lighting_rig(scene, "#334155")
                cam_obj, target_empty = create_tracked_camera(scene)
                scene.render.image_settings.file_format = "PNG"
                _render_four_angles(scene, cam_obj, target_empty, asset_id, renders_dir)
                exported_ids.append(asset_id)

    # 2. Preview requested prop specs (built-in generators or GLBs)
    for prop_spec in job.get("props", []):
        prop_id = prop_spec["id"]
        mp = str(Path(prop_spec["model_path"]).resolve()) if prop_spec.get("model_path") else ""
        if prop_id in exported_ids or (mp and mp in exported_glbs):
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        configure_render_and_style(
            scene,
            {"width": 480, "height": 480, "fps": 30, "quality": "preview"},
            style_name,
        )
        setup_lighting_rig(scene, "#334155")
        cam_obj, target_empty = create_tracked_camera(scene)
        scene.render.image_settings.file_format = "PNG"

        clean_spec = dict(prop_spec)
        clean_spec["location"] = [0.0, 0.0, 0.0]
        create_prop(scene, clean_spec, style_name=style_name, seed=seed)
        _render_four_angles(scene, cam_obj, target_empty, prop_id, renders_dir)


def main() -> None:
    if "--" not in sys.argv:
        raise SystemExit("Expected `-- <job.json> <renders_dir>`")
    args = sys.argv[sys.argv.index("--") + 1 :]
    run_asset_job(Path(args[0]), Path(args[1]))


if __name__ == "__main__":
    main()
