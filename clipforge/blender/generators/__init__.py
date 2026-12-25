"""Procedural 3D asset generator registry for Blender 5.3."""

from __future__ import annotations

import math
from pathlib import Path

import bpy  # type: ignore[import-not-found]

from clipforge.blender.animator import PropHandle
from clipforge.blender.styles import hex_to_rgba, make_stylized_material


def _make_root_empty(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple,
    rot_deg: tuple,
    scale: tuple,
) -> bpy.types.Object:
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.empty_display_size = 0.2
    root.location = loc
    root.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    root.scale = scale
    scene.collection.objects.link(root)
    return root


def attach_child(parent: bpy.types.Object, child: bpy.types.Object) -> None:
    child.parent = parent


def build_stage_kit(
    scene: bpy.types.Scene,
    kit_name: str,
    style_name: str,
    seed: int,
) -> tuple[dict[str, PropHandle], PropHandle | None, PropHandle | None, PropHandle | None]:
    """Build built-in world stage kit + cutaway cutter + water volume + rain emitter."""
    try:
        from clipforge.blender.generators.terrain import build_world_kit

        return build_world_kit(scene, kit_name, style_name, seed)
    except ImportError:
        return {}, None, None, None


def create_prop(
    scene: bpy.types.Scene,
    spec: dict,
    style_name: str,
    seed: int,
    cutaway_obj: bpy.types.Object | None = None,
) -> PropHandle:
    """Dispatch `spec['kind']` to procedural generators, GLB loader, or stylized primitives."""
    kind = spec.get("kind") or spec.get("type") or "cube"
    prop_id = spec["id"]
    loc = tuple(spec.get("location", (0.0, 0.0, 0.0)))
    rot_deg = tuple(spec.get("rotation", (0.0, 0.0, 0.0)))
    scale = tuple(spec.get("scale", (1.0, 1.0, 1.0)))

    # Try specialized procedural generators when installed (Step 4)
    try:
        from clipforge.blender.generators.registry import dispatch_procedural_prop

        generated = dispatch_procedural_prop(
            scene=scene,
            spec=spec,
            style_name=style_name,
            seed=seed,
            cutaway_obj=cutaway_obj,
        )
        if generated is not None:
            return generated
    except ImportError:
        pass

    root = _make_root_empty(scene, prop_id, loc, rot_deg, scale)
    meshes: list[bpy.types.Object] = []

    if kind == "glb" and spec.get("model_path"):
        glb_path = Path(spec["model_path"]).resolve()
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(glb_path))
        imported = [o for o in bpy.data.objects if o not in before]
        for obj in imported:
            if obj.parent is None:
                attach_child(root, obj)
            if obj.type == "MESH":
                meshes.append(obj)
        return PropHandle(prop_id=prop_id, root=root, meshes=meshes, base_scale=scale)

    if kind == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, location=(0, 0, 0))
    elif kind == "cylinder":
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, location=(0, 0, 0))
    elif kind == "cone":
        bpy.ops.mesh.primitive_cone_add(vertices=24, location=(0, 0, 0))
    elif kind == "torus":
        bpy.ops.mesh.primitive_torus_add(location=(0, 0, 0))
    elif kind == "plane":
        bpy.ops.mesh.primitive_plane_add(size=10.0, location=(0, 0, 0))
    else:
        bpy.ops.mesh.primitive_cube_add(location=(0, 0, 0))

    obj = bpy.context.active_object
    obj.name = prop_id
    obj.color = hex_to_rgba(spec.get("color", "#38bdf8"))
    mat = make_stylized_material(
        name=f"mat_{prop_id}",
        color_hex=spec.get("color", "#38bdf8"),
        style_name=style_name,
        metallic=float(spec.get("metallic", 0.05)),
        roughness=float(spec.get("roughness", 0.6)),
        use_object_color=True,
    )
    obj.data.materials.append(mat)
    attach_child(root, obj)
    meshes.append(obj)

    return PropHandle(prop_id=prop_id, root=root, meshes=meshes, base_scale=scale)
