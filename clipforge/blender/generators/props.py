"""Procedural farm/garden equipment props: hoop nets, drip pipes, traps, bamboo gates, cans."""

from __future__ import annotations

import bmesh  # type: ignore[import-not-found]
import bpy  # type: ignore[import-not-found]

from clipforge.blender.animator import PropHandle
from clipforge.blender.generators.flora import _make_curve_tube
from clipforge.blender.generators.materials import get_procedural_material
from clipforge.blender.generators.terrain import _add_box, _build_background_hut
from clipforge.blender.styles import make_stylized_material


def create_hoop_net(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    params: dict,
    style_name: str,
) -> PropHandle:
    """Build white arched PVC hoops + fine green Wireframe mesh dome over a raised bed."""
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    root.scale = scale
    scene.collection.objects.link(root)

    hoop_mat = make_stylized_material(f"{prop_id}_hoop", "#f8fafc", style_name, roughness=0.35)
    net_mat = make_stylized_material(f"{prop_id}_net", "#14532d", style_name, roughness=0.6)
    length = float(params.get("length", 2.55))
    span = float(params.get("span", 1.68))
    arch_h = float(params.get("height", 0.72))
    meshes: list[bpy.types.Object] = []

    for h_idx in range(4):
        hx = -length / 2 + (length * h_idx) / 3.0
        pts = [
            (hx, -span / 2, 0.0),
            (hx, -span * 0.36, arch_h * 0.76),
            (hx, 0.0, arch_h),
            (hx, span * 0.36, arch_h * 0.76),
            (hx, span / 2, 0.0),
        ]
        meshes.append(_make_curve_tube(f"{prop_id}_hoop_{h_idx}", pts, 0.022, hoop_mat, root, 1.0))

    # Build subdivided half-cylinder mesh and turn into crisp netting via WIREFRAME modifier
    mesh_data = bpy.data.meshes.new(f"{prop_id}_dome_mesh")
    bm = bmesh.new()
    nx, ny = 18, 12
    verts = []
    for ix in range(nx + 1):
        px = -length / 2 + (length * ix) / nx
        row = []
        for iy in range(ny + 1):
            t = iy / float(ny)
            import math

            ang = math.pi * t
            py = -math.cos(ang) * (span / 2)
            pz = math.sin(ang) * arch_h
            row.append(bm.verts.new((px, py, pz)))
        verts.append(row)

    for ix in range(nx):
        for iy in range(ny):
            bm.faces.new(
                (verts[ix][iy], verts[ix + 1][iy], verts[ix + 1][iy + 1], verts[ix][iy + 1])
            )

    bm.to_mesh(mesh_data)
    bm.free()

    dome = bpy.data.objects.new(f"{prop_id}_netting", mesh_data)
    scene.collection.objects.link(dome)
    wf = dome.modifiers.new(name="NetWire", type="WIREFRAME")
    wf.thickness = 0.011
    dome.data.materials.append(net_mat)
    dome.parent = root
    meshes.append(dome)

    return PropHandle(prop_id=prop_id, root=root, meshes=meshes, base_scale=scale)


def create_drip_pipe(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    params: dict,
    style_name: str,
) -> PropHandle:
    """Build black drip irrigation hose with glowing cyan water droplets seeping downward."""
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    root.scale = scale
    scene.collection.objects.link(root)

    pipe_mat = make_stylized_material(f"{prop_id}_hose", "#1e293b", style_name, roughness=0.45)
    drop_mat = make_stylized_material(f"{prop_id}_drop", "#38bdf8", style_name, roughness=0.15)
    length = float(params.get("length", 2.4))
    meshes: list[bpy.types.Object] = []

    hose = _make_curve_tube(
        f"{prop_id}_main",
        [(-length / 2, 0.0, 0.03), (0.0, 0.0, 0.03), (length / 2, 0.0, 0.03)],
        0.028,
        pipe_mat,
        root,
        taper_end=1.0,
    )
    meshes.append(hose)

    for ix in range(9):
        dx = -length * 0.44 + (length * 0.88 * ix) / 8.0
        for row_z in (-0.08, -0.22, -0.36):
            bpy.ops.mesh.primitive_uv_sphere_add(
                segments=10, ring_count=8, radius=0.020, location=(dx, -0.05, row_z)
            )
            dr = bpy.context.active_object
            dr.name = f"{prop_id}_drop_{ix}_{abs(int(row_z * 100))}"
            dr.scale = (0.8, 0.8, 1.45)
            dr.data.materials.append(drop_mat)
            dr.parent = root
            meshes.append(dr)

    return PropHandle(prop_id=prop_id, root=root, meshes=meshes, base_scale=scale)


def create_cup_trap(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    style_name: str,
) -> PropHandle:
    """Build buried translucent cup filled with amber liquid and foam bubbles (slug trap)."""
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    root.scale = scale
    scene.collection.objects.link(root)

    cup_mat = get_procedural_material(f"{prop_id}_glass", "glass", style_name)
    beer_mat = make_stylized_material(f"{prop_id}_amber", "#d97706", style_name, roughness=0.25)
    foam_mat = make_stylized_material(f"{prop_id}_foam", "#fffbeb", style_name, roughness=0.8)
    meshes: list[bpy.types.Object] = []

    bpy.ops.mesh.primitive_cone_add(
        vertices=20, radius1=0.11, radius2=0.15, depth=0.34, location=(0.0, 0.0, -0.16)
    )
    cup = bpy.context.active_object
    cup.name = f"{prop_id}_cup"
    cup.data.materials.append(cup_mat)
    cup.parent = root
    meshes.append(cup)

    bpy.ops.mesh.primitive_cone_add(
        vertices=18, radius1=0.10, radius2=0.135, depth=0.24, location=(0.0, 0.0, -0.19)
    )
    liquid = bpy.context.active_object
    liquid.name = f"{prop_id}_liquid"
    liquid.data.materials.append(beer_mat)
    liquid.parent = root
    meshes.append(liquid)

    for idx, (fx, fy, fr) in enumerate(
        ((0.0, 0.0, 0.065), (-0.055, -0.03, 0.045), (0.055, -0.02, 0.045), (0.01, 0.05, 0.048))
    ):
        bpy.ops.mesh.primitive_uv_sphere_add(
            segments=10, ring_count=8, radius=fr, location=(fx, fy, -0.065)
        )
        fb = bpy.context.active_object
        fb.name = f"{prop_id}_foam_{idx}"
        fb.scale = (1.1, 1.1, 0.55)
        fb.data.materials.append(foam_mat)
        fb.parent = root
        meshes.append(fb)

    return PropHandle(prop_id=prop_id, root=root, meshes=meshes, base_scale=scale)


def create_bamboo_gate(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    style_name: str,
) -> PropHandle:
    """Build wooden sluice frame with vertical bamboo slats keeping fish inside."""
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    root.scale = scale
    scene.collection.objects.link(root)

    wood_mat = get_procedural_material(f"{prop_id}_wood", "wood", style_name)
    bamboo_mat = get_procedural_material(f"{prop_id}_bamboo", "bamboo", style_name)
    handle_mat = make_stylized_material(f"{prop_id}_crank", "#dc2626", style_name)
    meshes: list[bpy.types.Object] = []

    meshes.append(
        _add_box(f"{prop_id}_post_l", (-0.32, 0.0, 0.42), (0.09, 0.09, 0.84), wood_mat, root)
    )
    meshes.append(
        _add_box(f"{prop_id}_post_r", (0.32, 0.0, 0.42), (0.09, 0.09, 0.84), wood_mat, root)
    )
    meshes.append(_add_box(f"{prop_id}_beam", (0.0, 0.0, 0.82), (0.76, 0.11, 0.09), wood_mat, root))
    meshes.append(
        _add_box(f"{prop_id}_crank", (0.46, 0.0, 0.88), (0.22, 0.04, 0.04), handle_mat, root)
    )

    for idx in range(9):
        bx = -0.24 + idx * 0.06
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=10, radius=0.016, depth=0.46, location=(bx, 0.0, 0.24)
        )
        slat = bpy.context.active_object
        slat.name = f"{prop_id}_slat_{idx}"
        slat.data.materials.append(bamboo_mat)
        slat.parent = root
        meshes.append(slat)

    return PropHandle(prop_id=prop_id, root=root, meshes=meshes, base_scale=scale)


def create_watering_can(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    color_hex: str,
    style_name: str,
) -> PropHandle:
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    root.scale = scale
    scene.collection.objects.link(root)

    can_hex = color_hex if color_hex != "#38bdf8" else "#0d9488"
    body_mat = make_stylized_material(f"{prop_id}_body", can_hex, style_name, roughness=0.35)
    spout_mat = make_stylized_material(f"{prop_id}_rose", "#facc15", style_name, roughness=0.4)
    meshes: list[bpy.types.Object] = []

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=20, radius=0.18, depth=0.34, location=(0.0, 0.0, 0.17)
    )
    tank = bpy.context.active_object
    tank.name = f"{prop_id}_tank"
    tank.data.materials.append(body_mat)
    tank.parent = root
    meshes.append(tank)

    meshes.append(
        _make_curve_tube(
            f"{prop_id}_spout",
            [(0.14, 0.0, 0.12), (0.38, 0.0, 0.28), (0.46, 0.0, 0.33)],
            0.030,
            body_mat,
            root,
            taper_end=0.75,
        )
    )
    bpy.ops.mesh.primitive_cone_add(
        vertices=16, radius1=0.065, radius2=0.03, depth=0.06, location=(0.48, 0.0, 0.34)
    )
    rose = bpy.context.active_object
    rose.name = f"{prop_id}_rose"
    rose.rotation_euler = (0.0, 1.15, 0.0)
    rose.data.materials.append(spout_mat)
    rose.parent = root
    meshes.append(rose)

    meshes.append(
        _make_curve_tube(
            f"{prop_id}_handle",
            [(-0.12, 0.0, 0.32), (-0.28, 0.0, 0.24), (-0.16, 0.0, 0.08)],
            0.018,
            body_mat,
            root,
            taper_end=1.0,
        )
    )
    return PropHandle(prop_id=prop_id, root=root, meshes=meshes, base_scale=scale)


def create_simple_hut_prop(
    scene: bpy.types.Scene,
    prop_id: str,
    loc: tuple[float, float, float],
    scale: tuple[float, float, float],
    params: dict,
    style_name: str,
) -> PropHandle:
    root = bpy.data.objects.new(f"root_{prop_id}", None)
    root.location = loc
    root.scale = scale
    scene.collection.objects.link(root)
    objs = _build_background_hut(
        prop_id, (0.0, 0.0, 0.0), style_name, root, stilt=bool(params.get("stilt", False))
    )
    return PropHandle(prop_id=prop_id, root=root, meshes=objs, base_scale=scale)
