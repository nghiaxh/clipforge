"""Stateful Blender 5.3 animation controller for persistent world + beats."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

import bpy  # type: ignore[import-not-found]

from clipforge.blender.styles import LightingRig, hex_to_rgba

# Tuned for 1080x1920 (9:16) vertical framing: keeps action in the middle 55% safe zone
CAMERA_PRESETS: dict[str, dict[str, Any]] = {
    "isometric": {
        "location": (4.8, -5.8, 4.5),
        "target": (0.0, 0.0, 0.55),
        "lens": 40.0,
    },
    "wide": {
        "location": (0.0, -8.8, 5.4),
        "target": (0.0, 0.2, 0.6),
        "lens": 36.0,
    },
    "closeup": {
        "location": (1.85, -3.3, 1.85),
        "target": (0.0, 0.0, 0.65),
        "lens": 48.0,
    },
    "side_cutaway": {
        "location": (0.0, -4.1, 0.55),
        "target": (0.0, 0.0, 0.35),
        "lens": 46.0,
    },
    "top_down": {
        "location": (0.0, -0.55, 8.2),
        "target": (0.0, 0.0, 0.4),
        "lens": 40.0,
    },
    "low_angle": {
        "location": (2.5, -4.2, 1.15),
        "target": (0.0, 0.0, 0.7),
        "lens": 38.0,
    },
}

ENV_PRESETS: dict[str, dict[str, Any]] = {
    "day": {
        "sky": "#87ceeb",
        "bg_strength": 0.9,
        "sun_energy": 3.8,
        "sun_color": (1.0, 0.96, 0.88),
        "fill_energy": 190.0,
    },
    "sunset": {
        "sky": "#f97316",
        "bg_strength": 0.75,
        "sun_energy": 2.8,
        "sun_color": (1.0, 0.68, 0.42),
        "fill_energy": 130.0,
    },
    "night": {
        "sky": "#0f172a",
        "bg_strength": 0.35,
        "sun_energy": 0.9,
        "sun_color": (0.55, 0.72, 1.0),
        "fill_energy": 65.0,
    },
    "rain": {
        "sky": "#475569",
        "bg_strength": 0.55,
        "sun_energy": 1.4,
        "sun_color": (0.78, 0.86, 0.96),
        "fill_energy": 115.0,
    },
}


@dataclass
class PropHandle:
    prop_id: str
    root: bpy.types.Object
    meshes: list[bpy.types.Object] = field(default_factory=list)
    grow_targets: list[bpy.types.Object] = field(default_factory=list)
    water_obj: bpy.types.Object | None = None
    base_scale: tuple[float, float, float] = (1.0, 1.0, 1.0)


def iter_fcurves(anim_owner: Any):
    """Yield FCurves across both Blender 5.x layered actions and Blender 4.x actions."""
    ad = getattr(anim_owner, "animation_data", None)
    act = getattr(ad, "action", None)
    if act is None:
        return
    if hasattr(act, "fcurves"):
        yield from act.fcurves
        return
    for layer in getattr(act, "layers", []):
        for strip in getattr(layer, "strips", []):
            for cb in getattr(strip, "channelbags", []):
                yield from cb.fcurves


def set_keyframe_interp(
    anim_owner: Any,
    data_path: str,
    frame: float,
    interpolation: str = "BEZIER",
) -> None:
    for fc in iter_fcurves(anim_owner):
        if fc.data_path != data_path:
            continue
        for kp in fc.keyframe_points:
            if abs(kp.co.x - frame) < 0.5:
                kp.interpolation = interpolation


def set_visibility_at(handle: PropHandle, frame: int, visible: bool) -> None:
    targets = [handle.root, *handle.meshes]
    for obj in targets:
        obj.hide_render = not visible
        obj.hide_viewport = not visible
        obj.keyframe_insert(data_path="hide_render", frame=frame)
        obj.keyframe_insert(data_path="hide_viewport", frame=frame)
        set_keyframe_interp(obj, "hide_render", frame, "CONSTANT")
        set_keyframe_interp(obj, "hide_viewport", frame, "CONSTANT")


def create_tracked_camera(scene: bpy.types.Scene) -> tuple[bpy.types.Object, bpy.types.Object]:
    """Create main camera + TrackTo target empty so camera cuts and moves never roll."""
    target_empty = bpy.data.objects.new("CameraTarget", None)
    target_empty.empty_display_size = 0.25
    scene.collection.objects.link(target_empty)

    cam_data = bpy.data.cameras.new("MainCamera")
    cam_obj = bpy.data.objects.new("MainCamera", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    track = cam_obj.constraints.new(type="TRACK_TO")
    track.target = target_empty
    track.track_axis = "TRACK_NEGATIVE_Z"
    track.up_axis = "UP_Y"
    return cam_obj, target_empty


def animate_camera_beat(
    cam_obj: bpy.types.Object,
    target_empty: bpy.types.Object,
    cam_spec: dict,
    start_f: int,
    end_f: int,
    is_first_beat: bool,
) -> None:
    preset_name = cam_spec.get("preset", "isometric")
    preset = CAMERA_PRESETS.get(preset_name, CAMERA_PRESETS["isometric"])

    start_loc = tuple(cam_spec.get("location") or preset["location"])
    target_loc = tuple(cam_spec.get("target") or preset["target"])
    end_loc = tuple(cam_spec.get("end_location") or start_loc)
    end_target = tuple(cam_spec.get("end_target") or target_loc)
    lens = float(cam_spec.get("lens") or preset["lens"])
    is_ortho = bool(cam_spec.get("ortho", False))
    ortho_scale = float(cam_spec.get("ortho_scale", 5.5))
    transition = cam_spec.get("transition", "cut")

    cam_data = cam_obj.data
    cam_data.type = "ORTHO" if is_ortho else "PERSP"
    cam_data.keyframe_insert(data_path="type", frame=start_f)
    set_keyframe_interp(cam_data, "type", start_f, "CONSTANT")

    if is_ortho:
        cam_data.ortho_scale = ortho_scale
        cam_data.keyframe_insert(data_path="ortho_scale", frame=start_f)
        set_keyframe_interp(cam_data, "ortho_scale", start_f, "CONSTANT")
    else:
        cam_data.lens = lens
        cam_data.keyframe_insert(data_path="lens", frame=start_f)
        if transition == "cut":
            set_keyframe_interp(cam_data, "lens", start_f, "CONSTANT")

    if transition == "cut" or is_first_beat:
        if start_f > 1:
            # Lock previous pose right up to start_f - 1 so previous beat never drifts
            prev_f = start_f - 1
            for owner in (cam_obj, target_empty):
                set_keyframe_interp(owner, "location", prev_f, "CONSTANT")
        cam_obj.location = start_loc
        target_empty.location = target_loc
        cam_obj.keyframe_insert(data_path="location", frame=start_f)
        target_empty.keyframe_insert(data_path="location", frame=start_f)

    cam_obj.location = end_loc
    target_empty.location = end_target
    cam_obj.keyframe_insert(data_path="location", frame=end_f)
    target_empty.keyframe_insert(data_path="location", frame=end_f)
    set_keyframe_interp(cam_obj, "location", start_f, "BEZIER")
    set_keyframe_interp(target_empty, "location", start_f, "BEZIER")


def animate_environment_beat(
    rig: LightingRig,
    rain_emitter: PropHandle | None,
    env_name: str,
    default_sky_hex: str,
    start_f: int,
    end_f: int,
) -> None:
    cfg = ENV_PRESETS.get(env_name, ENV_PRESETS["day"])
    sky_hex = default_sky_hex if env_name == "day" else cfg["sky"]

    rig.bg_node.inputs["Color"].default_value = hex_to_rgba(sky_hex)
    rig.bg_node.inputs["Strength"].default_value = cfg["bg_strength"]
    rig.bg_node.inputs["Color"].keyframe_insert(data_path="default_value", frame=start_f)
    rig.bg_node.inputs["Strength"].keyframe_insert(data_path="default_value", frame=start_f)
    rig.bg_node.inputs["Color"].keyframe_insert(data_path="default_value", frame=end_f)
    rig.bg_node.inputs["Strength"].keyframe_insert(data_path="default_value", frame=end_f)

    rig.sun_data.energy = cfg["sun_energy"]
    rig.sun_data.color = cfg["sun_color"]
    rig.fill_data.energy = cfg["fill_energy"]
    for ld, dp in (
        (rig.sun_data, "energy"),
        (rig.sun_data, "color"),
        (rig.fill_data, "energy"),
    ):
        ld.keyframe_insert(data_path=dp, frame=start_f)
        ld.keyframe_insert(data_path=dp, frame=end_f)

    if rain_emitter is not None:
        set_visibility_at(rain_emitter, start_f, visible=(env_name == "rain"))


def apply_beat_actions(
    actions: list[dict],
    handles: dict[str, PropHandle],
    cutaway_handle: PropHandle | None,
    water_handle: PropHandle | None,
    spawn_callback: Any,
    start_f: int,
    end_f: int,
    fps: int,
) -> None:
    """Apply stateful actions (`spawn`, `move`, `morph`, `cutaway`, `hide`, `spin`)."""
    for act in actions:
        act_type = act["type"]
        target_id = act["target_id"]
        offset_frames = int(round(float(act.get("offset", 0.0)) * fps))
        act_start = min(end_f, start_f + offset_frames)
        raw_dur = act.get("duration")

        if act_type == "spawn":
            prop_spec = act["prop"]
            handle: PropHandle = spawn_callback(prop_spec)
            handles[target_id] = handle
            if act_start > 1:
                set_visibility_at(handle, 1, visible=False)
            set_visibility_at(handle, act_start, visible=True)

            entrance = act.get("entrance", "pop")
            sx, sy, sz = handle.base_scale
            lx, ly, lz = tuple(handle.root.location)

            if entrance == "pop":
                pop_frames = max(4, int(round((raw_dur or 0.38) * fps)))
                mid_f = min(end_f, act_start + max(2, int(pop_frames * 0.65)))
                done_f = min(end_f, act_start + pop_frames)
                handle.root.scale = (0.02 * sx, 0.02 * sy, 0.02 * sz)
                handle.root.keyframe_insert(data_path="scale", frame=act_start)
                handle.root.scale = (1.14 * sx, 1.14 * sy, 1.14 * sz)
                handle.root.keyframe_insert(data_path="scale", frame=mid_f)
                handle.root.scale = (sx, sy, sz)
                handle.root.keyframe_insert(data_path="scale", frame=done_f)
            elif entrance == "drop":
                drop_frames = max(5, int(round((raw_dur or 0.45) * fps)))
                done_f = min(end_f, act_start + drop_frames)
                handle.root.location = (lx, ly, lz + 1.8)
                handle.root.keyframe_insert(data_path="location", frame=act_start)
                handle.root.location = (lx, ly, lz)
                handle.root.keyframe_insert(data_path="location", frame=done_f)
            elif entrance == "grow":
                grow_frames = max(6, int(round((raw_dur or 0.8) * fps)))
                done_f = min(end_f, act_start + grow_frames)
                handle.root.scale = (0.03 * sx, 0.03 * sy, 0.03 * sz)
                handle.root.keyframe_insert(data_path="scale", frame=act_start)
                handle.root.scale = (sx, sy, sz)
                handle.root.keyframe_insert(data_path="scale", frame=done_f)
            continue

        if act_type == "cutaway":
            enabled = bool(act.get("cutaway_enabled", True))
            if cutaway_handle is not None:
                # Cutter depth is 2.4m: y=-1.22 puts the back cut plane at y=-0.02 (centerline!)
                target_y = -1.22 if enabled else -12.0
                if act_start > 1:
                    cutaway_handle.root.keyframe_insert(data_path="location", frame=act_start - 1)
                    set_keyframe_interp(cutaway_handle.root, "location", act_start - 1, "CONSTANT")
                cx, _, cz = tuple(cutaway_handle.root.location)
                cutaway_handle.root.location = (cx, target_y, cz)
                cutaway_handle.root.keyframe_insert(data_path="location", frame=act_start)
                set_keyframe_interp(cutaway_handle.root, "location", act_start, "CONSTANT")
            continue

        handle_opt = handles.get(target_id)
        if handle_opt is None:
            continue

        act_end = (
            min(end_f, act_start + max(2, int(round(float(raw_dur) * fps))))
            if raw_dur is not None
            else end_f
        )

        if act_type == "hide":
            set_visibility_at(handle_opt, act_start, visible=False)

        elif act_type == "move":
            waypoints = list(act.get("waypoints") or [])
            if act.get("to_location") is not None:
                waypoints.append(tuple(act["to_location"]))
            if waypoints:
                handle_opt.root.keyframe_insert(data_path="location", frame=act_start)
                step_span = max(1, (act_end - act_start) // len(waypoints))
                for idx, wp in enumerate(waypoints, start=1):
                    wp_f = act_end if idx == len(waypoints) else act_start + idx * step_span
                    handle_opt.root.location = tuple(wp)
                    handle_opt.root.keyframe_insert(data_path="location", frame=wp_f)

            if act.get("to_rotation") is not None:
                handle_opt.root.keyframe_insert(data_path="rotation_euler", frame=act_start)
                handle_opt.root.rotation_euler = tuple(math.radians(a) for a in act["to_rotation"])
                handle_opt.root.keyframe_insert(data_path="rotation_euler", frame=act_end)

        elif act_type == "spin":
            speed = float(act.get("spin_speed", 1.5))
            handle_opt.root.keyframe_insert(data_path="rotation_euler", frame=act_start)
            dur_s = max(0.1, (act_end - act_start) / float(fps))
            handle_opt.root.rotation_euler.z += speed * dur_s
            handle_opt.root.keyframe_insert(data_path="rotation_euler", frame=act_end)

        elif act_type == "morph":
            if act.get("to_scale") is not None:
                handle_opt.root.keyframe_insert(data_path="scale", frame=act_start)
                handle_opt.root.scale = tuple(act["to_scale"])
                handle_opt.root.keyframe_insert(data_path="scale", frame=act_end)

            if act.get("to_color") is not None:
                new_rgba = hex_to_rgba(act["to_color"])
                targets = handle_opt.meshes or [handle_opt.root]
                for mesh_obj in targets:
                    mesh_obj.keyframe_insert(data_path="color", frame=act_start)
                    mesh_obj.color = new_rgba
                    mesh_obj.keyframe_insert(data_path="color", frame=act_end)

            if act.get("grow_factor") is not None:
                gf = float(act["grow_factor"])
                grow_objs = handle_opt.grow_targets or [handle_opt.root]
                for g_obj in grow_objs:
                    g_obj.keyframe_insert(data_path="scale", frame=act_start)
                    g_obj.scale = (max(0.05, gf), max(0.05, gf), max(0.05, gf))
                    g_obj.keyframe_insert(data_path="scale", frame=act_end)

            if act.get("water_level") is not None:
                wl = float(act["water_level"])
                w_obj = handle_opt.water_obj or (
                    water_handle.root if water_handle is not None else None
                )
                if w_obj is not None:
                    w_obj.keyframe_insert(data_path="location", frame=act_start)
                    wx, wy, _ = tuple(w_obj.location)
                    w_obj.location = (wx, wy, wl)
                    w_obj.keyframe_insert(data_path="location", frame=act_end)
                    if wl > -0.8:
                        w_obj.hide_render = False
                        w_obj.hide_viewport = False
                        w_obj.keyframe_insert(data_path="hide_render", frame=act_start)
                        w_obj.keyframe_insert(data_path="hide_viewport", frame=act_start)
