from __future__ import annotations

import statistics
import time

try:
    from studysync_native import assignment_stats as native_assignment_stats
except ImportError as exc:
    raise SystemExit(
        "studysync_native is not installed. Build it with maturin in the active Python environment."
    ) from exc


def python_assignment_stats(flags: list[int]) -> tuple[int, int, int, int]:
    total = len(flags)
    completed = sum(flags)
    rate = round(completed / total * 100) if total else 0
    return total, completed, total - completed, rate


def measure(function, flags: list[int], iterations: int) -> list[int]:
    durations = []
    for _ in range(iterations):
        started = time.perf_counter_ns()
        function(flags)
        durations.append(time.perf_counter_ns() - started)
    return durations


def percentile(values: list[int], fraction: float) -> int:
    ordered = sorted(values)
    index = max(0, min(len(ordered) - 1, int((len(ordered) - 1) * fraction)))
    return ordered[index]


print("assignments,python_p50_ns,python_p95_ns,native_p50_ns,native_p95_ns,speedup_p50")
for size in [16, 256, 4_096, 65_536, 1_000_000]:
    flags = [int(index % 3 == 0) for index in range(size)]
    expected = python_assignment_stats(flags)
    actual = native_assignment_stats(flags)
    if actual != expected:
        raise AssertionError(f"Native mismatch at size {size}: {actual} != {expected}")

    iterations = max(20, min(20_000, 2_000_000 // max(size, 1)))
    python_times = measure(python_assignment_stats, flags, iterations)
    native_times = measure(native_assignment_stats, flags, iterations)
    python_p50 = int(statistics.median(python_times))
    native_p50 = int(statistics.median(native_times))
    speedup = python_p50 / max(native_p50, 1)

    print(
        f"{size},{python_p50},{percentile(python_times, 0.95)},"
        f"{native_p50},{percentile(native_times, 0.95)},{speedup:.3f}"
    )