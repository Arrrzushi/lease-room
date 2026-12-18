"""Splitting an agreement into clauses and sentences. Mirrors frontend/src/engine/text.ts."""

from __future__ import annotations

import re
from typing import TypedDict


class Clause(TypedDict):
    id: str
    number: str
    heading: str
    text: str
    kind: str


_TIDY = [
    (re.compile(r"\r\n?"), "\n"),
    (re.compile("[\u00a0\u2000-\u200a\u202f\t]"), " "),
    (re.compile("[\u200b-\u200d\ufeff\u00ad]"), ""),
    (re.compile("[\u2018\u2019\u201b]"), "'"),
    (re.compile("[\u201c\u201d\u201f]"), '"'),
    (re.compile("[\u2010-\u2012]"), "-"),
    (re.compile(r" {2,}"), " "),
    (re.compile(r" *\n *"), "\n"),
    (re.compile(r"\n{3,}"), "\n\n"),
]


def normalise(raw: str) -> str:
    for pattern, put in _TIDY:
        raw = pattern.sub(put, raw)
    return raw.strip()


_FLAGS = re.IGNORECASE | re.ASCII
_NUMBERED = re.compile(
    r"^(?:(?:clause|article|section)\s+)?(\d{1,2}(?:\.\d{1,2})?)\s*[.):-]\s*(?=\S)"
    r"|^(\d{1,2}\.\d{1,2})\s+(?=\S)",
    _FLAGS,
)
_SIGNATURE = re.compile(
    r"^(?:in witness whereof|signed (?:and|by|at)|witness(?:es)?\s*:|schedule\b|annexure\b)",
    _FLAGS,
)
_LINE_HEADING = re.compile(r"^([^\n]{2,60}?)\s*[:.]?\s*\n([\s\S]+)$", re.ASCII)
_INLINE_HEADING = re.compile(r"^([A-Za-z][^.:\n]{1,50}?)\s*(?:[:.]|\s-)\s+(?=\S)([\s\S]+)$", re.ASCII)
_NOT_HEADING = re.compile(
    r"\b(?:shall|will|is|are|has|have|may|must|agrees?|pays?|rs|no|mr|mrs|ms|dr|smt|shri)$"
    r"|\b(?:shall|will|must|agrees?|pays?)\b",
    _FLAGS,
)


def _next_number(previous: str, candidate: str) -> bool:
    a, *rest = (int(n) for n in candidate.split("."))
    if previous == "":
        return a <= 2
    pa, *prest = (int(n) for n in previous.split("."))
    if a == pa:
        if not rest:
            return False
        before = prest[0] if prest else 0
        return (not prest or rest[0] > before) and rest[0] <= before + 3
    return pa < a <= pa + 3


def _is_heading(s: str) -> bool:
    s = s.strip()
    return len(s.split()) <= 7 and re.match(r"[A-Z]", s) is not None and not _NOT_HEADING.search(s)


def _tidy_heading(s: str) -> str:
    t = re.sub(r"[.:\s-]+$", "", s.strip())
    return t if t != t.upper() else t[:1] + t[1:].lower()


def _take_heading(text: str) -> tuple[str, str]:
    line = _LINE_HEADING.match(text)
    if line and re.match("[\"'(A-Z0-9\u20b9]", line.group(2)) and _is_heading(line.group(1)):
        return _tidy_heading(line.group(1)), line.group(2)
    inline = _INLINE_HEADING.match(text)
    if inline and _is_heading(inline.group(1)):
        return _tidy_heading(inline.group(1)), inline.group(2)
    return "", text


def _one_line(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def split_clauses(raw: str) -> list[Clause]:
    """Numbered clauses first, then paragraphs."""
    text = normalise(raw)
    if not text:
        return []
    lines = text.split("\n")

    starts: list[tuple[int, str, int]] = []
    previous = ""
    for i, line in enumerate(lines):
        m = _NUMBERED.match(line)
        if not m:
            continue
        number = m.group(1) or m.group(2)
        if not _next_number(previous, number):
            continue
        previous = number
        starts.append((i, number, m.end()))

    blocks: list[tuple[str, str, str]] = []
    if len(starts) >= 3:
        before = "\n".join(lines[: starts[0][0]])
        if before.strip():
            blocks.append(("", before, "preamble"))
        for n, (line_no, number, skip) in enumerate(starts):
            end = starts[n + 1][0] if n + 1 < len(starts) else len(lines)
            own = lines[line_no:end]
            own[0] = own[0][skip:]
            sign = next((k for k, line in enumerate(own) if k > 0 and _SIGNATURE.match(line)), -1)
            if sign > 0:
                blocks.append((number, "\n".join(own[:sign]), "clause"))
                blocks.append(("", "\n".join(own[sign:]), "signature"))
            else:
                blocks.append((number, "\n".join(own), "clause"))
    else:
        paragraphs = re.split(r"\n\n+", text)
        parts = paragraphs if len(paragraphs) >= 3 else lines
        heading = ""
        for i, p in enumerate(parts):
            if not p.strip():
                continue
            # Word files often keep a heading in a paragraph of its own.
            alone = i < len(parts) - 1 and p.strip()[-1] not in ".,;"
            if not heading and alone and _is_heading(p):
                heading = p + "\n"
                continue
            blocks.append(("", heading + p, "signature" if _SIGNATURE.match(p) else "clause"))
            heading = ""

    out: list[Clause] = []
    for i, (number, body, kind) in enumerate(blocks):
        body = body.strip()
        heading, rest = _take_heading(body) if kind == "clause" else ("", body)
        clause = Clause(id=f"c{i + 1}", number=number, heading=heading, text=_one_line(rest), kind=kind)
        if clause["text"] or clause["heading"]:
            out.append(clause)
    return out


_ABBREVIATIONS = frozenset("rs inr no nos mr mrs ms dr smt shri sri st vs sq ft approx viz i.e e.g etc m/s a.m p.m s/o d/o w/o hon dt ltd pvt".split())
_STOP = re.compile("[.?!;][\"')]?\\s+(?=[\"'(]?[A-Z0-9\u20b9])")


def sentences(text: str) -> list[str]:
    """Splits on . ? ! and ; while leaving "Rs. 5,000" and "p.m. on" alone."""
    out: list[str] = []
    start = 0
    for m in _STOP.finditer(text):
        last = re.split(r"[\s(]", text[start : m.start()])[-1].lower()
        if text[m.start()] == "." and (last in _ABBREVIATIONS or re.fullmatch(r"[a-z]", last)):
            continue
        out.append(text[start : m.start() + len(m.group(0).rstrip())].strip())
        start = m.end()
    tail = text[start:].strip()
    if tail:
        out.append(tail)
    return out


_DOT_ONE = re.compile(r"\b(rs|no|nos|mr|mrs|ms|dr|smt|shri|sri|approx)\.", re.ASCII)
_DOT_TWO = re.compile(r"\b(i\.e|e\.g|a\.m|p\.m)\.", re.ASCII)


def matchable(sentence: str) -> str:
    """The form patterns run against: lower case, no dots inside abbreviations."""
    return _DOT_TWO.sub(r"\1", _DOT_ONE.sub(r"\1", sentence.lower()))
