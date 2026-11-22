"""
Unit tests for Hybrid Logical Clock (HLC) & LWW-Element-Set CRDT Resolver.
Mathematically verifies monotonicity, causal ordering, and conflict-free convergence.
"""

import time
import pytest
from backend.app.core.hlc import HLCClock, HLCTimestamp, LWWElementSetResolver


def test_hlc_monotonicity():
    clock = HLCClock(node_id="client-test-1")
    t1 = clock.now()
    t2 = clock.now()
    t3 = clock.now()

    assert t1 < t2 < t3
    assert t1 != t2
    assert t2 != t3


def test_hlc_serialization_roundtrip():
    ts = HLCTimestamp(millis=1700000000123, counter=42, node_id="mobile-worker")
    serialized = ts.serialize()
    assert serialized == "1700000000123:42:mobile-worker"

    parsed = HLCTimestamp.parse(serialized)
    assert parsed == ts
    assert parsed.millis == 1700000000123
    assert parsed.counter == 42
    assert parsed.node_id == "mobile-worker"


def test_hlc_causal_receive_remote():
    """Verifies clock advances past remote timestamp even if local physical time lags."""
    local_clock = HLCClock(node_id="laptop")
    remote_ts = HLCTimestamp(millis=int(time.time() * 1000) + 5000, counter=10, node_id="server")

    updated = local_clock.update(remote_ts)
    assert updated > remote_ts
    assert updated.millis >= remote_ts.millis


def test_lww_resolver_causal_precedence():
    existing = {
        "id": "task-abc",
        "title": "Old Title",
        "hlc_timestamp": "1700000000000:0:client-1",
        "status": "PENDING"
    }

    incoming_older = {
        "id": "task-abc",
        "title": "Older Stale Title",
        "hlc_timestamp": "1699999999999:0:client-2",
        "status": "COMPLETED"
    }

    incoming_newer = {
        "id": "task-abc",
        "title": "Newer Winner Title",
        "hlc_timestamp": "1700000000000:1:client-1",
        "status": "COMPLETED"
    }

    # Stale incoming rejected
    apply_stale, res_stale = LWWElementSetResolver.resolve_mutation(existing, incoming_older)
    assert apply_stale is False
    assert res_stale["title"] == "Old Title"

    # Newer incoming accepted
    apply_newer, res_newer = LWWElementSetResolver.resolve_mutation(existing, incoming_newer)
    assert apply_newer is True
    assert res_newer["title"] == "Newer Winner Title"


def test_lww_batch_convergence():
    state = {}
    deltas = [
        {"id": "t1", "title": "First", "hlc_timestamp": "100:0:nodeA"},
        {"id": "t2", "title": "Second", "hlc_timestamp": "100:1:nodeA"},
        {"id": "t1", "title": "First Updated", "hlc_timestamp": "100:2:nodeA"},
    ]
    updated, applied, rejected = LWWElementSetResolver.merge_deltas(state, deltas)
    assert len(updated) == 2
    assert updated["t1"]["title"] == "First Updated"
    assert updated["t2"]["title"] == "Second"
    assert "t1" in applied
    assert "t2" in applied
