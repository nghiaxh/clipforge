"""Procedural node-based materials for Blender 5.3 (no external texture files required)."""

from __future__ import annotations

import bpy  # type: ignore[import-not-found]

from clipforge.blender.styles import hex_to_rgba, make_stylized_material

_PRESET_PALETTES: dict[str, tuple[str, str, float, float]] = {
    # preset -> (color_a_hex, color_b_hex, noise_scale, bump_strength)
    "wood": ("#8b5a2b", "#6e431d", 8.0, 0.14),
    "soil_dry": ("#7c5333", "#5c3a21", 26.0, 0.25),
    "soil_wet": ("#4a2e18", "#331e0e", 28.0, 0.22),
    "mud": ("#5c4028", "#3f2a18", 18.0, 0.18),
    "straw": ("#eab308", "#ca8a04", 16.0, 0.20),
    "leaf": ("#22c55e", "#15803d", 10.0, 0.08),
    "bamboo": ("#a3b14b", "#7c8a2e", 12.0, 0.12),
    "stone": ("#94a3b8", "#64748b", 14.0, 0.20),
    "metal": ("#cbd5e1", "#94a3b8", 6.0, 0.04),
}


def get_procedural_material(
    name: str,
    preset: str,
    style_name: str,
    fallback_hex: str = "#38bdf8",
    use_object_color: bool = False,
) -> bpy.types.Material:
    """Build or reuse a procedural stylized material."""
    cache_key = (
        f"cf_{style_name}_{preset}_{name}" if use_object_color else f"cf_{style_name}_{preset}"
    )
    existing = bpy.data.materials.get(cache_key)
    if existing is not None and preset != "auto":
        return existing

    if preset == "water":
        return make_stylized_material(
            name=cache_key,
            color_hex="#38bdf8",
            style_name=style_name,
            metallic=0.0,
            roughness=0.12,
            alpha=0.56,
        )

    if preset == "glass":
        return make_stylized_material(
            name=cache_key,
            color_hex="#e2e8f0",
            style_name=style_name,
            metallic=0.0,
            roughness=0.08,
            alpha=0.34,
        )

    if preset == "auto" or preset not in _PRESET_PALETTES or use_object_color:
        return make_stylized_material(
            name=f"mat_{name}",
            color_hex=fallback_hex,
            style_name=style_name,
            use_object_color=use_object_color,
        )

    col_a, col_b, tex_scale, bump_str = _PRESET_PALETTES[preset]
    mat = bpy.data.materials.new(name=cache_key)
    if mat.node_tree is None:
        mat.use_nodes = True

    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (740, 0)

    coord = nodes.new("ShaderNodeTexCoord")
    coord.location = (-520, 0)

    if preset in ("wood", "straw", "bamboo"):
        tex = nodes.new("ShaderNodeTexWave")
        tex.location = (-300, 40)
        tex.inputs["Scale"].default_value = tex_scale
        tex.inputs["Distortion"].default_value = 3.5
        tex.inputs["Detail"].default_value = 4.0
        fac_out = tex.outputs["Fac"]
    else:
        tex = nodes.new("ShaderNodeTexNoise")
        tex.location = (-300, 40)
        tex.inputs["Scale"].default_value = tex_scale
        tex.inputs["Detail"].default_value = 6.0
        tex.inputs["Roughness"].default_value = 0.65
        fac_out = tex.outputs["Fac"]

    links.new(coord.outputs["Object"], tex.inputs["Vector"])

    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.location = (-60, 100)
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = hex_to_rgba(col_b)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = hex_to_rgba(col_a)
    links.new(fac_out, ramp.inputs["Fac"])

    if style_name == "toon_outline":
        diffuse = nodes.new("ShaderNodeBsdfDiffuse")
        diffuse.location = (-60, -120)
        diffuse.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        s2r = nodes.new("ShaderNodeShaderToRGB")
        s2r.location = (130, -120)
        shade_ramp = nodes.new("ShaderNodeValToRGB")
        shade_ramp.location = (300, -120)
        cr = shade_ramp.color_ramp
        cr.interpolation = "CONSTANT"
        cr.elements[0].position = 0.0
        cr.elements[0].color = (0.50, 0.48, 0.54, 1.0)
        cr.elements[1].position = 0.36
        cr.elements[1].color = (0.88, 0.88, 0.90, 1.0)
        hi = cr.elements.new(0.78)
        hi.color = (1.0, 0.99, 0.96, 1.0)

        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.location = (540, 0)

        links.new(diffuse.outputs["BSDF"], s2r.inputs["Shader"])
        links.new(s2r.outputs["Color"], shade_ramp.inputs["Fac"])
        links.new(ramp.outputs["Color"], mix.inputs[6])
        links.new(shade_ramp.outputs["Color"], mix.inputs[7])
        links.new(mix.outputs[2], out.inputs["Surface"])
        return mat

    bump = nodes.new("ShaderNodeBump")
    bump.location = (160, -140)
    bump.inputs["Strength"].default_value = bump_str
    links.new(fac_out, bump.inputs["Height"])

    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (420, 0)
    bsdf.inputs["Metallic"].default_value = 0.7 if preset == "metal" else 0.02
    bsdf.inputs["Roughness"].default_value = 0.32 if preset == "metal" else 0.78
    links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat
