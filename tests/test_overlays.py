"""Tests for Pillow 2D YouTube Shorts retention overlay cards."""

from pathlib import Path

from PIL import Image

from clipforge.overlays import render_overlay_cards


def test_render_overlay_cards_generates_transparent_pngs_for_all_kinds(tmp_path: Path) -> None:
    events = [
        {
            "beat_id": "b1",
            "kind": "time_skip",
            "text": ">> 2 tuần sau",
            "secondary_text": None,
            "position": "top",
            "start_seconds": 0.0,
            "end_seconds": 2.5,
        },
        {
            "beat_id": "b2",
            "kind": "step_badge",
            "text": "TƯỚI NHỎ GIỌT",
            "secondary_text": None,
            "position": "top",
            "start_seconds": 2.5,
            "end_seconds": 5.0,
        },
        {
            "beat_id": "b3",
            "kind": "wrong_mark",
            "text": "CỎ KHÔ",
            "secondary_text": None,
            "position": "center",
            "start_seconds": 5.0,
            "end_seconds": 7.0,
        },
        {
            "beat_id": "b4",
            "kind": "callout",
            "text": "phên tre",
            "secondary_text": None,
            "position": "center",
            "start_seconds": 7.0,
            "end_seconds": 9.0,
        },
        {
            "beat_id": "b5",
            "kind": "inset_card",
            "text": "lúa: có ống khí",
            "secondary_text": "cỏ: không có",
            "position": "top",
            "start_seconds": 9.0,
            "end_seconds": 12.0,
        },
    ]

    cards = render_overlay_cards(
        overlay_events=events,
        out_dir=tmp_path / "ovl",
        width=540,
        height=960,
        watermark="@ClipForge3D",
        total_duration=12.0,
    )
    # 5 beat overlays + 1 full-duration watermark card
    assert len(cards) == 6
    for card in cards:
        assert card.png_path.is_file()
        with Image.open(card.png_path) as img:
            assert img.mode == "RGBA"
            assert img.size == (540, 960)
            # Corner pixel stays transparent so 3D video shows through
            assert img.getpixel((2, 2))[3] == 0
