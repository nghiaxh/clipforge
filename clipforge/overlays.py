"""Pillow renderer for 2D YouTube Shorts retention overlays (badges, time-skips, X-marks, cards)."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from clipforge.composer import OverlayCardClip


def _load_bold_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in (
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\seguisb.ttf",
        r"C:\Windows\Fonts\tahomabd.ttf",
        r"C:\Windows\Fonts\arial.ttf",
    ):
        if Path(candidate).is_file():
            return ImageFont.truetype(candidate, size=max(12, size))
    return ImageFont.load_default()


def _measure(
    draw: ImageDraw.ImageDraw,
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    stroke: int = 0,
) -> tuple[int, int]:
    bbox = draw.textbbox((0, 0), text, font=font, stroke_width=stroke)
    return int(bbox[2] - bbox[0]), int(bbox[3] - bbox[1])


def _anchor_xy(width: int, height: int, position: str) -> tuple[int, int]:
    mapping = {
        "top": (width // 2, int(height * 0.165)),
        "upper_center": (width // 2, int(height * 0.28)),
        "center": (width // 2, int(height * 0.45)),
        "left": (int(width * 0.30), int(height * 0.42)),
        "right": (int(width * 0.70), int(height * 0.42)),
    }
    return mapping.get(position, mapping["top"])


def _draw_time_skip(
    draw: ImageDraw.ImageDraw,
    text: str,
    cx: int,
    cy: int,
    scale: float,
) -> None:
    font = _load_bold_font(int(46 * scale))
    tw, th = _measure(draw, text, font)
    pad_x, pad_y = int(38 * scale), int(20 * scale)
    x0 = cx - tw // 2 - pad_x
    y0 = cy - th // 2 - pad_y
    x1 = cx + tw // 2 + pad_x
    y1 = cy + th // 2 + pad_y
    radius = int(26 * scale)
    sh = max(2, int(6 * scale))

    draw.rounded_rectangle([(x0, y0 + sh), (x1, y1 + sh)], radius=radius, fill=(15, 23, 42, 135))
    draw.rounded_rectangle(
        [(x0, y0), (x1, y1)],
        radius=radius,
        fill=(255, 251, 235, 246),
        outline=(30, 41, 59, 255),
        width=max(2, int(4 * scale)),
    )
    draw.text((cx, cy), text, font=font, fill=(15, 23, 42, 255), anchor="mm")


def _draw_step_badge(
    draw: ImageDraw.ImageDraw,
    text: str,
    cx: int,
    cy: int,
    scale: float,
) -> None:
    font = _load_bold_font(int(64 * scale))
    stroke = max(3, int(8 * scale))
    sh = max(2, int(6 * scale))
    label = text.upper()
    draw.text(
        (cx, cy + sh),
        label,
        font=font,
        fill=(0, 0, 0, 150),
        anchor="mm",
        stroke_width=stroke,
        stroke_fill=(0, 0, 0, 150),
    )
    draw.text(
        (cx, cy),
        label,
        font=font,
        fill=(253, 224, 71, 255),
        anchor="mm",
        stroke_width=stroke,
        stroke_fill=(28, 25, 23, 255),
    )


def _draw_wrong_mark(
    draw: ImageDraw.ImageDraw,
    text: str,
    cx: int,
    cy: int,
    scale: float,
) -> None:
    font = _load_bold_font(int(58 * scale))
    stroke = max(3, int(7 * scale))
    clean_text = text.replace("✕", "X").strip()
    label = clean_text if clean_text.startswith("X ") else f"X {clean_text}"

    # Top warning label
    label_y = int(cy * 0.44) if cy > 300 else cy
    draw.text(
        (cx, label_y),
        label,
        font=font,
        fill=(248, 113, 113, 255),
        anchor="mm",
        stroke_width=stroke,
        stroke_fill=(28, 25, 23, 255),
    )

    # Bold red X cross graphic at (cx, cy + offset)
    arm = int(95 * scale)
    thick = max(6, int(22 * scale))
    cross_y = cy + int(75 * scale)
    draw.line(
        [(cx - arm, cross_y - arm), (cx + arm, cross_y + arm)],
        fill=(28, 25, 23, 210),
        width=thick + max(4, int(8 * scale)),
    )
    draw.line(
        [(cx - arm, cross_y + arm), (cx + arm, cross_y - arm)],
        fill=(28, 25, 23, 210),
        width=thick + max(4, int(8 * scale)),
    )
    draw.line(
        [(cx - arm, cross_y - arm), (cx + arm, cross_y + arm)],
        fill=(239, 68, 68, 245),
        width=thick,
    )
    draw.line(
        [(cx - arm, cross_y + arm), (cx + arm, cross_y - arm)],
        fill=(239, 68, 68, 245),
        width=thick,
    )


def _draw_callout(
    draw: ImageDraw.ImageDraw,
    text: str,
    cx: int,
    cy: int,
    scale: float,
) -> None:
    font = _load_bold_font(int(42 * scale))
    tw, th = _measure(draw, text, font)
    pad_x, pad_y = int(28 * scale), int(15 * scale)
    x0, y0 = cx - tw // 2 - pad_x, cy - th // 2 - pad_y
    x1, y1 = cx + tw // 2 + pad_x, cy + th // 2 + pad_y
    ptr = int(18 * scale)
    border = max(2, int(4 * scale))

    draw.polygon(
        [(cx - ptr, y1 - 2), (cx + ptr, y1 - 2), (cx, y1 + ptr)],
        fill=(255, 255, 255, 245),
        outline=(15, 23, 42, 255),
    )
    draw.rounded_rectangle(
        [(x0, y0), (x1, y1)],
        radius=int(18 * scale),
        fill=(255, 255, 255, 245),
        outline=(15, 23, 42, 255),
        width=border,
    )
    draw.text((cx, cy), text, font=font, fill=(15, 23, 42, 255), anchor="mm")


def _draw_inset_card(
    draw: ImageDraw.ImageDraw,
    left_text: str,
    right_text: str | None,
    width: int,
    height: int,
    scale: float,
) -> None:
    """Draw Picture-in-Picture cutaway diagram card in upper half of the 9:16 screen."""
    margin_x = int(width * 0.075)
    x0, x1 = margin_x, width - margin_x
    y0, y1 = int(height * 0.12), int(height * 0.41)
    rad = int(26 * scale)
    border = max(3, int(6 * scale))

    # Card shadow + sky interior
    draw.rounded_rectangle(
        [(x0, y0 + int(8 * scale)), (x1, y1 + int(8 * scale))],
        radius=rad,
        fill=(15, 23, 42, 130),
    )
    draw.rounded_rectangle([(x0, y0), (x1, y1)], radius=rad, fill=(224, 242, 254, 248))

    # Water & soil bands inside card
    inner_h = y1 - y0
    water_y = y0 + int(inner_h * 0.45)
    soil_y = y0 + int(inner_h * 0.68)
    draw.rectangle([(x0 + border, water_y), (x1 - border, soil_y)], fill=(125, 211, 252, 225))
    draw.rounded_rectangle(
        [(x0 + border, soil_y), (x1 - border, y1 - border)],
        radius=max(4, rad - border),
        fill=(120, 77, 42, 248),
    )

    # Left vs right visual columns inside diagram
    left_cx = x0 + (x1 - x0) // 3
    right_cx = x0 + ((x1 - x0) * 2) // 3
    stem_w = max(8, int(36 * scale))

    # Left healthy stem + air bubbles + roots
    draw.rectangle(
        [(left_cx - stem_w, y0 + int(inner_h * 0.24)), (left_cx + stem_w, soil_y)],
        fill=(74, 222, 128, 255),
        outline=(22, 101, 52, 255),
        width=max(2, int(3 * scale)),
    )
    for b_idx in range(3):
        by = y0 + int(inner_h * (0.34 + b_idx * 0.10))
        br = max(3, int(8 * scale))
        draw.ellipse(
            [(left_cx - br, by - br), (left_cx + br, by + br)],
            fill=(255, 255, 255, 235),
        )

    # Right comparison stem
    if right_text:
        draw.rectangle(
            [(right_cx - stem_w, y0 + int(inner_h * 0.28)), (right_cx + stem_w, soil_y)],
            fill=(163, 177, 75, 255),
            outline=(63, 98, 18, 255),
            width=max(2, int(3 * scale)),
        )

    # Outer crisp border
    draw.rounded_rectangle(
        [(x0, y0), (x1, y1)],
        radius=rad,
        outline=(248, 250, 252, 255),
        width=border,
    )
    draw.rounded_rectangle(
        [(x0, y0), (x1, y1)],
        radius=rad,
        outline=(15, 23, 42, 255),
        width=max(2, border // 2),
    )

    font = _load_bold_font(int(33 * scale))
    pill_y = y0 + int(inner_h * 0.15)
    for cx_pos, txt, bg_col in (
        (left_cx if right_text else (x0 + x1) // 2, left_text, (254, 249, 195, 248)),
        (right_cx, right_text or "", (254, 226, 226, 248)),
    ):
        if not txt:
            continue
        tw, th = _measure(draw, txt, font)
        px, py = int(18 * scale), int(10 * scale)
        draw.rounded_rectangle(
            [
                (cx_pos - tw // 2 - px, pill_y - th // 2 - py),
                (cx_pos + tw // 2 + px, pill_y + th // 2 + py),
            ],
            radius=int(14 * scale),
            fill=bg_col,
            outline=(15, 23, 42, 255),
            width=max(2, int(3 * scale)),
        )
        draw.text((cx_pos, pill_y), txt, font=font, fill=(15, 23, 42, 255), anchor="mm")


def render_overlay_cards(
    overlay_events: list[dict],
    out_dir: Path,
    width: int = 1080,
    height: int = 1920,
    watermark: str | None = None,
    total_duration: float = 0.0,
) -> list[OverlayCardClip]:
    """Render transparent RGBA PNG overlay cards for FFmpeg time-window compositing."""
    out_dir.mkdir(parents=True, exist_ok=True)
    scale = height / 1920.0
    clips: list[OverlayCardClip] = []

    if watermark and total_duration > 0.05:
        wm_img = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        wm_draw = ImageDraw.Draw(wm_img)
        wm_font = _load_bold_font(int(36 * scale))
        wm_draw.text(
            (int(width * 0.80), int(height * 0.69)),
            watermark,
            font=wm_font,
            fill=(255, 255, 255, 175),
            anchor="mm",
            stroke_width=max(1, int(3 * scale)),
            stroke_fill=(15, 23, 42, 145),
        )
        wm_path = out_dir / "watermark.png"
        wm_img.save(wm_path)
        clips.append(
            OverlayCardClip(png_path=wm_path, start_seconds=0.0, end_seconds=total_duration)
        )

    for idx, ev in enumerate(overlay_events):
        img = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img)
        kind = ev["kind"]
        cx, cy = _anchor_xy(width, height, ev.get("position", "top"))

        if kind == "time_skip":
            _draw_time_skip(draw, ev["text"], cx, cy, scale)
        elif kind == "step_badge":
            _draw_step_badge(draw, ev["text"], cx, cy, scale)
        elif kind == "wrong_mark":
            _draw_wrong_mark(draw, ev["text"], cx, cy, scale)
        elif kind == "callout":
            _draw_callout(draw, ev["text"], cx, cy, scale)
        elif kind == "inset_card":
            _draw_inset_card(draw, ev["text"], ev.get("secondary_text"), width, height, scale)

        png_path = out_dir / f"overlay_{idx:02d}_{kind}.png"
        img.save(png_path)
        clips.append(
            OverlayCardClip(
                png_path=png_path,
                start_seconds=float(ev["start_seconds"]),
                end_seconds=float(ev["end_seconds"]),
            )
        )

    return clips
