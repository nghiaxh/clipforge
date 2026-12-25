"""Tests for Shorts word-chunked ASS caption generation and keyword color markup."""

from pathlib import Path

from clipforge.tts.captions import (
    ASS_COLOR_MAP,
    chunk_narration,
    format_ass_timestamp,
    parse_styled_words,
    strip_caption_tags,
    write_ass,
)
from clipforge.tts.vieneu import SpeechClip


def test_strip_caption_tags_cleans_color_and_star_markup() -> None:
    raw = "Bạn lót {yellow:lớp rơm khô} dưới gốc, tránh bị {red:mốc xám} và *thối rễ*."
    assert strip_caption_tags(raw) == "Bạn lót lớp rơm khô dưới gốc, tránh bị mốc xám và thối rễ."


def test_parse_styled_words_preserves_colors() -> None:
    tokens = parse_styled_words("Đừng dùng {red:cỏ khô} mà dùng *rơm khô* nhé.")
    words = [(t.word, t.color) for t in tokens]
    assert words == [
        ("Đừng", None),
        ("dùng", None),
        ("cỏ", "red"),
        ("khô", "red"),
        ("mà", None),
        ("dùng", None),
        ("rơm", "yellow"),
        ("khô", "yellow"),
        ("nhé.", None),
    ]


def test_chunk_narration_limits_to_1_to_3_words_and_covers_duration() -> None:
    raw = "Nhưng quả dâu nằm sát đất ướt, chưa kịp chín đỏ đã {red:thối rữa}."
    chunks = chunk_narration(raw, start_seconds=2.0, duration_seconds=4.0)
    assert len(chunks) >= 4
    for chunk in chunks:
        assert 1 <= len(chunk.tokens) <= 3
        assert chunk.end_seconds > chunk.start_seconds

    assert abs(chunks[0].start_seconds - 2.0) < 1e-6
    assert abs(chunks[-1].end_seconds - 6.0) < 1e-6
    # Clauses split cleanly at comma: "ướt," ends a chunk
    comma_chunks = [c for c in chunks if any(t.word.endswith(",") for t in c.tokens)]
    assert len(comma_chunks) == 1
    assert comma_chunks[0].tokens[-1].word == "ướt,"


def test_format_ass_timestamp() -> None:
    assert format_ass_timestamp(0.0) == "0:00:00.00"
    assert format_ass_timestamp(65.436) == "0:01:05.44"


def test_write_ass_generates_shorts_safe_zone_and_color_tags(tmp_path: Path) -> None:
    clip = SpeechClip(
        shot_id="b1",
        text="Quả dâu phủ {red:mốc xám} suốt đêm.",
        wav_path=tmp_path / "b1.wav",
        duration_seconds=2.4,
        start_seconds=1.0,
        raw_text="Quả dâu phủ {red:mốc xám} suốt đêm.",
    )
    ass_path = write_ass([clip], tmp_path / "captions.ass", width=1080, height=1920)
    content = ass_path.read_text(encoding="utf-8")

    assert "PlayResX: 1080" in content
    assert "PlayResY: 1920" in content
    assert ASS_COLOR_MAP["red"] in content
    assert "mốc" in content
    assert "Dialogue:" in content
