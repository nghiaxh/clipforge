"""Procedural stylized creatures: bird, koi fish, garden slug, and paddy mud crab."""

from __future__ import annotations

import math

import bpy  # type: ignore[import-not-found]

from clipforge.blender.animator import PropHandle
from clipforge.blender.styles import make_stylized_material


def _sphere_part(
    name: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    mat: bpy.types.Material,
    parent: bpy.types.Object,
    rot: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    obj.parent = parent
    return obj


def create_bird(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    color_hex: str,
    style_name: str,
) -> PropHandle:
    """Build stylized plump blackbird with bright yellow beak and expressive eyes."""
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    root.scale = scale
    scene.collection.objects.link(root)

    body_hex = color_hex if color_hex != "#38bdf8" else "#1e293b"
    body_mat = make_stylized_material(f"{prop_id}_feather", body_hex, style_name, roughness=0.55)
    beak_mat = make_stylized_material(f"{prop_id}_beak", "#f59e0b", style_name, roughness=0.35)
    eye_mat = make_stylized_material(f"{prop_id}_eye", "#f8fafc", style_name, roughness=0.2)
    meshes: list[bpy.types.Object] = []

    meshes.append(
        _sphere_part(f"{prop_id}_body", (0.0, 0.0, 0.12), (0.16, 0.11, 0.11), body_mat, root)
    )
    meshes.append(
        _sphere_part(f"{prop_id}_head", (0.14, 0.0, 0.20), (0.095, 0.088, 0.092), body_mat, root)
    )
    meshes.append(
        _sphere_part(
            f"{prop_id}_tail",
            (-0.19, 0.0, 0.15),
            (0.11, 0.045, 0.02),
            body_mat,
            root,
            (0.0, -0.3, 0.0),
        )
    )
    for side in (-1, 1):
        meshes.append(
            _sphere_part(
                f"{prop_id}_wing_{side}",
                (-0.02, side * 0.10, 0.13),
                (0.12, 0.025, 0.07),
                body_mat,
                root,
            )
        )
        meshes.append(
            _sphere_part(
                f"{prop_id}_eye_{side}",
                (0.19, side * 0.068, 0.22),
                (0.020, 0.015, 0.020),
                eye_mat,
                root,
            )
        )

    bpy.ops.mesh.primitive_cone_add(
        vertices=12, radius1=0.032, depth=0.10, location=(0.26, 0.0, 0.19)
    )
    beak = bpy.context.active_object
    beak.name = f"{prop_id}_beak"
    beak.rotation_euler = (0.0, math.pi / 2, 0.0)
    beak.data.materials.append(beak_mat)
    beak.parent = root
    meshes.append(beak)

    return PropHandle(prop_id=prop_id, root=root, meshes=meshes, base_scale=scale)


def create_fish(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    color_hex: str,
    style_name: str,
) -> PropHandle:
    """Build stylized orange/gold carp fish with fins and eyes."""
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    root.scale = scale
    scene.collection.objects.link(root)

    fish_hex = color_hex if color_hex != "#38bdf8" else "#f97316"
    body_mat = make_stylized_material(f"{prop_id}_scale", fish_hex, style_name, roughness=0.25)
    fin_mat = make_stylized_material(f"{prop_id}_fin", "#fb923c", style_name, roughness=0.35)
    eye_mat = make_stylized_material(f"{prop_id}_eye", "#0f172a", style_name, roughness=0.15)
    meshes: list[bpy.types.Object] = []

    meshes.append(
        _sphere_part(f"{prop_id}_body", (0.0, 0.0, 0.0), (0.22, 0.075, 0.095), body_mat, root)
    )
    meshes.append(
        _sphere_part(f"{prop_id}_tail", (-0.25, 0.0, 0.01), (0.09, 0.015, 0.11), fin_mat, root)
    )
    meshes.append(
        _sphere_part(f"{prop_id}_dorsal", (-0.03, 0.0, 0.10), (0.09, 0.012, 0.045), fin_mat, root)
    )
    for side in (-1, 1):
        meshes.append(
            _sphere_part(
                f"{prop_id}_eye_{side}",
                (0.15, side * 0.055, 0.025),
                (0.018, 0.012, 0.018),
                eye_mat,
                root,
            )
        )
    return PropHandle(prop_id=prop_id, root=root, meshes=meshes, base_scale=scale)


def create_slug(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    style_name: str,
) -> PropHandle:
    """Build garden slug with soft elongated body and twin feelers."""
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    root.scale = scale
    scene.collection.objects.link(root)

    slug_mat = make_stylized_material(f"{prop_id}_skin", "#92400e", style_name, roughness=0.30)
    meshes: list[bpy.types.Object] = []
    meshes.append(
        _sphere_part(f"{prop_id}_torso", (0.0, 0.0, 0.04), (0.15, 0.05, 0.045), slug_mat, root)
    )
    meshes.append(
        _sphere_part(f"{prop_id}_head", (0.13, 0.0, 0.055), (0.055, 0.042, 0.042), slug_mat, root)
    )
    for side in (-1, 1):
        meshes.append(
            _sphere_part(
                f"{prop_id}_feeler_{side}",
                (0.17, side * 0.025, 0.095),
                (0.01, 0.01, 0.035),
                slug_mat,
                root,
                (0.0, 0.35, 0.0),
            )
        )
    return PropHandle(prop_id=prop_id, root=root, meshes=meshes, base_scale=scale)


def create_crab(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    style_name: str,
) -> PropHandle:
    """Build paddy mud crab with carapace, eye stalks, legs, and front pincers."""
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    root.scale = scale
    scene.collection.objects.link(root)

    shell_mat = make_stylized_material(f"{prop_id}_shell", "#b45309", style_name, roughness=0.45)
    eye_mat = make_stylized_material(f"{prop_id}_eye", "#f8fafc", style_name, roughness=0.2)
    meshes: list[bpy.types.Object] = []

    meshes.append(
        _sphere_part(f"{prop_id}_shell", (0.0, 0.0, 0.08), (0.15, 0.12, 0.065), shell_mat, root)
    )
    for side in (-1, 1):
        meshes.append(
            _sphere_part(
                f"{prop_id}_claw_{side}",
                (side * 0.18, -0.13, 0.09),
                (0.065, 0.045, 0.04),
                shell_mat,
                root,
            )
        )
        meshes.append(
            _sphere_part(
                f"{prop_id}_eye_{side}",
                (side * 0.055, -0.10, 0.15),
                (0.022, 0.022, 0.028),
                eye_mat,
                root,
            )
        )
        for leg_idx in range(3):
            meshes.append(
                _sphere_part(
                    f"{prop_id}_leg_{side}_{leg_idx}",
                    (side * 0.19, -0.04 + leg_idx * 0.06, 0.04),
                    (0.08, 0.015, 0.018),
                    shell_mat,
                    root,
                    (0.0, side * 0.45, 0.0),
                )
            )
    return PropHandle(prop_id=prop_id, root=root, meshes=meshes, base_scale=scale)
