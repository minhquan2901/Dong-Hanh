from __future__ import annotations

import native_compute


def test_native_stats_are_disabled_by_default(monkeypatch):
    monkeypatch.delenv("STUDYSYNC_NATIVE_STATS", raising=False)
    monkeypatch.setattr(native_compute, "_native_assignment_stats", lambda _: (2, 1, 1, 50))

    assert native_compute.accelerated_assignment_stats([True, False]) is None


def test_native_stats_maps_result_to_existing_response_shape(monkeypatch):
    monkeypatch.setenv("STUDYSYNC_NATIVE_STATS", "true")
    received = []

    def native_stats(flags):
        received.extend(flags[:2])
        return 4096, 2048, 2048, 50

    monkeypatch.setattr(native_compute, "_native_assignment_stats", native_stats)

    result = native_compute.accelerated_assignment_stats([True, False] * 2048)

    assert received == [1, 0]
    assert result == {
        "total": 4096,
        "completed": 2048,
        "pending": 2048,
        "completion_rate": 50,
    }


def test_native_stats_skips_small_batches(monkeypatch):
    monkeypatch.setenv("STUDYSYNC_NATIVE_STATS", "true")
    monkeypatch.setattr(
        native_compute,
        "_native_assignment_stats",
        lambda _: (_ for _ in ()).throw(AssertionError("small batch called native")),
    )

    assert native_compute.accelerated_assignment_stats([True, False]) is None


def test_native_errors_fall_back_to_python(monkeypatch):
    monkeypatch.setenv("STUDYSYNC_NATIVE_STATS", "true")

    def fail(_):
        raise RuntimeError("native failure")

    monkeypatch.setattr(native_compute, "_native_assignment_stats", fail)

    assert native_compute.accelerated_assignment_stats([True]) is None