"""Contact-sheet generators for Agent visual self-inspection (storyboard & 4-angle asset sheets)."""

from __future__ import annotations

import json
import math
import shutil
from pathlib import Path
from typing import Literal

from PIL import Image, ImageDraw, ImageFont

from clipforge.blender.runner import render_with_blender, run_blender_asset_preview
from clipforge.config import RuntimeConfig
from clipforge.pipeline import build_timeline, project_slug
from clipforge.schema import ProjectSpec
from clipforge.tts.vieneu import VieNeuTTS


def _load_ui_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in (
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\seguisb.ttf",
        r"C:\Windows\Fonts\arial.ttf",
    ):
        if Path(candidate).is_file():
            return ImageFont.truetype(candidate, size=size)
    return ImageFont.load_default()


def _draw_shorts_safe_guides(draw: ImageDraw.ImageDraw, x0: int, y0: int, w: int, h: int) -> None:
    """Overlay YouTube Shorts UI hazard zones (top bar, right icons, bottom caption/title)."""
    top_y = y0 + int(h * 0.13)
    caption_top_y = y0 + int(h * 0.72)
    bottom_ui_y = y0 + int(h * 0.83)
    right_icons_x = x0 + int(w * 0.84)

    # Top badge/header guide
    draw.line([(x0, top_y), (x0 + w, top_y)], fill=(255, 220, 60, 170), width=1)
    # Caption zone box
    draw.rectangle(
        [(x0 + int(w * 0.08), caption_top_y), (right_icons_x, bottom_ui_y)],
        outline=(56, 189, 248, 200),
        width=2,
    )
    # Bottom YT Shorts title hazard line
    draw.line([(x0, bottom_ui_y), (x0 + w, bottom_ui_y)], fill=(248, 113, 113, 190), width=1)
    # Right YT Shorts buttons strip
    draw.line(
        [(right_icons_x, y0 + int(h * 0.42)), (right_icons_x, bottom_ui_y)],
        fill=(248, 113, 113, 160),
        width=1,
    )


def stitch_storyboard_sheet(
    renders_dir: Path,
    beats: list[dict],
    out_png: Path,
    cols: int = 4,
    thumb_w: int = 270,
    thumb_h: int = 480,
) -> Path:
    n = len(beats)
    actual_cols = max(1, min(cols, n))
    rows = max(1, math.ceil(n / actual_cols))
    pad = 16
    header_h = 54
    cell_w = thumb_w + pad * 2
    cell_h = thumb_h + header_h + pad

    sheet = Image.new("RGBA", (actual_cols * cell_w, rows * cell_h), (15, 23, 42, 255))
    draw = ImageDraw.Draw(sheet)
    font_title = _load_ui_font(15)
    font_sub = _load_ui_font(12)

    for idx, beat in enumerate(beats):
        r, c = divmod(idx, actual_cols)
        cx = c * cell_w + pad
        cy = r * cell_h + pad

        title_line = f"#{idx + 1} {beat['id']} ({beat['duration']:.1f}s)"
        cam_preset = beat.get("camera", {}).get("preset", "isometric")
        sub_line = f"cam={cam_preset} | env={beat.get('environment', 'day')}"
        draw.text((cx, cy), title_line, fill=(248, 250, 252, 255), font=font_title)
        draw.text((cx, cy + 20), sub_line, fill=(148, 163, 184, 255), font=font_sub)

        img_path = renders_dir / f"beat_{idx:02d}.png"
        ty = cy + 40
        if img_path.is_file():
            with Image.open(img_path) as raw:
                thumb = raw.convert("RGBA").resize((thumb_w, thumb_h), Image.Resampling.LANCZOS)
            sheet.paste(thumb, (cx, ty))
        else:
            draw.rectangle([(cx, ty), (cx + thumb_w, ty + thumb_h)], fill=(30, 41, 59, 255))

        _draw_shorts_safe_guides(draw, cx, ty, thumb_w, thumb_h)
        draw.rectangle(
            [(cx, ty), (cx + thumb_w, ty + thumb_h)],
            outline=(71, 85, 105, 255),
            width=1,
        )

    out_png.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out_png)
    return out_png


def stitch_asset_contact_sheet(
    renders_dir: Path,
    asset_ids: list[str],
    out_png: Path,
    thumb_size: int = 240,
) -> Path:
    angles = ("front", "side", "iso", "top")
    pad = 14
    label_h = 34
    row_h = thumb_size + label_h + pad
    col_w = thumb_size + pad
    width = len(angles) * col_w + pad
    height = max(1, len(asset_ids)) * row_h + pad

    sheet = Image.new("RGB", (width, height), (15, 23, 42))
    draw = ImageDraw.Draw(sheet)
    font = _load_ui_font(15)

    for r_idx, asset_id in enumerate(asset_ids):
        y0 = pad + r_idx * row_h
        for c_idx, angle in enumerate(angles):
            x0 = pad + c_idx * col_w
            draw.text((x0, y0), f"{asset_id} [{angle}]", fill=(226, 232, 240), font=font)
            img_path = renders_dir / f"{asset_id}_{angle}.png"
            iy = y0 + label_h - 6
            if img_path.is_file():
                with Image.open(img_path) as raw:
                    thumb = raw.convert("RGB").resize(
                        (thumb_size, thumb_size), Image.Resampling.LANCZOS
                    )
                sheet.paste(thumb, (x0, iy))
            else:
                draw.rectangle(
                    [(x0, iy), (x0 + thumb_size, iy + thumb_size)],
                    fill=(30, 41, 59),
                    outline=(100, 116, 139),
                )

    out_png.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_png)
    return out_png


def generate_beats_preview(
    project_path: Path,
    output_png: Path,
    config: RuntimeConfig,
    tts_mode: Literal["auto", "vieneu", "mock"] = "mock",
) -> Path:
    if not config.blender_path:
        raise RuntimeError("Blender not found. Set CLIPFORGE_BLENDER_PATH.")

    project = ProjectSpec.from_json_file(project_path)
    work_dir = config.cache_dir / project_slug(project_path) / "preview_beats"
    shutil.rmtree(work_dir, ignore_errors=True)
    work_dir.mkdir(parents=True, exist_ok=True)

    tts = VieNeuTTS(cache_dir=config.cache_dir, mode=tts_mode)
    try:
        plan, _, _ = build_timeline(project, tts, project_dir=project_path.resolve().parent)
    finally:
        tts.close()

    plan_path = work_dir / "timeline_preview.json"
    plan_path.write_text(json.dumps(plan, indent=2, ensure_ascii=False), encoding="utf-8")

    renders_dir = work_dir / "stills"
    render_with_blender(
        blender_path=config.blender_path,
        plan_json_path=plan_path,
        output_video_path=renders_dir,
        preview_beats=True,
    )
    return stitch_storyboard_sheet(renders_dir, plan["beats"], output_png)


def generate_assets_preview(
    target: Path | None,
    kinds: list[str] | None,
    output_png: Path,
    config: RuntimeConfig,
    style: str = "cozy_stylized",
) -> Path:
    """Build custom `assets.py` -> `.glb` (if present) and render 4-angle contact sheet PNG."""
    if not config.blender_path:
        raise RuntimeError("Blender not found. Set CLIPFORGE_BLENDER_PATH.")

    props_to_render: list[dict] = []
    assets_script: Path | None = None
    models_dir: Path | None = None
    asset_ids: list[str] = []
    seed = 42

    if target is not None:
        project_dir = target if target.is_dir() else target.parent
        cand_script = project_dir / "assets.py"
        if cand_script.is_file():
            assets_script = cand_script.resolve()
            models_dir = (project_dir / "models").resolve()

        proj_json = (target / "project.json") if target.is_dir() else target
        if proj_json.is_file() and proj_json.suffix.lower() == ".json":
            spec = ProjectSpec.from_json_file(proj_json)
            style = spec.world.style
            seed = spec.video.seed
            seen: set[str] = set()
            for p in spec.world.props:
                if p.kind not in seen:
                    seen.add(p.kind)
                    d = p.model_dump()
                    if d.get("model_path") and not Path(d["model_path"]).is_absolute():
                        d["model_path"] = str((project_dir / d["model_path"]).resolve())
                    props_to_render.append(d)
                    asset_ids.append(p.id)
            for beat in spec.beats:
                for act in beat.actions:
                    if act.type == "spawn" and act.prop and act.prop.kind not in seen:
                        seen.add(act.prop.kind)
                        d = act.prop.model_dump()
                        if d.get("model_path") and not Path(d["model_path"]).is_absolute():
                            d["model_path"] = str((project_dir / d["model_path"]).resolve())
                        props_to_render.append(d)
                        asset_ids.append(act.prop.id)

    for k in kinds or []:
        clean_k = k.strip()
        if clean_k:
            props_to_render.append({"id": clean_k, "kind": clean_k})
            if clean_k not in asset_ids:
                asset_ids.append(clean_k)

    work_dir = config.cache_dir / "preview_assets"
    work_dir.mkdir(parents=True, exist_ok=True)
    renders_dir = work_dir / "angles"
    shutil.rmtree(renders_dir, ignore_errors=True)
    renders_dir.mkdir(parents=True, exist_ok=True)

    job = {
        "style": style,
        "seed": seed,
        "assets_script": str(assets_script) if assets_script else None,
        "models_dir": str(models_dir) if models_dir else None,
        "props": props_to_render,
    }
    job_path = work_dir / "asset_job.json"
    job_path.write_text(json.dumps(job, indent=2, ensure_ascii=False), encoding="utf-8")

    run_blender_asset_preview(config.blender_path, job_path, renders_dir)

    for front_png in sorted(renders_dir.glob("*_front.png")):
        aid = front_png.name[: -len("_front.png")]
        if aid not in asset_ids:
            asset_ids.insert(0, aid)

    valid_ids = [aid for aid in asset_ids if (renders_dir / f"{aid}_front.png").is_file()]
    return stitch_asset_contact_sheet(renders_dir, valid_ids, output_png)
