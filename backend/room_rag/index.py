"""A small FAISS index over the clauses of one agreement.

It is built for a single question and thrown away with the request. Without an
embedding model the vectors come from the words themselves plus the rooms of the
plan, so "can my parents stay" still lands on the clause about visitors.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from collections.abc import Awaitable, Callable

import numpy as np

from room_engine.engine import SUBJECTS, read_clauses
from room_engine.text import Clause, matchable

try:
    import faiss
except ImportError:  # No wheel for this platform. The maths below gives the same order, only slower.
    faiss = None

# Gives one vector for each text, or None when it cannot, and then the words are used.
Embed = Callable[[list[str]], Awaitable[list[list[float]] | None]]

ROOM_WEIGHT = 2.5
STOP = set(
    "a an the and or of to in on at for by is are was be been do does did will would can could shall may if i my me "
    "we you your it its this that what when where who how with from as any there have has not no he she they them "
    "their such said owner landlord tenant agreement flat house".split()
)


def words(text: str) -> list[str]:
    found = re.findall(r"[a-z0-9]+", matchable(text))
    return [re.sub(r"(?:ing|ed|es|s)$", "", w) for w in found if len(w) > 2 and w not in STOP]


def _unit(v: np.ndarray) -> np.ndarray:
    length = np.linalg.norm(v, axis=1, keepdims=True)
    return (v / np.where(length == 0, 1, length)).astype("float32")


def _search(vectors: np.ndarray, query: np.ndarray, count: int) -> list[tuple[int, float]]:
    count = min(count, len(vectors))
    if faiss is not None:
        index = faiss.IndexFlatIP(vectors.shape[1])
        index.add(vectors)
        scores, places = index.search(query, count)
        return [(int(i), float(s)) for i, s in zip(places[0], scores[0], strict=True)]
    scores = (vectors @ query.T)[:, 0]
    order = np.argsort(-scores, kind="stable")[:count]
    return [(int(i), float(scores[i])) for i in order]


class ClauseIndex:
    def __init__(self, clauses: list[Clause], embed: Embed | None = None):
        self.clauses = [c for c in clauses if c["kind"] != "signature"]
        self._embed = embed
        self._rooms: dict[str, set[str]] = {c["id"]: set() for c in self.clauses}
        for room in read_clauses(clauses)["rooms"]:
            for clause in room["clauses"]:
                self._rooms.setdefault(clause, set()).add(room["id"])

    def _word_vectors(self, question: str) -> tuple[np.ndarray, np.ndarray]:
        documents = [Counter(words(f"{c['heading']} {c['text']}")) for c in self.clauses]
        spread = Counter(w for d in documents for w in d)
        place = {w: i for i, w in enumerate(sorted(spread))}
        total = len(documents)

        def vector(counts: Counter[str], rooms: set[str]) -> np.ndarray:
            v = np.zeros(len(place) + len(SUBJECTS), dtype="float32")
            for word, n in counts.items():
                if word in place:
                    v[place[word]] = (1 + math.log(n)) * math.log(1 + total / spread[word])
            for i, s in enumerate(SUBJECTS):
                if s["id"] in rooms:
                    v[len(place) + i] = ROOM_WEIGHT
            return v

        asked = matchable(question)
        about = {s["id"] for s in SUBJECTS if re.search(s["asked"], asked)}
        rows = [vector(d, self._rooms[c["id"]]) for d, c in zip(documents, self.clauses, strict=True)]
        return _unit(np.stack(rows)), _unit(vector(Counter(words(question)), about)[None, :])

    async def find(self, question: str, count: int = 5) -> list[Clause]:
        """The clauses closest to the question, nearest first."""
        if not self.clauses:
            return []
        made = await self._embed([*(f"{c['heading']}. {c['text']}" for c in self.clauses), question]) if self._embed else None
        if made:
            rows = np.array(made, dtype="float32")
            vectors, query = _unit(rows[:-1]), _unit(rows[-1:])
        else:
            vectors, query = self._word_vectors(question)
        return [self.clauses[i] for i, score in _search(vectors, query, count) if score > 0.02]


__all__ = ["ClauseIndex", "words"]
