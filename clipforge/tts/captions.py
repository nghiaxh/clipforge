"""YouTube Shorts 1-3 word rhythmic ASS caption generator with keyword highlighting."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from clipforge.tts.vieneu import SpeechClip

# ASS uses &HBBGGRR& color order
ASS_COLOR_MAP: dict[str, str] = {
    "yellow": "&H0038E8FF&",
    "red": "&H005555FF&",
    "cyan": "&H00F8BD38&",
    "green": "&H005EC522&",
    "orange": "&H00169EF9&",
    "pink": "&H00B472F4&",
}

_COLOR_TAG_RE = re.compile(r"\{([a-zA-Z]+):([^{}]+)\}")
_STAR_TAG_RE = re.compile(r"\*([^*]+)\*")
_CLAUSE_END_CHARS = (",", ".", ";", ":", "!", "?")


@dataclass(frozen=True)
class StyledWord:
    word: str
    color: str | None = None


@dataclass(frozen=True)
class CaptionChunk:
    start_seconds: float
    end_seconds: float
    tokens: tuple[StyledWord, ...]


def strip_caption_tags(text: str) -> str:
    """Remove `{color:phrase}` and `*phrase*` markup so TTS reads clean text."""
    cleaned = _COLOR_TAG_RE.sub(r"\2", text)
    cleaned = _STAR_TAG_RE.sub(r"\1", cleaned)
    return " ".join(cleaned.split())


def parse_styled_words(text: str) -> list[StyledWord]:
    """Parse narration string into word tokens with optional highlight color."""
    normalized = _STAR_TAG_RE.sub(r"{yellow:\1}", text)
    tokens: list[StyledWord] = []
    cursor = 0

    for match in _COLOR_TAG_RE.finditer(normalized):
        before = normalized[cursor : match.start()]
        for w in before.split():
            tokens.append(StyledWord(word=w, color=None))

        raw_color = match.group(1).lower()
        color: str | None = raw_color if raw_color in ASS_COLOR_MAP else "yellow"
        phrase = match.group(2)
        trailing = ""
        after_idx = match.end()
        while after_idx < len(normalized) and not normalized[after_idx].isspace():
            trailing += normalized[after_idx]
            after_idx += 1

        phrase_words = phrase.split()
        for idx, w in enumerate(phrase_words):
            suffix = trailing if idx == len(phrase_words) - 1 else ""
            tokens.append(StyledWord(word=w + suffix, color=color))

        cursor = after_idx

    for w in normalized[cursor:].split():
        tokens.append(StyledWord(word=w, color=None))

    return tokens


def _group_clause_tokens(
    clause: list[StyledWord],
    max_words: int = 3,
    max_chars: int = 16,
) -> list[tuple[StyledWord, ...]]:
    groups: list[tuple[StyledWord, ...]] = []
    current: list[StyledWord] = []

    for token in clause:
        if not current:
            current.append(token)
            continue

        projected_chars = sum(len(t.word) for t in current) + len(current) + len(token.word)
        same_highlight = (
            token.color is not None
            and current[-1].color == token.color
            and len(current) < max_words
        )
        color_transition = (token.color != current[-1].color) and len(current) >= 2

        if not same_highlight and (
            len(current) >= max_words or projected_chars > max_chars or color_transition
        ):
            groups.append(tuple(current))
            current = [token]
        else:
            current.append(token)

    if current:
        groups.append(tuple(current))
    return groups


def chunk_narration(
    text: str,
    start_seconds: float,
    duration_seconds: float,
    max_words: int = 3,
) -> list[CaptionChunk]:
    """Split narration into 1-3 word chunks timed proportionally across `duration_seconds`."""
    tokens = parse_styled_words(text)
    if not tokens or duration_seconds <= 0:
        return []

    clauses: list[list[StyledWord]] = []
    buf: list[StyledWord] = []
    for tok in tokens:
        buf.append(tok)
        if tok.word.endswith(_CLAUSE_END_CHARS):
            clauses.append(buf)
            buf = []
    if buf:
        clauses.append(buf)

    raw_groups: list[tuple[StyledWord, ...]] = []
    for clause in clauses:
        raw_groups.extend(_group_clause_tokens(clause, max_words=max_words))

    weights: list[float] = []
    for grp in raw_groups:
        char_count = sum(len(t.word.rstrip(",.;:!?")) for t in grp)
        pause_bonus = 2.2 if grp[-1].word.endswith(_CLAUSE_END_CHARS) else 0.0
        weights.append(max(1.5, float(char_count) + 1.2 * len(grp) + pause_bonus))

    total_weight = sum(weights)
    chunks: list[CaptionChunk] = []
    cursor = start_seconds
    for idx, (grp, weight) in enumerate(zip(raw_groups, weights, strict=True)):
        if idx == len(raw_groups) - 1:
            end_t = start_seconds + duration_seconds
        else:
            end_t = cursor + duration_seconds * (weight / total_weight)
        chunks.append(CaptionChunk(start_seconds=cursor, end_seconds=end_t, tokens=grp))
        cursor = end_t

    return chunks


def format_ass_timestamp(seconds: float) -> str:
    cs_total = max(0, int(round(seconds * 100)))
    hours, rem = divmod(cs_total, 360_000)
    minutes, rem = divmod(rem, 6_000)
    secs, cs = divmod(rem, 100)
    return f"{hours}:{minutes:02d}:{secs:02d}.{cs:02d}"


def _escape_ass_text(word: str) -> str:
    return word.replace("\\", r"\\").replace("{", "(").replace("}", ")")


def _render_chunk_ass_text(tokens: tuple[StyledWord, ...]) -> str:
    parts: list[str] = [r"{\fscx88\fscy88\t(0,65,\fscx100\fscy100)}"]
    active_color: str | None = None

    for tok in tokens:
        clean_word = _escape_ass_text(tok.word.rstrip(",.;:"))
        if not clean_word:
            continue
        if tok.color != active_color:
            ass_hex = ASS_COLOR_MAP[tok.color] if tok.color in ASS_COLOR_MAP else "&H00FFFFFF&"
            parts.append(f"{{\\1c{ass_hex}}}")
            active_color = tok.color
        parts.append(clean_word + " ")

    return "".join(parts).rstrip()


def write_ass(
    clips: list[SpeechClip],
    out_path: Path,
    width: int = 1080,
    height: int = 1920,
) -> Path:
    """Write a Shorts-styled SubStation Alpha (.ass) subtitle file."""
    scale = height / 1920.0
    font_size = max(28, int(round(78 * scale)))
    outline = max(2, int(round(6 * scale)))
    shadow = max(1, int(round(3 * scale)))
    margin_v = max(60, int(round(410 * scale)))
    margin_h = max(32, int(round(80 * (width / 1080.0))))

    style_fmt = (
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, "
        "BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, "
        "BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding"
    )
    style_val = (
        f"Style: ShortsMain,Arial,{font_size},&H00FFFFFF,&H0038E8FF,&H00101010,&H80000000,"
        f"-1,0,0,0,100,100,1,0,1,{outline},{shadow},2,{margin_h},{margin_h},{margin_v},1"
    )
    header = (
        f"[Script Info]\n"
        f"ScriptType: v4.00+\n"
        f"PlayResX: {width}\n"
        f"PlayResY: {height}\n"
        f"WrapStyle: 2\n"
        f"ScaledBorderAndShadow: yes\n\n"
        f"[V4+ Styles]\n"
        f"{style_fmt}\n"
        f"{style_val}\n\n"
        f"[Events]\n"
        f"Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )
    events: list[str] = []
    for clip in clips:
        source_text = getattr(clip, "raw_text", None) or clip.text
        chunks = chunk_narration(
            text=source_text,
            start_seconds=clip.start_seconds,
            duration_seconds=clip.duration_seconds,
        )
        for chunk in chunks:
            start_ts = format_ass_timestamp(chunk.start_seconds)
            end_ts = format_ass_timestamp(chunk.end_seconds)
            styled = _render_chunk_ass_text(chunk.tokens)
            if styled:
                events.append(f"Dialogue: 0,{start_ts},{end_ts},ShortsMain,,0,0,0,,{styled}")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(header + "\n".join(events) + "\n", encoding="utf-8")
    return out_path
