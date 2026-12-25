"""Custom procedural Blender 5.3 asset builders for the `rice_fish_shorts` project."""

from __future__ import annotations

import math

import bpy  # type: ignore[import-not-found]

from clipforge.blender.generators.flora import _make_curve_tube
from clipforge.blender.styles import make_stylized_material


def build_fish_bucket(scene: bpy.types.Scene) -> None:
    """Build a stylized tilted farm water bucket with handle and rim (Principled BSDF for GLB)."""
    blue_mat = make_stylized_material("bucket_blue", "#2563eb", "cozy_stylized", roughness=0.35)
    rim_mat = make_stylized_material("bucket_rim", "#1d4ed8", "cozy_stylized", roughness=0.35)
    water_mat = make_stylized_material("bucket_water", "#38bdf8", "cozy_stylized", roughness=0.15)
    wire_mat = make_stylized_material("bucket_handle", "#cbd5e1", "cozy_stylized", roughness=0.25)

    bpy.ops.mesh.primitive_cone_add(
        vertices=24, radius1=0.19, radius2=0.26, depth=0.44, location=(0.0, 0.0, 0.22)
    )
    body = bpy.context.active_object
    body.name = "bucket_body"
    body.data.materials.append(blue_mat)

    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.26, minor_radius=0.022, location=(0.0, 0.0, 0.44)
    )
    rim = bpy.context.active_object
    rim.name = "bucket_rim"
    rim.data.materials.append(rim_mat)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=22, radius=0.235, depth=0.04, location=(0.0, 0.0, 0.37)
    )
    water = bpy.context.active_object
    water.name = "bucket_water_top"
    water.data.materials.append(water_mat)

    root = bpy.data.objects.new("bucket_handle_holder", None)
    scene.collection.objects.link(root)
    handle = _make_curve_tube(
        "bucket_bail",
        [
            (-0.26, 0.0, 0.44),
            (-0.18, 0.0, 0.66),
            (0.0, 0.0, 0.72),
            (0.18, 0.0, 0.66),
            (0.26, 0.0, 0.44),
        ],
        0.014,
        wire_mat,
        root,
        taper_end=1.0,
    )
    handle.rotation_euler = (math.radians(18.0), 0.0, 0.0)


BUILDERS = {
    "fish_bucket": build_fish_bucket,
}
