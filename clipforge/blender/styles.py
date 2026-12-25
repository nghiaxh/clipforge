"""Blender 5.3 render engine, lighting rig, Freestyle outlines, and stylized shaders."""

from __future__ import annotations

from dataclasses import dataclass

import bpy  # type: ignore[import-not-found]


def hex_to_rgba(hex_color: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    h = hex_color.lstrip("#")
    r = (int(h[0:2], 16) / 255.0) ** 2.2
    g = (int(h[2:4], 16) / 255.0) ** 2.2
    b = (int(h[4:6], 16) / 255.0) ** 2.2
    return (r, g, b, alpha)


def scale_rgba(
    rgba: tuple[float, float, float, float], factor: float
) -> tuple[float, float, float, float]:
    return (
        min(1.0, rgba[0] * factor),
        min(1.0, rgba[1] * factor),
        min(1.0, rgba[2] * factor),
        rgba[3],
    )


@dataclass
class LightingRig:
    bg_node: bpy.types.Node
    sun_obj: bpy.types.Object
    sun_data: bpy.types.Light
    fill_data: bpy.types.Light
    rim_data: bpy.types.Light


def configure_render_and_style(
    scene: bpy.types.Scene,
    video_cfg: dict,
    style_name: str,
) -> None:
    """Configure Blender 5.3 EEVEE quality, color management, and optional Freestyle ink."""
    quality = video_cfg.get("quality", "standard")
    scene.render.resolution_x = int(video_cfg["width"])
    scene.render.resolution_y = int(video_cfg["height"])
    scene.render.fps = int(video_cfg["fps"])

    res_pct_map = {
        "draft": 50,
        "preview": 65,
        "standard": 100,
        "high": 100,
        "cinematic": 100,
    }
    samples_map = {
        "draft": 8,
        "preview": 16,
        "standard": 32,
        "high": 64,
        "cinematic": 96,
    }
    scene.render.resolution_percentage = res_pct_map.get(quality, 100)

    engine_items = bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items
    available = {e.identifier for e in engine_items}
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in available else next(iter(available))

    if hasattr(scene, "eevee"):
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = samples_map.get(quality, 32)
        if hasattr(scene.eevee, "use_shadows"):
            scene.eevee.use_shadows = True

    if hasattr(scene, "view_settings"):
        vt_items = {
            e.identifier for e in scene.view_settings.bl_rna.properties["view_transform"].enum_items
        }
        if style_name == "toon_outline" and "Standard" in vt_items:
            scene.view_settings.view_transform = "Standard"
        elif "AgX" in vt_items:
            scene.view_settings.view_transform = "AgX"

    if (
        style_name == "toon_outline"
        and quality != "draft"
        and hasattr(scene.render, "use_freestyle")
    ):
        scene.render.use_freestyle = True
        scene.render.line_thickness_mode = "RELATIVE"
        scene.render.line_thickness = 1.9
        vl = scene.view_layers[0]
        vl.use_freestyle = True
        fs = vl.freestyle_settings
        ls = fs.linesets[0] if fs.linesets else fs.linesets.new("ShortsInk")
        ls.select_silhouette = True
        ls.select_border = True
        ls.select_crease = True
        ls.select_contour = True
        if ls.linestyle:
            ls.linestyle.color = (0.05, 0.04, 0.04)
            ls.linestyle.thickness = 1.8
    elif hasattr(scene.render, "use_freestyle"):
        scene.render.use_freestyle = False


def setup_lighting_rig(scene: bpy.types.Scene, bg_hex: str) -> LightingRig:
    """Create 3-point warm sunlight + sky fill + rim light rig."""
    world = bpy.data.worlds.new("ClipForgeWorld")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    bg_node = world.node_tree.nodes.get("Background")
    if bg_node is None:
        bg_node = world.node_tree.nodes.new("ShaderNodeBackground")
    bg_node.inputs["Color"].default_value = hex_to_rgba(bg_hex)
    bg_node.inputs["Strength"].default_value = 0.85

    sun_data = bpy.data.lights.new("SunKey", type="SUN")
    sun_data.energy = 3.6
    sun_data.angle = 0.14
    sun_data.color = (1.0, 0.96, 0.88)
    sun_obj = bpy.data.objects.new("SunKey", sun_data)
    sun_obj.rotation_euler = (0.78, 0.22, 0.62)
    scene.collection.objects.link(sun_obj)

    fill_data = bpy.data.lights.new("SkyFill", type="AREA")
    fill_data.energy = 180.0
    fill_data.size = 9.0
    fill_data.color = (0.82, 0.92, 1.0)
    fill_obj = bpy.data.objects.new("SkyFill", fill_data)
    fill_obj.location = (-5.5, -5.0, 6.5)
    fill_obj.rotation_euler = (0.85, -0.45, -0.6)
    scene.collection.objects.link(fill_obj)

    rim_data = bpy.data.lights.new("BackRim", type="AREA")
    rim_data.energy = 140.0
    rim_data.size = 6.0
    rim_data.color = (1.0, 0.95, 0.85)
    rim_obj = bpy.data.objects.new("BackRim", rim_data)
    rim_obj.location = (-3.0, 6.0, 5.0)
    rim_obj.rotation_euler = (-0.9, -0.3, 0.4)
    scene.collection.objects.link(rim_obj)

    return LightingRig(
        bg_node=bg_node,
        sun_obj=sun_obj,
        sun_data=sun_data,
        fill_data=fill_data,
        rim_data=rim_data,
    )


def make_stylized_material(
    name: str,
    color_hex: str,
    style_name: str,
    metallic: float = 0.05,
    roughness: float = 0.6,
    alpha: float = 1.0,
    use_object_color: bool = False,
) -> bpy.types.Material:
    """Create either a stepped Cel/Toon material or a warm Cozy PBR material."""
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True

    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (620, 0)

    base_rgba = hex_to_rgba(color_hex, alpha=alpha)

    if alpha < 0.99:
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (220, 0)
        bsdf.inputs["Base Color"].default_value = base_rgba
        bsdf.inputs["Roughness"].default_value = min(0.25, roughness)
        bsdf.inputs["Alpha"].default_value = alpha
        links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return mat

    if style_name == "toon_outline":
        diffuse = nodes.new("ShaderNodeBsdfDiffuse")
        diffuse.location = (-180, 0)
        s2r = nodes.new("ShaderNodeShaderToRGB")
        s2r.location = (20, 0)
        lum_ramp = nodes.new("ShaderNodeValToRGB")
        lum_ramp.location = (210, 120)
        cr = lum_ramp.color_ramp
        cr.interpolation = "CONSTANT"
        cr.elements[0].position = 0.0
        cr.elements[0].color = (0.46, 0.44, 0.50, 1.0)
        cr.elements[1].position = 0.34
        cr.elements[1].color = (0.86, 0.86, 0.88, 1.0)
        hi = cr.elements.new(0.76)
        hi.color = (1.0, 0.99, 0.96, 1.0)

        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.location = (430, 0)

        if use_object_color:
            obj_info = nodes.new("ShaderNodeObjectInfo")
            obj_info.location = (180, -140)
            links.new(obj_info.outputs["Color"], mix.inputs[6])
        else:
            mix.inputs[6].default_value = base_rgba

        diffuse.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        links.new(diffuse.outputs["BSDF"], s2r.inputs["Shader"])
        links.new(s2r.outputs["Color"], lum_ramp.inputs["Fac"])
        links.new(lum_ramp.outputs["Color"], mix.inputs[7])
        links.new(mix.outputs[2], out.inputs["Surface"])
        return mat

    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (240, 0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if use_object_color:
        obj_info = nodes.new("ShaderNodeObjectInfo")
        obj_info.location = (-40, 0)
        links.new(obj_info.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = base_rgba
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat
