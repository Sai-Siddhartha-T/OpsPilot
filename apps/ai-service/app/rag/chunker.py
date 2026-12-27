"""Boundary-aware text chunker with priority-ordered delimiters & word-aligned overlap."""

from __future__ import annotations

import re

# Checked strictly in semantic priority order (never max(...))
_DELIMITERS: tuple[tuple[str, int], ...] = (
    ("\n```", 1),
    ("\n#", 1),
    ("\n\n", 2),
    ("\n", 1),
    (". ", 2),
    (" ", 1),
)


def chunk_text(text: str, chunk_size: int = 900, overlap: int = 150) -> list[str]:
    """Split text into overlapping chunks respecting Markdown, paragraph, sentence, and word boundaries."""
    if chunk_size <= 0:
        raise ValueError(f"chunk_size must be > 0 (got {chunk_size})")
    if overlap < 0 or overlap >= chunk_size:
        raise ValueError(f"overlap must satisfy 0 <= overlap < chunk_size (got overlap={overlap}, chunk_size={chunk_size})")

    cleaned = re.sub(r"\r\n?", "\n", text).strip()
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks: list[str] = []
    start = 0
    length = len(cleaned)
    min_split_offset = chunk_size // 3

    while start < length:
        end = min(start + chunk_size, length)
        if end < length:
            chosen_end: int | None = None
            for delim, keep_len in _DELIMITERS:
                idx = cleaned.rfind(delim, start + min_split_offset, end)
                if idx != -1:
                    chosen_end = idx + keep_len
                    break
            if chosen_end is not None and chosen_end > start:
                end = chosen_end

        chunk = cleaned[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= length:
            break

        next_start = max(end - overlap, start + 1)
        # Snap overlap start forward to a clean word boundary so chunks don't start mid-word
        if next_start < end and next_start > 0 and not cleaned[next_start - 1].isspace():
            ws = cleaned.find(" ", next_start, end)
            nl = cleaned.find("\n", next_start, end)
            candidates = [pos for pos in (ws, nl) if pos != -1]
            if candidates:
                next_start = min(candidates) + 1
        start = max(next_start, start + 1)

    return chunks
