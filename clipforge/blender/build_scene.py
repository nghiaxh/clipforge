"""Blender-side script executed via `blender --background --python build_scene.py -- ...`.

Reads a resolved timeline JSON (shots with exact frame ranges) and builds/renders the 3D video.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import bpy  # type: ignore[import-not-found]
from mathutils import Vector  # type: ignore[import-not-found]


def hex_to_rgba(hex_color: str) -> tuple[float, float, float, float]:
    h = hex_color.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    # Convert sRGB to linear roughly
    return (r**2.2, g**2.2, b**2.2, 1.0)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_render_engine(scene: bpy.types.Scene, quality: str) -> None:
    if quality in ("high", "cinematic"):
        scene.render.engine = "CYCLES"
        scene.cycles.samples = 64 if quality == "high" else 128
        scene.cycles.use_denoising = True
    else:
        # Blender 4.2+ uses BLENDER_EEVEE_NEXT; older versions use BLENDER_EEVEE
        engine_items = bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items
        available = {e.identifier for e in engine_items}
        scene.render.engine = (
            "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in available else "BLENDER_EEVEE"
        )
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = 16 if quality == "preview" else 32


def make_material(
    name: str, color_hex: str, metallic: float, roughness: float
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_to_rgba(color_hex)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def create_object(spec: dict) -> bpy.types.Object:
    obj_type = spec["type"]
    loc = tuple(spec["location"])
    rot = tuple(math.radians(a) for a in spec["rotation"])
    scale = tuple(spec["scale"])

    if obj_type == "glb" and spec.get("model_path"):
        bpy.ops.import_scene.gltf(filepath=str(Path(spec["model_path"]).resolve()))
        obj = bpy.context.selected_objects[0]
        obj.location = loc
        obj.rotation_euler = rot
        obj.scale = scale
    else:
        if obj_type == "sphere":
            bpy.ops.mesh.primitive_uv_sphere_add(location=loc)
        elif obj_type == "cylinder":
            bpy.ops.mesh.primitive_cylinder_add(location=loc)
        elif obj_type == "cone":
            bpy.ops.mesh.primitive_cone_add(location=loc)
        elif obj_type == "torus":
            bpy.ops.mesh.primitive_torus_add(location=loc)
        elif obj_type == "plane":
            bpy.ops.mesh.primitive_plane_add(size=10.0, location=loc)
        else:
            bpy.ops.mesh.primitive_cube_add(location=loc)
        obj = bpy.context.active_object
        obj.rotation_euler = rot
        obj.scale = scale
        mat = make_material(
            f"mat_{spec['id']}",
            spec["color"],
            spec["metallic"],
            spec["roughness"],
        )
        obj.data.materials.append(mat)

    obj.name = spec["id"]
    return obj


def point_camera_at(cam_obj: bpy.types.Object, target: tuple[float, float, float]) -> None:
    direction = Vector(target) - cam_obj.location
    rot_quat = direction.to_track_quat("-Z", "Y")
    cam_obj.rotation_euler = rot_quat.to_euler()


def build_and_render(plan_path: Path, output_video: Path, save_blend: Path | None) -> None:
    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    video = plan["video"]
    shots = plan["shots"]

    clear_scene()
    scene = bpy.context.scene
    scene.render.resolution_x = video["width"]
    scene.render.resolution_y = video["height"]
    scene.render.resolution_percentage = 50 if video["quality"] == "preview" else 100
    scene.render.fps = video["fps"]
    set_render_engine(scene, video["quality"])

    # World background
    world = bpy.data.worlds.new("ClipForgeWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = hex_to_rgba(video["background"])
        bg.inputs["Strength"].default_value = 1.0

    # Shared camera & key light
    cam_data = bpy.data.cameras.new("MainCamera")
    cam_obj = bpy.data.objects.new("MainCamera", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    light_data = bpy.data.lights.new("KeyLight", type="AREA")
    light_data.size = 5.0
    light_obj = bpy.data.objects.new("KeyLight", light_data)
    light_obj.location = (5.0, -5.0, 7.0)
    point_camera_at(light_obj, (0.0, 0.0, 0.0))
    scene.collection.objects.link(light_obj)

    total_frames = 1
    for shot in shots:
        start_f = shot["start_frame"]
        end_f = shot["end_frame"]
        total_frames = max(total_frames, end_f)
        visual = shot["visual"]

        # Light energy keyframe
        light_data.energy = visual["key_light_energy"] * 100.0
        light_data.keyframe_insert(data_path="energy", frame=start_f)

        # Camera keyframes
        cam_spec = visual["camera"]
        cam_data.lens = cam_spec["lens"]
        cam_data.keyframe_insert(data_path="lens", frame=start_f)

        cam_obj.location = tuple(cam_spec["start_location"])
        point_camera_at(cam_obj, tuple(cam_spec["target"]))
        cam_obj.keyframe_insert(data_path="location", frame=start_f)
        cam_obj.keyframe_insert(data_path="rotation_euler", frame=start_f)

        end_loc = cam_spec.get("end_location") or cam_spec["start_location"]
        cam_obj.location = tuple(end_loc)
        point_camera_at(cam_obj, tuple(cam_spec["target"]))
        cam_obj.keyframe_insert(data_path="location", frame=end_f)
        cam_obj.keyframe_insert(data_path="rotation_euler", frame=end_f)

        # Shot objects (visible only during this shot)
        for obj_spec in visual["objects"]:
            obj = create_object(obj_spec)
            for frame, hidden in ((1, True), (start_f, False), (end_f + 1, True)):
                obj.hide_render = hidden
                obj.hide_viewport = hidden
                obj.keyframe_insert(data_path="hide_render", frame=frame)
                obj.keyframe_insert(data_path="hide_viewport", frame=frame)

            spin = obj_spec.get("spin_speed", 0.0)
            if spin:
                obj.keyframe_insert(data_path="rotation_euler", frame=start_f)
                duration_s = max(0.1, (end_f - start_f) / float(video["fps"]))
                obj.rotation_euler.z += spin * duration_s
                obj.keyframe_insert(data_path="rotation_euler", frame=end_f)

    scene.frame_start = 1
    scene.frame_end = total_frames

    if save_blend:
        save_blend.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(save_blend.resolve()))
        return

    output_video.mkdir(parents=True, exist_ok=True)
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str((output_video / "frame_").resolve())
    bpy.ops.render.render(animation=True)


def main() -> None:
    if "--" not in sys.argv:
        raise SystemExit("Expected `-- <plan.json> <output.mp4> [--save-blend <path>]`")
    args = sys.argv[sys.argv.index("--") + 1 :]
    plan_path = Path(args[0])
    output_video = Path(args[1])
    save_blend = Path(args[3]) if len(args) >= 4 and args[2] == "--save-blend" else None
    build_and_render(plan_path, output_video, save_blend)


if __name__ == "__main__":
    main()
