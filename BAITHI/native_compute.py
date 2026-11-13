from __future__ import annotations

import logging
import os
from typing import Any

logger = logging.getLogger(__name__)
NATIVE_STATS_MIN_BATCH = 4_096

try:
    from studysync_native import assignment_stats as _native_assignment_stats
except ImportError:
    _native_assignment_stats = None


def accelerated_assignment_stats(completed_flags: list[bool]) -> dict[str, int] | None:
    if os.getenv("STUDYSYNC_NATIVE_STATS", "false").strip().lower() != "true":
        return None
    if len(completed_flags) < NATIVE_STATS_MIN_BATCH:
        return None
    if _native_assignment_stats is None:
        return None

    try:
        native_flags = [int(bool(value)) for value in completed_flags]
        total, completed, pending, completion_rate = _native_assignment_stats(native_flags)
        return {
            "total": int(total),
            "completed": int(completed),
            "pending": int(pending),
            "completion_rate": int(completion_rate),
        }
    except Exception:
        logger.warning("Native assignment stats failed; using Python fallback.")
        return None