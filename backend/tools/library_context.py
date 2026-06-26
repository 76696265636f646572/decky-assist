"""Shared state for library tools within a single assistant request."""

from __future__ import annotations

from typing import Any


class LibraryToolContext:
    def __init__(self, snapshot: list[dict[str, Any]] | None = None):
        self.snapshot = snapshot or []
        self.last_listed_games: list[dict[str, Any]] = []
