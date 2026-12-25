"""Procedural terrain, cutaway cross-section rig, raised garden bed, and rice paddy stages."""

from __future__ import annotations

import math
import random

import bpy  # type: ignore[import-not-found]

from clipforge.blender.animator import PropHandle
from clipforge.blender.generators.materials import get_procedural_material
from clipforge.blender.styles import make_stylized_material


def _add_box(
    name: str,
    loc: tuple[float, float, float],
    dims: tuple[float, float, float],
    mat: bpy.types.Material,
    parent: bpy.types.Object,
    bevel: float = 0.015,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        bev = obj.modifiers.new(name="Bevel", type="BEVEL")
        bev.width = bevel
        bev.segments = 2
    obj.data.materials.append(mat)
    obj.parent = parent
    return obj


def _apply_cutaway_boolean(mesh_obj: bpy.types.Object, cutter_obj: bpy.types.Object | None) -> None:
    if cutter_obj is None:
        return
    mod = mesh_obj.modifiers.new(name="CutawaySlice", type="BOOLEAN")
    mod.operation = "DIFFERENCE"
    solvers = {e.identifier for e in mod.bl_rna.properties["solver"].enum_items}
    mod.solver = (
        "MANIFOLD" if "MANIFOLD" in solvers else ("FLOAT" if "FLOAT" in solvers else "EXACT")
    )
    mod.object = cutter_obj


def create_cutaway_cutter(scene: bpy.types.Scene) -> PropHandle:
    """Create invisible Boolean cutter box parked off-stage until a `cutaway` action fires."""
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, -12.0, 0.25))
    cutter = bpy.context.active_object
    cutter.name = "cutaway_box"
    cutter.scale = (6.5, 2.4, 4.2)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    cutter.display_type = "WIRE"
    cutter.hide_render = True
    return PropHandle(prop_id="cutaway_box", root=cutter, meshes=[], base_scale=(1.0, 1.0, 1.0))


def create_rain_emitter(scene: bpy.types.Scene, style_name: str, seed: int) -> PropHandle:
    """Create deterministic falling rain streaks group (toggled on during `rain` beats)."""
    rng = random.Random(seed + 901)
    root = bpy.data.objects.new("root_rain_fx", None)
    scene.collection.objects.link(root)
    rain_mat = make_stylized_material("mat_rain_streak", "#bae6fd", style_name, alpha=0.55)
    meshes: list[bpy.types.Object] = []

    for idx in range(55):
        rx = rng.uniform(-2.6, 2.6)
        ry = rng.uniform(-2.2, 2.4)
        rz = rng.uniform(0.3, 3.8)
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=6, radius=0.012, depth=0.32, location=(rx, ry, rz)
        )
        drop = bpy.context.active_object
        drop.name = f"rain_drop_{idx}"
        drop.rotation_euler = (0.08, 0.12, 0.0)
        drop.data.materials.append(rain_mat)
        drop.parent = root
        drop.hide_render = True
        drop.hide_viewport = True
        meshes.append(drop)

    root.hide_render = True
    root.hide_viewport = True
    return PropHandle(prop_id="rain_fx", root=root, meshes=meshes)


def create_raised_bed(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    style_name: str,
    seed: int,
    cutaway_obj: bpy.types.Object | None = None,
) -> PropHandle:
    """Build wooden raised planter bed with cuttable front wall and two-layer soil."""
    rng = random.Random(seed + 17)
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    scene.collection.objects.link(root)

    wood_mat = get_procedural_material(f"{prop_id}_wood", "wood", style_name)
    topsoil_mat = get_procedural_material(f"{prop_id}_topsoil", "soil_wet", style_name)
    subsoil_mat = get_procedural_material(f"{prop_id}_subsoil", "soil_dry", style_name)
    stone_mat = get_procedural_material(f"{prop_id}_stone", "stone", style_name)

    w, d, h, wall = 2.8, 1.85, 0.68, 0.10
    meshes: list[bpy.types.Object] = []

    # Back, left, right wooden walls (3 stacked plank tiers for authentic Sil3D look)
    for tier in range(3):
        tz = 0.11 + tier * 0.22
        meshes.append(
            _add_box(f"{prop_id}_back_{tier}", (0.0, d / 2, tz), (w, wall, 0.205), wood_mat, root)
        )
        meshes.append(
            _add_box(f"{prop_id}_left_{tier}", (-w / 2, 0.0, tz), (wall, d, 0.205), wood_mat, root)
        )
        meshes.append(
            _add_box(f"{prop_id}_right_{tier}", (w / 2, 0.0, tz), (wall, d, 0.205), wood_mat, root)
        )

        front_plank = _add_box(
            f"{prop_id}_front_{tier}", (0.0, -d / 2, tz), (w, wall, 0.205), wood_mat, root
        )
        _apply_cutaway_boolean(front_plank, cutaway_obj)
        meshes.append(front_plank)

    # Corner posts
    for sx in (-1, 1):
        for sy in (-1, 1):
            post = _add_box(
                f"{prop_id}_post_{sx}_{sy}",
                (sx * (w / 2 + 0.01), sy * (d / 2 + 0.01), h / 2 + 0.02),
                (0.13, 0.13, h + 0.04),
                wood_mat,
                root,
            )
            if sy == -1:
                _apply_cutaway_boolean(post, cutaway_obj)
            meshes.append(post)

    # Layered soil fill (topsoil + subsoil) sliced cleanly when cutaway engages
    subsoil = _add_box(
        f"{prop_id}_subsoil",
        (0.0, 0.0, 0.20),
        (w - 0.10, d - 0.10, 0.38),
        subsoil_mat,
        root,
        bevel=0.0,
    )
    topsoil = _add_box(
        f"{prop_id}_topsoil",
        (0.0, 0.0, 0.50),
        (w - 0.10, d - 0.10, 0.23),
        topsoil_mat,
        root,
        bevel=0.01,
    )
    _apply_cutaway_boolean(subsoil, cutaway_obj)
    _apply_cutaway_boolean(topsoil, cutaway_obj)
    meshes.extend([subsoil, topsoil])

    # Small underground pebbles placed right along the y=0 cutaway plane
    for idx in range(10):
        px = rng.uniform(-1.05, 1.05)
        py = rng.uniform(-0.04, 0.08)
        pz = rng.uniform(0.08, 0.36)
        bpy.ops.mesh.primitive_ico_sphere_add(
            subdivisions=1, radius=rng.uniform(0.035, 0.065), location=(px, py, pz)
        )
        peb = bpy.context.active_object
        peb.name = f"{prop_id}_pebble_{idx}"
        peb.scale = (1.2, 0.7, 0.85)
        peb.data.materials.append(stone_mat)
        peb.parent = root
        meshes.append(peb)

    return PropHandle(prop_id=prop_id, root=root, meshes=meshes)


def create_paddy_field(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    style_name: str,
    seed: int,
    cutaway_obj: bpy.types.Object | None = None,
) -> tuple[PropHandle, PropHandle]:
    """Build flooded rice paddy basin with mud bunds, soil cross-section, and dynamic water."""
    rng = random.Random(seed + 43)
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    scene.collection.objects.link(root)

    mud_mat = get_procedural_material(f"{prop_id}_mud", "mud", style_name)
    soil_mat = get_procedural_material(f"{prop_id}_soil", "soil_dry", style_name)
    stone_mat = get_procedural_material(f"{prop_id}_stone", "stone", style_name)
    water_mat = get_procedural_material(f"{prop_id}_water", "water", style_name)

    w, d = 3.5, 2.7
    meshes: list[bpy.types.Object] = []

    # Deep soil block extending below z=0 so cutaway camera sees roots & burrowing fish/crabs
    deep_soil = _add_box(
        f"{prop_id}_deep_soil",
        (0.0, 0.0, -0.35),
        (w + 0.35, d + 0.35, 0.78),
        soil_mat,
        root,
        bevel=0.01,
    )
    _apply_cutaway_boolean(deep_soil, cutaway_obj)
    meshes.append(deep_soil)

    # Raised mud bunds around perimeter
    bund_h = 0.30
    meshes.append(
        _add_box(
            f"{prop_id}_bund_back",
            (0.0, d / 2, bund_h / 2),
            (w + 0.3, 0.32, bund_h),
            mud_mat,
            root,
            bevel=0.06,
        )
    )
    meshes.append(
        _add_box(
            f"{prop_id}_bund_left",
            (-w / 2, 0.0, bund_h / 2),
            (0.32, d + 0.3, bund_h),
            mud_mat,
            root,
            bevel=0.06,
        )
    )
    meshes.append(
        _add_box(
            f"{prop_id}_bund_right",
            (w / 2, 0.0, bund_h / 2),
            (0.32, d + 0.3, bund_h),
            mud_mat,
            root,
            bevel=0.06,
        )
    )
    front_bund = _add_box(
        f"{prop_id}_bund_front",
        (0.0, -d / 2, bund_h / 2),
        (w + 0.3, 0.32, bund_h),
        mud_mat,
        root,
        bevel=0.06,
    )
    _apply_cutaway_boolean(front_bund, cutaway_obj)
    meshes.append(front_bund)

    for idx in range(12):
        px = rng.uniform(-1.4, 1.4)
        py = rng.uniform(-0.05, 0.08)
        pz = rng.uniform(-0.62, -0.08)
        bpy.ops.mesh.primitive_ico_sphere_add(
            subdivisions=1, radius=rng.uniform(0.04, 0.09), location=(px, py, pz)
        )
        rock = bpy.context.active_object
        rock.name = f"{prop_id}_rock_{idx}"
        rock.scale = (1.25, 0.75, 0.85)
        rock.data.materials.append(stone_mat)
        rock.parent = root
        meshes.append(rock)

    # Dynamic water body
    water_obj = _add_box(
        "stage_water_mesh",
        (loc[0], loc[1], loc[2] + 0.14),
        (w - 0.18, d - 0.18, 0.24),
        water_mat,
        root,
        bevel=0.0,
    )
    water_obj.parent = None
    _apply_cutaway_boolean(water_obj, cutaway_obj)
    water_handle = PropHandle(prop_id="stage_water", root=water_obj, meshes=[water_obj])
    paddy_handle = PropHandle(prop_id=prop_id, root=root, meshes=meshes, water_obj=water_obj)
    return paddy_handle, water_handle


def _build_stylized_tree(
    scene: bpy.types.Scene,
    name: str,
    loc: tuple[float, float, float],
    scale: float,
    style_name: str,
    parent: bpy.types.Object,
) -> list[bpy.types.Object]:
    trunk_mat = get_procedural_material("tree_trunk", "wood", style_name)
    foliage_mat = get_procedural_material("tree_leaf", "leaf", style_name)
    objs: list[bpy.types.Object] = []

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=12,
        radius=0.14 * scale,
        depth=0.9 * scale,
        location=(loc[0], loc[1], loc[2] + 0.45 * scale),
    )
    trunk = bpy.context.active_object
    trunk.name = f"{name}_trunk"
    trunk.data.materials.append(trunk_mat)
    trunk.parent = parent
    objs.append(trunk)

    for idx, (ox, oy, oz, rad) in enumerate(
        ((0.0, 0.0, 1.15, 0.58), (-0.34, 0.12, 0.98, 0.42), (0.34, -0.1, 1.0, 0.44))
    ):
        bpy.ops.mesh.primitive_ico_sphere_add(
            subdivisions=2,
            radius=rad * scale,
            location=(loc[0] + ox * scale, loc[1] + oy * scale, loc[2] + oz * scale),
        )
        blob = bpy.context.active_object
        blob.name = f"{name}_canopy_{idx}"
        blob.data.materials.append(foliage_mat)
        blob.parent = parent
        objs.append(blob)
    return objs


def _build_background_hut(
    name: str,
    loc: tuple[float, float, float],
    style_name: str,
    parent: bpy.types.Object,
    stilt: bool = False,
) -> list[bpy.types.Object]:
    wood_mat = get_procedural_material("hut_wood", "wood", style_name)
    roof_mat = make_stylized_material(
        "hut_roof", "#eab308" if stilt else "#dc2626", style_name, roughness=0.75
    )
    wall_mat = make_stylized_material(
        "hut_wall", "#a16207" if stilt else "#2563eb", style_name, roughness=0.7
    )
    objs: list[bpy.types.Object] = []
    base_z = 0.55 if stilt else 0.0

    if stilt:
        for sx in (-0.75, 0.75):
            for sy in (-0.5, 0.5):
                objs.append(
                    _add_box(
                        f"{name}_stilt_{sx}_{sy}",
                        (loc[0] + sx, loc[1] + sy, 0.28),
                        (0.12, 0.12, 0.56),
                        wood_mat,
                        parent,
                    )
                )

    objs.append(
        _add_box(
            f"{name}_cabin", (loc[0], loc[1], base_z + 0.65), (1.8, 1.3, 1.25), wall_mat, parent
        )
    )

    bpy.ops.mesh.primitive_cone_add(
        vertices=4, radius1=1.45, depth=0.85, location=(loc[0], loc[1], base_z + 1.68)
    )
    roof = bpy.context.active_object
    roof.name = f"{name}_roof"
    roof.rotation_euler = (0.0, 0.0, math.pi / 4.0)
    roof.scale = (1.15, 0.88, 1.0)
    roof.data.materials.append(roof_mat)
    roof.parent = parent
    objs.append(roof)
    return objs


def build_world_kit(
    scene: bpy.types.Scene,
    kit_name: str,
    style_name: str,
    seed: int,
) -> tuple[dict[str, PropHandle], PropHandle | None, PropHandle | None, PropHandle | None]:
    """Assemble full persistent background stage, Boolean cutaway cutter, water, and rain."""
    handles: dict[str, PropHandle] = {}
    cutaway_handle = create_cutaway_cutter(scene)
    handles["cutaway_box"] = cutaway_handle
    rain_handle = create_rain_emitter(scene, style_name, seed)
    water_handle: PropHandle | None = None

    if kit_name == "none":
        return handles, cutaway_handle, None, rain_handle

    ground_root = bpy.data.objects.new("root_stage_ground", None)
    scene.collection.objects.link(ground_root)
    grass_mat = make_stylized_material("mat_lawn_grass", "#65a30d", style_name, roughness=0.85)
    ground_meshes: list[bpy.types.Object] = []

    # Solid lawn & deep earth backdrop so cutaway never exposes empty sky below z=0
    earth_mat = get_procedural_material("stage_earth_deep", "soil_dry", style_name)
    lawn = _add_box(
        "stage_lawn", (0.0, 1.2, -0.04), (16.0, 16.0, 0.08), grass_mat, ground_root, bevel=0.0
    )
    deep_earth = _add_box(
        "stage_deep_earth",
        (0.0, 2.2, -0.85),
        (16.0, 14.0, 1.62),
        earth_mat,
        ground_root,
        bevel=0.0,
    )
    _apply_cutaway_boolean(lawn, cutaway_handle.root)
    _apply_cutaway_boolean(deep_earth, cutaway_handle.root)
    ground_meshes.extend([lawn, deep_earth])

    if kit_name == "garden_yard":
        fence_mat = get_procedural_material("yard_fence", "wood", style_name)
        for ix in range(-6, 7):
            ground_meshes.append(
                _add_box(
                    f"fence_plank_{ix}",
                    (ix * 0.55, 2.75, 0.72),
                    (0.48, 0.08, 1.45),
                    fence_mat,
                    ground_root,
                )
            )
        ground_meshes.extend(
            _build_background_hut("shed", (2.1, 2.1, 0.0), style_name, ground_root, stilt=False)
        )
        for idx, tx in enumerate((-2.6, -1.2, 0.5, 3.2)):
            ground_meshes.extend(
                _build_stylized_tree(
                    scene, f"bg_tree_{idx}", (tx, 3.4, 0.0), 1.15, style_name, ground_root
                )
            )
        bed_handle = create_raised_bed(
            scene, "stage_bed", (0.0, 0.0, 0.0), style_name, seed, cutaway_obj=cutaway_handle.root
        )
        handles["stage_bed"] = bed_handle

    elif kit_name == "rice_paddy":
        ground_meshes.extend(
            _build_background_hut(
                "stilt_hut", (-0.8, 3.3, 0.0), style_name, ground_root, stilt=True
            )
        )
        for idx, tx in enumerate((-3.2, -1.9, 1.4, 2.9)):
            ground_meshes.extend(
                _build_stylized_tree(
                    scene, f"paddy_tree_{idx}", (tx, 4.1, 0.0), 1.25, style_name, ground_root
                )
            )
        # Foreground irrigation stream
        stream_mat = get_procedural_material("fg_stream", "water", style_name)
        ground_meshes.append(
            _add_box(
                "fg_stream_water",
                (0.0, -2.35, -0.02),
                (12.0, 0.58, 0.08),
                stream_mat,
                ground_root,
                bevel=0.0,
            )
        )
        paddy_handle, water_handle = create_paddy_field(
            scene, "stage_paddy", (0.0, 0.0, 0.0), style_name, seed, cutaway_obj=cutaway_handle.root
        )
        handles["stage_paddy"] = paddy_handle
        handles["stage_water"] = water_handle

    handles["stage_ground"] = PropHandle(
        prop_id="stage_ground", root=ground_root, meshes=ground_meshes
    )
    return handles, cutaway_handle, water_handle, rain_handle
