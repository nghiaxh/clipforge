"""Central dispatcher mapping PropKind strings to procedural Blender 5.3 generators."""

from __future__ import annotations

import math

import bpy  # type: ignore[import-not-found]

from clipforge.blender.animator import PropHandle
from clipforge.blender.generators.creatures_fx import (
    create_bird,
    create_crab,
    create_fish,
    create_slug,
)
from clipforge.blender.generators.flora import (
    create_rice_cluster,
    create_straw_mulch,
    create_strawberry_plant,
    create_weed_patch,
)
from clipforge.blender.generators.props import (
    create_bamboo_gate,
    create_cup_trap,
    create_drip_pipe,
    create_hoop_net,
    create_simple_hut_prop,
    create_watering_can,
)
from clipforge.blender.generators.terrain import (
    _build_stylized_tree,
    create_paddy_field,
    create_raised_bed,
)


def dispatch_procedural_prop(
    scene: bpy.types.Scene,
    spec: dict,
    style_name: str,
    seed: int,
    cutaway_obj: bpy.types.Object | None = None,
) -> PropHandle | None:
    kind = spec.get("kind") or spec.get("type") or "cube"
    prop_id = spec["id"]
    loc = tuple(spec.get("location", (0.0, 0.0, 0.0)))
    rot_deg = tuple(spec.get("rotation", (0.0, 0.0, 0.0)))
    scale = tuple(spec.get("scale", (1.0, 1.0, 1.0)))
    color = spec.get("color", "#38bdf8")
    params = spec.get("params") or {}

    handle: PropHandle | None = None

    if kind in ("raised_bed", "soil_cutaway"):
        handle = create_raised_bed(scene, prop_id, loc, style_name, seed, cutaway_obj=cutaway_obj)
    elif kind == "paddy_field":
        handle, _ = create_paddy_field(
            scene, prop_id, loc, style_name, seed, cutaway_obj=cutaway_obj
        )
    elif kind == "strawberry_plant":
        handle = create_strawberry_plant(
            scene, prop_id, loc, scale, color, params, style_name, seed
        )
    elif kind in ("rice_cluster", "plant_row"):
        handle = create_rice_cluster(scene, prop_id, loc, scale, color, params, style_name, seed)
    elif kind == "weed_patch":
        handle = create_weed_patch(scene, prop_id, loc, scale, params, style_name, seed)
    elif kind == "straw_mulch":
        handle = create_straw_mulch(scene, prop_id, loc, scale, params, style_name, seed)
    elif kind == "hoop_net":
        handle = create_hoop_net(scene, prop_id, loc, scale, params, style_name)
    elif kind == "drip_pipe":
        handle = create_drip_pipe(scene, prop_id, loc, scale, params, style_name)
    elif kind == "cup_trap":
        handle = create_cup_trap(scene, prop_id, loc, scale, style_name)
    elif kind == "bamboo_gate":
        handle = create_bamboo_gate(scene, prop_id, loc, scale, style_name)
    elif kind == "watering_can":
        handle = create_watering_can(scene, prop_id, loc, scale, color, style_name)
    elif kind == "farm_hut":
        handle = create_simple_hut_prop(scene, prop_id, loc, scale, params, style_name)
    elif kind == "tree_backdrop":
        root = bpy.data.objects.new(f"root_{prop_id}", None)
        root.location = loc
        root.scale = scale
        scene.collection.objects.link(root)
        objs = _build_stylized_tree(scene, prop_id, (0.0, 0.0, 0.0), 1.0, style_name, root)
        handle = PropHandle(prop_id=prop_id, root=root, meshes=objs, base_scale=scale)
    elif kind == "bird":
        handle = create_bird(scene, prop_id, loc, scale, color, style_name)
    elif kind == "fish":
        handle = create_fish(scene, prop_id, loc, scale, color, style_name)
    elif kind == "slug":
        handle = create_slug(scene, prop_id, loc, scale, style_name)
    elif kind == "crab":
        handle = create_crab(scene, prop_id, loc, scale, style_name)

    if handle is not None:
        handle.root.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        handle.base_scale = scale

    return handle
