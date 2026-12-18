"""The reading: facts, rooms and findings. Mirrors frontend/src/engine/engine.ts.

Both engines load the same rules.json and are held together by fixtures.json.
"""

from __future__ import annotations

import json
import math
import re
from functools import cache
from pathlib import Path
from typing import Any

from .numbers import days, duration, percent, rounded, rupees, tidy, tokens
from .text import Clause, matchable, sentences, split_clauses

SHARED = Path(__file__).parent / "shared"
RULES: dict[str, Any] = json.loads((SHARED / "rules.json").read_text(encoding="utf-8"))
SUBJECTS: list[dict[str, Any]] = RULES["subjects"]

ORIGIN = {
    "deposit": ["deposit", "depositStated"],
    "depositMonths": ["deposit", "depositStated"],
    "lateShare": ["latePerDay"],
    "paintingCost": ["painting", "paintingMonths"],
    "paintingShare": ["painting", "paintingMonths"],
}
MONTHS = {"depositMonths", "term", "lockin", "lockinPenalty", "noticeTenant", "noticeOwner"}
DAYS = {"refundDays"}
PERCENT = {"increase"}

Numbers = dict[str, float]


@cache
def _pattern(source: str) -> re.Pattern[str]:
    for name, value in RULES["macros"].items():
        source = source.replace(f"<{name}>", value)
    return re.compile(source, re.ASCII)


def _test(source: str, text: str) -> bool:
    return _pattern(source).search(text) is not None


def _subject(subject_id: str) -> dict[str, Any]:
    return next(s for s in SUBJECTS if s["id"] == subject_id)


# Facts


def _nearest(fact: dict[str, Any], text: str) -> float | None:
    if fact["kind"] == "flag" or "near" not in fact:
        return None
    found = tokens(text, fact["kind"])
    best: float | None = None
    best_distance = math.inf
    for m in _pattern(fact["near"]).finditer(text):
        for t in found:
            if t.start >= m.end():
                distance = t.start - m.end()
            elif fact.get("pick") == "after":
                continue
            else:
                distance = max(0, m.start() - t.end) + 40
            if distance < best_distance:
                best_distance, best = distance, t.value
    return best


def _read_facts(lines: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    facts: dict[str, dict[str, Any]] = {}
    for fact in RULES["facts"]:
        for strict in (True, False) if fact.get("loose") else (True,):
            for line in lines:
                if fact.get("subject", line["subject"]) != line["subject"]:
                    continue
                text = line["match"]
                if not all(_test(w, text) for w in fact["when"]):
                    continue
                if strict and any(_test(n, text) for n in fact.get("not", [])):
                    continue
                value = 1 if fact["kind"] == "flag" else _nearest(fact, text)
                if value is None:
                    continue
                facts[fact["id"]] = {
                    "value": value,
                    "clause": line["clause"],
                    "sentence": line["sentence"],
                }
                break
            if fact["id"] in facts:
                break
    return facts


def _derive(facts: dict[str, dict[str, Any]]) -> Numbers:
    n: Numbers = {k: f["value"] for k, f in facts.items()}
    rent = n.get("rent")
    if "deposit" not in n and "depositStated" in n and rent:
        n["deposit"] = tidy(n["depositStated"] * rent)
    if "deposit" in n and rent:
        n["depositMonths"] = rounded(n["deposit"] / rent, 1)
    elif "depositStated" in n:
        n["depositMonths"] = n["depositStated"]
    if "painting" in n:
        n["paintingCost"] = n["painting"]
    elif "paintingMonths" in n and rent:
        n["paintingCost"] = rounded(n["paintingMonths"] * rent)
    if rent:
        n["twoMonthsRent"] = rent * 2
        if "paintingCost" in n:
            n["paintingShare"] = rounded(n["paintingCost"] / rent, 2)
        if "increase" in n:
            n["rentAfterIncrease"] = rounded(rent * (1 + n["increase"] / 100))
            n["increaseYear"] = (n["rentAfterIncrease"] - rent) * 12
        if "latePerDay" in n:
            n["lateShare"] = rounded(n["latePerDay"] * 30 * 100 / rent, 1)
    if "latePerDay" in n:
        n["lateTenDays"] = n["latePerDay"] * 10
    return n


# Words on screen

_SLOT = re.compile(r"\{(\w+)\}", re.ASCII)
_PART = re.compile(r"\[\[(.*?)\]\]")


class Filler:
    def __init__(self, numbers: Numbers, words: dict[str, str]):
        self.numbers = numbers
        self.words = words

    def _put(self, text: str, hindi: bool) -> tuple[str, bool]:
        gap = False

        def one(m: re.Match[str]) -> str:
            nonlocal gap
            key = m.group(1)
            if key in ("Owner", "Tenant"):
                return self.words[key.lower()]
            if key not in self.numbers:
                gap = True
                return ""
            v = self.numbers[key]
            if key in MONTHS:
                return duration(v, hindi)
            if key in DAYS:
                return days(v, hindi)
            if key in PERCENT:
                return percent(v)
            return rupees(v)

        return _SLOT.sub(one, text), gap

    def fill(self, template: str, hindi: bool = False) -> str | None:
        """Fills {slots}. A [[ part ]] is dropped when something in it is unknown."""

        def part(m: re.Match[str]) -> str:
            text, gap = self._put(m.group(1), hindi)
            return "" if gap else text

        text, gap = self._put(_PART.sub(part, template), hindi)
        return None if gap else text

    def fill_anyway(self, template: str, hindi: bool = False) -> str:
        text = self.fill(template, hindi)
        if text is not None:
            return text
        text = _PART.sub("", template)
        text = text.replace("{Owner}", self.words["owner"]).replace("{Tenant}", self.words["tenant"])
        return re.sub(r" {2,}", " ", re.sub(r",? ?\{\w+\}", "", text, flags=re.ASCII))

    def first(self, options: list[str], hindi: bool) -> str:
        return next((s for o in options if (s := self.fill(o, hindi)) is not None), "")


# Sorting sentences into rooms


def _score(subject: dict[str, Any], text: str) -> float:
    return sum(weight for source, weight in subject["body"] if _test(source, text))


_BARE = re.compile("(?:\u20b9|rs\\b|inr\\b|rupees\\b|\\d)", re.ASCII)


def _sort_into_rooms(clauses: list[Clause]):
    lines: list[dict[str, Any]] = []
    primary: dict[str, str | None] = {}
    found: set[str] = set()
    for clause in clauses:
        in_room = clause["kind"] == "clause"
        best: str | None = None
        if in_room:
            everything = matchable(clause["text"])
            heading = clause["heading"].lower()
            best_score = 1.99
            for s in SUBJECTS:
                total = 5 if heading and _test(s["heading"], heading) else 0
                total += _score(s, everything)
                if total > best_score:
                    best_score, best = total, s["id"]
            if best:
                found.add(best)
        primary[clause["id"]] = best
        for i, text in enumerate(sentences(clause["text"])):
            match = matchable(text)
            # "Security deposit: Rs. 85,000" only makes sense together with its heading.
            if i == 0 and clause["heading"] and _BARE.match(match):
                match = f"{clause['heading'].lower()}: {match}"
            subject: str | None = None
            if in_room:
                top = 0.0
                for s in SUBJECTS:
                    total = _score(s, match) + (1.5 if s["id"] == best else 0)
                    if total > top:
                        top, subject = total, s["id"]
                if subject and subject != best and _score(_subject(subject), match) >= 2:
                    found.add(subject)
            lines.append({"clause": clause["id"], "sentence": i, "match": match, "subject": subject})
    # A passing mention does not make a room. Such sentences stay with their clause.
    for line in lines:
        if line["subject"] and line["subject"] not in found:
            line["subject"] = primary[line["clause"]]
    return lines, primary, found


# Rules


def _place(line: dict[str, Any]) -> dict[str, Any]:
    return {"clause": line["clause"], "sentence": line["sentence"]}


def _origin(fact: str, facts: dict[str, Any]) -> list[dict[str, Any]]:
    for key in ORIGIN.get(fact, [fact]):
        if key in facts:
            return [_place(facts[key])]
    return []


def _holds(c: dict[str, Any], numbers: Numbers, facts: dict[str, Any], lines: list[dict[str, Any]]):
    """The evidence for a condition, or None when it does not hold."""
    if "found" in c:
        return []
    if "unknown" in c:
        return [] if c["unknown"] not in numbers else None
    if "has" in c:
        for line in lines:
            if _test(c["has"], line["match"]) and not ("not" in c and _test(c["not"], line["match"])):
                return [_place(line)]
        return None
    if "lacks" in c:
        return None if any(_test(c["lacks"], line["match"]) for line in lines) else []
    value = numbers.get(c["fact"])
    if value is None:
        return None
    places = _origin(c["fact"], facts)
    if c["op"] == "gt":
        ok = value > c["value"]
    elif c["op"] == "lte":
        ok = value <= c["value"]
    else:
        other = numbers.get(c["fact2"])
        ok = other is not None and value > other
        places = places + _origin(c["fact2"], facts)
    return places if ok else None


_TEXTS = ("short", "title", "reading", "practice", "ask")


def _run_rules(subject: str, lines: list[dict[str, Any]], fill: Filler, facts: dict[str, Any]):
    out = []
    for rule in RULES["rules"]:
        if rule["subject"] != subject:
            continue
        evidence: list[dict[str, Any]] = []
        for condition in rule["when"]:
            places = _holds(condition, fill.numbers, facts, lines)
            if places is None:
                break
            evidence += [p for p in places if p not in evidence]
        else:
            finding = {
                "id": rule["id"],
                "verdict": rule["verdict"],
                "weight": rule["weight"],
                "evidence": evidence or [_place(lines[0])],
                "sources": rule["sources"],
                "fix": {"mode": rule["fix"]["mode"], "text": fill.fill_anyway(rule["fix"]["text"])},
            }
            for key in _TEXTS:
                finding[key] = fill.fill_anyway(rule[key])
                finding[key + "Hi"] = fill.fill_anyway(rule[key + "Hi"], True)
            out.append(finding)
    return sorted(out, key=lambda f: -((100 if f["verdict"] == "shut" else 0) + f["weight"]))


def _room_weight(s: dict[str, Any], verdict: str, numbers: Numbers, findings: list[dict[str, Any]]):
    size = s["size"]
    if verdict == "missing":
        return rounded(size["base"] * 0.75 + s["missing"]["weight"], 2)
    weight = size["base"]
    if size.get("fact") in numbers:
        weight += min(size["max"], numbers[size["fact"]] * size["per"])
    return rounded(weight + sum(f["weight"] for f in findings), 2)


# The reading


def _word_for(options: list[str], text: str, fallback: str) -> str:
    word = next((w for w in options if re.search(rf"\b{w}\b", text, re.ASCII)), fallback)
    return word[0].upper() + word[1:]


def read_clauses(clauses: list[Clause]) -> dict[str, Any]:
    everything = " ".join(f"{c['heading']} {c['text']}" for c in clauses).lower()
    words = {
        "owner": _word_for(RULES["words"]["owner"], everything, "owner"),
        "tenant": _word_for(RULES["words"]["tenant"], everything, "tenant"),
    }
    lines, primary, found = _sort_into_rooms(clauses)
    facts = _read_facts(lines)
    numbers = _derive(facts)
    fill = Filler(numbers, words)

    rooms = []
    for s in SUBJECTS:
        own = [line for line in lines if line["subject"] == s["id"]]
        if s["id"] not in found or not own:
            m = s["missing"]
            rooms.append(
                {
                    "id": s["id"],
                    "verdict": "missing",
                    "weight": _room_weight(s, "missing", numbers, []),
                    "short": m["short"],
                    "shortHi": m["shortHi"],
                    "reading": m["reading"],
                    "readingHi": m["readingHi"],
                    "clauses": [],
                    "main": None,
                    "findings": [],
                }
            )
            continue
        ids = list(dict.fromkeys(line["clause"] for line in own))
        findings = _run_rules(s["id"], own, fill, facts)
        verdict = "open"
        if findings:
            verdict = "shut" if any(f["verdict"] == "shut" for f in findings) else "ajar"
        main = findings[0]["evidence"][0]["clause"] if findings else next((c for c in ids if primary[c] == s["id"]), ids[0])
        rooms.append(
            {
                "id": s["id"],
                "verdict": verdict,
                "weight": _room_weight(s, verdict, numbers, findings),
                "short": findings[0]["short"] if findings else fill.first(s["short"], False),
                "shortHi": findings[0]["shortHi"] if findings else fill.first(s["shortHi"], True),
                "reading": fill.fill_anyway(s["open"]),
                "readingHi": fill.fill_anyway(s["openHi"], True),
                "clauses": ids,
                "main": main,
                "findings": findings,
            }
        )

    used = {c for r in rooms for c in r["clauses"]}
    return {
        "words": words,
        "facts": facts,
        "numbers": numbers,
        "rooms": rooms,
        "other": [c["id"] for c in clauses if c["kind"] == "clause" and c["id"] not in used],
        "looksLikeLease": len(found) >= 3 and _test(r"\brent|tenan|licen[cs]e|lease|lessor|landlord", everything),
    }


def read_text(text: str) -> dict[str, Any]:
    clauses = split_clauses(text)
    return {"clauses": clauses, "reading": read_clauses(clauses)}


# Money


def move_in_cost(n: Numbers) -> dict[str, Any]:
    keys = {
        "firstRent": "rent",
        "deposit": "deposit",
        "maintenance": "maintenance",
        "moveInFee": "moveInFee",
        "agreementCost": "agreementCost",
        "brokerage": "brokerage",
    }
    lines = [{"id": k, "amount": n[f]} for k, f in keys.items() if n.get(f)]
    return {"lines": lines, "total": sum(line["amount"] for line in lines)}


def leave_cost(n: Numbers, month: int, gave_notice: bool) -> dict[str, Any]:
    """What leaving at the end of a month costs beyond the rent already paid."""
    rent = n.get("rent", 0)
    deposit = n.get("deposit", 0)
    left = max(0, n.get("lockin", 0) - month)
    lines: list[dict[str, Any]] = []
    assumed = forfeited = False
    covered: float = 0

    def add(key: str, amount: float) -> None:
        if (a := rounded(amount)) > 0:
            lines.append({"id": key, "amount": a})

    if left > 0:
        if n.get("lockinPenalty"):
            add("lockinPenalty", n["lockinPenalty"] * rent)
        else:
            if n.get("lockinRest") or not n.get("lockinForfeit"):
                add("lockinRest", left * rent)
                covered = left
                assumed = not n.get("lockinRest")
            if n.get("lockinForfeit") and deposit > 0:
                add("lockinForfeit", deposit)
                forfeited = True
    if not gave_notice:
        add("noticeRent", max(0, n.get("noticeTenant", 0) - covered) * rent)
    if not forfeited:
        add("painting", n.get("paintingCost", 0))
        add("cleaning", n.get("cleaning", 0))
    total = sum(line["amount"] for line in lines)
    return {
        "lines": lines,
        "total": total,
        "depositBack": 0 if forfeited else max(0, tidy(deposit - total)),
        "assumed": assumed,
    }
