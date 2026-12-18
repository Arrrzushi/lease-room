"""Finding and writing amounts. Mirrors frontend/src/engine/numbers.ts."""

from __future__ import annotations

import math
import re
from typing import NamedTuple


class Token(NamedTuple):
    start: int
    end: int
    value: float


# fmt: off
WORDS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
    "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14,
    "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20,
    "twenty-one": 21, "twenty-four": 24, "twenty four": 24, "thirty": 30, "thirty-six": 36,
    "thirty six": 36, "forty-five": 45, "forty five": 45, "forty-eight": 48, "forty eight": 48,
    "forty": 40, "fifty": 50, "sixty": 60, "ninety": 90,
}
# fmt: on
_WORD = "|".join(sorted(WORDS, key=len, reverse=True))

_MONEY = re.compile(
    "(?:\u20b9|\\brs|\\binr|\\brupees)\\s*(\\d[\\d,]*(?:\\.\\d+)?)(?:\\s*(lakhs?|lacs?|crores?|k)\\b)?"
    r"|\b(\d[\d,]*)\s*\/-|\b(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|crores?)\b",
    re.ASCII,
)
_DURATION = re.compile(
    rf"\b(\d{{1,3}}(?:\.\d)?|{_WORD})\s*(?:\((?:\d{{1,3}}|{_WORD})\)\s*)?"
    r"(?:full |clear |calendar |english |complete |working )?(months?|days?|weeks?|years?|hours?)\b",
    re.ASCII,
)
_PERCENT = re.compile(r"\b(\d{1,3}(?:\.\d+)?)\s*(?:%|per ?cent\b)", re.ASCII)
_UNIT = {"m": 30, "d": 1, "w": 7, "y": 360, "h": 1 / 24}


def _scale(unit: str | None) -> int:
    if not unit:
        return 1
    return {"l": 100_000, "c": 10_000_000}.get(unit[0], 1000)


def rounded(value: float, places: int = 0) -> float:
    f = 10**places
    return tidy(math.floor(value * f + 0.5 + 1e-9) / f)


def tidy(value: float) -> float:
    """32000.0 becomes 32000, so both engines write the same JSON."""
    return int(value) if float(value).is_integer() else value


def tokens(text: str, kind: str) -> list[Token]:
    out: list[Token] = []
    if kind == "money":
        for m in _MONEY.finditer(text):
            if m.group(1):
                value = float(m.group(1).replace(",", "")) * _scale(m.group(2))
            elif m.group(3):
                value = float(m.group(3).replace(",", ""))
            else:
                value = float(m.group(4)) * _scale(m.group(5))
            out.append(Token(m.start(), m.end(), rounded(value)))
    elif kind == "percent":
        for m in _PERCENT.finditer(text):
            out.append(Token(m.start(), m.end(), tidy(float(m.group(1)))))
    else:
        for m in _DURATION.finditer(text):
            n = WORDS.get(m.group(1)) or float(m.group(1))
            in_days = n * _UNIT[m.group(2)[0]]
            value = in_days if kind == "days" else in_days / 30
            out.append(Token(m.start(), m.end(), rounded(value, 2)))
    return out


def rupees(value: float) -> str:
    """320000 becomes ₹3,20,000."""
    s = str(int(rounded(abs(value))))
    head, tail = s[:-3], s[-3:]
    if head:
        s = re.sub(r"\B(?=(\d{2})+$)", ",", head) + "," + tail
    return f"{'-' if value < 0 else ''}\u20b9{s}"


def _plain(n: float) -> str:
    return str(rounded(n, 1))


def duration(months: float, hindi: bool = False) -> str:
    if months < 1:
        return days(rounded(months * 30), hindi)
    if hindi:
        return f"{_plain(months)} {'महीना' if months == 1 else 'महीने'}"
    return f"{_plain(months)} {'month' if months == 1 else 'months'}"


def days(n: float, hindi: bool = False) -> str:
    if hindi:
        return f"{_plain(n)} दिन"
    return f"{_plain(n)} {'day' if n == 1 else 'days'}"


def percent(n: float) -> str:
    return f"{_plain(n)}%"
