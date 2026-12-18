"""Finds the clauses that bear on a question, and answers from those clauses only."""

from .answer import Answerer, CannotAnswer
from .index import ClauseIndex

__all__ = ["Answerer", "CannotAnswer", "ClauseIndex"]
