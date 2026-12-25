"""Procedural botanical generators: strawberry plants, growing roots, rice rows, weeds, mulch."""

from __future__ import annotations

import math
import random

import bpy  # type: ignore[import-not-found]

from clipforge.blender.animator import PropHandle
from clipforge.blender.generators.materials import get_procedural_material
from clipforge.blender.styles import hex_to_rgba, make_stylized_material


def _make_curve_tube(
    name: str,
    points: list[tuple[float, float, float]],
    bevel_depth: float,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
    taper_end: float = 0.25,
) -> bpy.types.Object:
    curve_data = bpy.data.curves.new(name=f"{name}_curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = bevel_depth
    curve_data.bevel_resolution = 3

    spline = curve_data.splines.new(type="POLY")
    spline.points.add(len(points) - 1)
    n = max(1, len(points) - 1)
    for idx, (x, y, z) in enumerate(points):
        spline.points[idx].co = (x, y, z, 1.0)
        spline.points[idx].radius = 1.0 - (1.0 - taper_end) * (idx / float(n))

    obj = bpy.data.objects.new(name, curve_data)
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    return obj


def _build_root_cluster(
    prop_id: str,
    style_name: str,
    parent: bpy.types.Object,
    rng: random.Random,
    initial_grow: float = 0.35,
    depth: float = 0.45,
) -> tuple[bpy.types.Object, list[bpy.types.Object]]:
    root_pivot = bpy.data.objects.new(f"{prop_id}_roots_pivot", None)
    root_pivot.location = (0.0, 0.0, -0.02)
    root_pivot.scale = (initial_grow, initial_grow, initial_grow)
    bpy.context.scene.collection.objects.link(root_pivot)
    root_pivot.parent = parent

    root_mat = make_stylized_material(f"mat_{prop_id}_root", "#fef3c7", style_name, roughness=0.8)
    strands: list[bpy.types.Object] = []
    for idx in range(7):
        ang = (2.0 * math.pi * idx) / 7.0 + rng.uniform(-0.2, 0.2)
        spread = rng.uniform(0.10, 0.24)
        pts = [
            (0.0, 0.0, 0.0),
            (math.cos(ang) * spread * 0.45, math.sin(ang) * spread * 0.45, -depth * 0.45),
            (math.cos(ang) * spread, math.sin(ang) * spread, -depth * rng.uniform(0.8, 1.1)),
        ]
        strands.append(
            _make_curve_tube(
                f"{prop_id}_root_{idx}", pts, 0.014, root_mat, root_pivot, taper_end=0.15
            )
        )
    return root_pivot, strands


def create_strawberry_plant(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    color_hex: str,
    params: dict,
    style_name: str,
    seed: int,
) -> PropHandle:
    """Build stylized strawberry bush with rosette leaves, white flowers, berries, and roots."""
    rng = random.Random(seed + hash(prop_id) % 1000)
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    root.scale = scale
    scene.collection.objects.link(root)

    leaf_mat = get_procedural_material(f"{prop_id}_leaf", "leaf", style_name)
    petal_mat = make_stylized_material(f"{prop_id}_petal", "#ffffff", style_name, roughness=0.5)
    center_mat = make_stylized_material(f"{prop_id}_pollen", "#facc15", style_name, roughness=0.5)
    berry_color = str(params.get("berry_color", color_hex if color_hex != "#38bdf8" else "#dc2626"))
    berry_mat = make_stylized_material(
        f"{prop_id}_berry", berry_color, style_name, roughness=0.38, use_object_color=True
    )

    all_meshes: list[bpy.types.Object] = []
    berry_meshes: list[bpy.types.Object] = []

    # 7 arching green leaves
    leaf_count = int(params.get("leaves", 7))
    for idx in range(leaf_count):
        ang = (2.0 * math.pi * idx) / float(leaf_count) + rng.uniform(-0.15, 0.15)
        dist = 0.18 + (idx % 2) * 0.05
        lx = math.cos(ang) * dist
        ly = math.sin(ang) * dist
        lz = 0.11 + (idx % 2) * 0.04
        _make_curve_tube(
            f"{prop_id}_stem_{idx}",
            [(0.0, 0.0, 0.0), (lx * 0.55, ly * 0.55, lz + 0.05), (lx, ly, lz)],
            0.012,
            leaf_mat,
            root,
        )
        bpy.ops.mesh.primitive_uv_sphere_add(
            segments=12, ring_count=8, radius=0.11, location=(lx, ly, lz)
        )
        leaf = bpy.context.active_object
        leaf.name = f"{prop_id}_leaf_{idx}"
        leaf.scale = (1.25, 0.85, 0.16)
        leaf.rotation_euler = (math.sin(ang) * 0.35, -math.cos(ang) * 0.35, ang)
        leaf.data.materials.append(leaf_mat)
        leaf.parent = root
        all_meshes.append(leaf)

    # 2 small white blossoms
    for f_idx, f_ang in enumerate((0.6, 3.6)):
        fx, fy, fz = math.cos(f_ang) * 0.14, math.sin(f_ang) * 0.14, 0.19
        bpy.ops.mesh.primitive_uv_sphere_add(
            segments=10, ring_count=8, radius=0.025, location=(fx, fy, fz)
        )
        core = bpy.context.active_object
        core.name = f"{prop_id}_flw_core_{f_idx}"
        core.data.materials.append(center_mat)
        core.parent = root
        all_meshes.append(core)
        for p_idx in range(5):
            pa = (2.0 * math.pi * p_idx) / 5.0
            bpy.ops.mesh.primitive_uv_sphere_add(
                segments=10,
                ring_count=6,
                radius=0.024,
                location=(fx + math.cos(pa) * 0.032, fy + math.sin(pa) * 0.032, fz),
            )
            pet = bpy.context.active_object
            pet.name = f"{prop_id}_petal_{f_idx}_{p_idx}"
            pet.scale = (1.0, 1.0, 0.35)
            pet.data.materials.append(petal_mat)
            pet.parent = root
            all_meshes.append(pet)

    # 3 plump berries positioned near front/sides so camera sees ripeness/mold changes clearly
    for b_idx, b_ang in enumerate((-1.1, -1.9, 0.15)):
        bx, by, bz = math.cos(b_ang) * 0.22, math.sin(b_ang) * 0.22, 0.045
        bpy.ops.mesh.primitive_cone_add(
            vertices=14, radius1=0.052, radius2=0.015, depth=0.095, location=(bx, by, bz)
        )
        berry = bpy.context.active_object
        berry.name = f"{prop_id}_berry_{b_idx}"
        berry.rotation_euler = (math.pi, 0.15, 0.0)
        bev = berry.modifiers.new("SmoothBerry", "SUBSURF")
        bev.levels = 1
        bev.render_levels = 1
        berry.color = hex_to_rgba(berry_color)
        berry.data.materials.append(berry_mat)
        berry.parent = root
        berry_meshes.append(berry)

    initial_grow = float(params.get("root_grow", 0.35))
    root_pivot, _ = _build_root_cluster(prop_id, style_name, root, rng, initial_grow=initial_grow)

    # Put berry_meshes in `meshes` so `morph` `to_color` recolors the berries cleanly
    return PropHandle(
        prop_id=prop_id,
        root=root,
        meshes=berry_meshes or all_meshes,
        grow_targets=[root_pivot],
        base_scale=scale,
    )


def create_rice_cluster(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    color_hex: str,
    params: dict,
    style_name: str,
    seed: int,
) -> PropHandle:
    """Create either a single rice tuft or a multi-row grid of paddy rice plants with roots."""
    rng = random.Random(seed + hash(prop_id) % 1000)
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    root.scale = scale
    scene.collection.objects.link(root)

    rows = int(params.get("rows", 3))
    cols = int(params.get("cols", 5))
    spacing_x = float(params.get("spacing_x", 0.55))
    spacing_y = float(params.get("spacing_y", 0.55))
    blade_hex = color_hex if color_hex != "#38bdf8" else "#4ade80"
    blade_mat = make_stylized_material(
        f"mat_{prop_id}_rice", blade_hex, style_name, roughness=0.55, use_object_color=True
    )

    meshes: list[bpy.types.Object] = []
    grow_targets: list[bpy.types.Object] = []
    initial_grow = float(params.get("root_grow", 0.25))

    for r in range(rows):
        for c in range(cols):
            ox = (c - (cols - 1) / 2.0) * spacing_x
            oy = (r - (rows - 1) / 2.0) * spacing_y
            tuft = bpy.data.objects.new(f"{prop_id}_tuft_{r}_{c}", None)
            tuft.location = (ox, oy, 0.0)
            scene.collection.objects.link(tuft)
            tuft.parent = root

            for b in range(5):
                ang = (2.0 * math.pi * b) / 5.0 + rng.uniform(-0.25, 0.25)
                lean = rng.uniform(0.10, 0.20)
                h = rng.uniform(0.38, 0.52)
                blade = _make_curve_tube(
                    f"{prop_id}_blade_{r}_{c}_{b}",
                    [
                        (0.0, 0.0, 0.0),
                        (math.cos(ang) * lean * 0.4, math.sin(ang) * lean * 0.4, h * 0.6),
                        (math.cos(ang) * lean, math.sin(ang) * lean, h),
                    ],
                    0.013,
                    blade_mat,
                    tuft,
                    taper_end=0.1,
                )
                blade.color = hex_to_rgba(blade_hex)
                meshes.append(blade)

            if r == 0:
                rp, _ = _build_root_cluster(
                    f"{prop_id}_{c}", style_name, tuft, rng, initial_grow=initial_grow, depth=0.38
                )
                grow_targets.append(rp)

    return PropHandle(
        prop_id=prop_id,
        root=root,
        meshes=meshes,
        grow_targets=grow_targets,
        base_scale=scale,
    )


def create_weed_patch(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    params: dict,
    style_name: str,
    seed: int,
) -> PropHandle:
    """Create invasive broadleaf/cattail weeds scattered between crop rows."""
    rng = random.Random(seed + 313)
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    root.scale = scale
    scene.collection.objects.link(root)

    count = int(params.get("count", 18))
    spread_x = float(params.get("spread_x", 2.2))
    spread_y = float(params.get("spread_y", 1.5))
    stalk_mat = make_stylized_material(
        f"mat_{prop_id}_weed", "#84cc16", style_name, roughness=0.7, use_object_color=True
    )
    head_mat = make_stylized_material(
        f"mat_{prop_id}_head", "#c2410c", style_name, roughness=0.75, use_object_color=True
    )
    meshes: list[bpy.types.Object] = []

    for idx in range(count):
        wx = rng.uniform(-spread_x / 2, spread_x / 2)
        wy = rng.uniform(-spread_y / 2, spread_y / 2)
        wh = rng.uniform(0.26, 0.48)
        stalk = _make_curve_tube(
            f"{prop_id}_stalk_{idx}",
            [(wx, wy, 0.0), (wx + rng.uniform(-0.06, 0.06), wy, wh)],
            0.015,
            stalk_mat,
            root,
        )
        stalk.color = hex_to_rgba("#84cc16")
        meshes.append(stalk)

        if idx % 2 == 0:
            bpy.ops.mesh.primitive_uv_sphere_add(
                segments=10, ring_count=8, radius=0.032, location=(wx, wy, wh)
            )
            head = bpy.context.active_object
            head.name = f"{prop_id}_head_{idx}"
            head.scale = (0.8, 0.8, 2.2)
            head.color = hex_to_rgba("#c2410c")
            head.data.materials.append(head_mat)
            head.parent = root
            meshes.append(head)

    return PropHandle(prop_id=prop_id, root=root, meshes=meshes, base_scale=scale)


def create_straw_mulch(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    params: dict,
    style_name: str,
    seed: int,
) -> PropHandle:
    """Scatter golden flattened straw stalks across a planter bed."""
    rng = random.Random(seed + 509)
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    root.scale = scale
    scene.collection.objects.link(root)

    straw_mat = get_procedural_material(f"{prop_id}_straw", "straw", style_name)
    width = float(params.get("width", 2.45))
    depth = float(params.get("depth", 1.55))
    count = int(params.get("count", 85))
    meshes: list[bpy.types.Object] = []

    for idx in range(count):
        sx = rng.uniform(-width / 2, width / 2)
        sy = rng.uniform(-depth / 2, depth / 2)
        sz = rng.uniform(0.0, 0.035)
        length = rng.uniform(0.24, 0.42)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sx, sy, sz))
        stalk = bpy.context.active_object
        stalk.name = f"{prop_id}_stalk_{idx}"
        stalk.scale = (length, 0.026, 0.012)
        stalk.rotation_euler = (
            rng.uniform(-0.08, 0.08),
            rng.uniform(-0.08, 0.08),
            rng.uniform(0, math.pi),
        )
        stalk.data.materials.append(straw_mat)
        stalk.parent = root
        meshes.append(stalk)

    return PropHandle(prop_id=prop_id, root=root, meshes=meshes, base_scale=scale)
