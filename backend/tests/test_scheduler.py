"""
Unit tests for Deterministic DAG Scheduler.
Validates cycle rejection, topological dependency preservation, knapsack allocation,
momentum pivot rebalancing, and latency benchmarks (<15ms).
"""

import pytest
from backend.app.core.scheduler import DAGScheduler, TaskNodeInput, CycleDetectedException


def test_dag_cycle_detection():
    scheduler = DAGScheduler()
    # Create circular dependency A -> B -> C -> A
    nodes = [
        TaskNodeInput(id="A", title="Task A", estimated_mins=10, cognitive_load=2, context_tag="coding", parent_dependencies=["C"]),
        TaskNodeInput(id="B", title="Task B", estimated_mins=15, cognitive_load=3, context_tag="coding", parent_dependencies=["A"]),
        TaskNodeInput(id="C", title="Task C", estimated_mins=20, cognitive_load=4, context_tag="coding", parent_dependencies=["B"]),
    ]
    with pytest.raises(CycleDetectedException):
        scheduler.validate_and_build_adjacency(nodes)


def test_topological_dependency_preservation():
    scheduler = DAGScheduler()
    # 0 -> 1 -> 2
    nodes = [
        TaskNodeInput(id="T2", title="End Task", estimated_mins=15, cognitive_load=2, context_tag="deep_work", parent_dependencies=["T1"]),
        TaskNodeInput(id="T0", title="Root Task", estimated_mins=10, cognitive_load=3, context_tag="deep_work", parent_dependencies=[]),
        TaskNodeInput(id="T1", title="Middle Task", estimated_mins=20, cognitive_load=4, context_tag="deep_work", parent_dependencies=["T0"]),
    ]
    res = scheduler.solve_schedule(nodes, start_minute=0)
    assert res.is_valid_dag is True
    assert len(res.slots) == 3

    slot_ids = [s.node_id for s in res.slots]
    assert slot_ids == ["T0", "T1", "T2"]
    assert res.slots[0].start_minute == 0
    assert res.slots[0].end_minute == 10
    assert res.slots[1].start_minute == 10
    assert res.slots[1].end_minute == 30
    assert res.slots[2].start_minute == 30
    assert res.slots[2].end_minute == 45


def test_momentum_pivot_stuck_rebalance():
    """
    When stuck or in low_bandwidth mode, the scheduler must schedule low-cognitive load
    momentum tasks first among ready nodes to kickstart progress.
    """
    scheduler = DAGScheduler()
    nodes = [
        # Heavy task ready at start
        TaskNodeInput(id="Heavy", title="Design Distributed Compiler", estimated_mins=45, cognitive_load=5, context_tag="deep_work", parent_dependencies=[]),
        # Light momentum task ready at start
        TaskNodeInput(id="Light", title="Triage 3 quick emails", estimated_mins=10, cognitive_load=1, context_tag="admin", parent_dependencies=[]),
    ]

    # In stuck mode, Light task must take priority over Heavy task
    res = scheduler.solve_schedule(nodes, energy_mode="stuck")
    assert res.slots[0].node_id == "Light"
    assert res.slots[0].is_momentum_pivot is True
    assert res.slots[1].node_id == "Heavy"


def test_scheduler_speed_under_15ms():
    """Benchmarks scheduler on a 50-node realistic DAG ensuring execution < 15ms."""
    scheduler = DAGScheduler()
    nodes = []
    # Generate 50 nodes with tiered dependencies
    for i in range(50):
        parents = [f"node-{i-1}"] if i > 0 and i % 3 != 0 else []
        nodes.append(
            TaskNodeInput(
                id=f"node-{i}",
                title=f"Task {i}",
                estimated_mins=15,
                cognitive_load=(i % 5) + 1,
                context_tag="coding" if i % 2 == 0 else "admin",
                parent_dependencies=parents
            )
        )

    res = scheduler.solve_schedule(nodes, start_minute=0)
    assert res.is_valid_dag is True
    assert len(res.slots) == 50
    # Must comfortably satisfy <15ms requirement
    assert res.computation_time_ms < 15.0


# ---- Task 12: deterministic micro-ignition selector ----
from starlette.testclient import TestClient
from backend.app.main import app
from backend.app.core.scheduler import select_micro_ignition
from backend.app.models.schemas import TaskNodeDelta, TaskEdgeDelta


def _n(id, load=3, mins=15, status="PENDING", deps=None, deadline=None, deleted=False):
    return TaskNodeDelta(id=id, title=f"T {id}", status=status, cognitive_load=load,
                         estimated_mins=mins, parent_dependencies=deps or [],
                         deadline_mins=deadline, hlc_timestamp="1:0:n", is_deleted=deleted)


def _e(a, b, deleted=False):
    return TaskEdgeDelta(from_node_id=a, to_node_id=b, hlc_timestamp="1:0:n", is_deleted=deleted)


def test_micro_ignition_picks_lowest_load_unlocked():
    nodes = [_n("a", 4), _n("b", 1), _n("c", 2)]
    assert select_micro_ignition(nodes, []).id == "b"


def test_micro_ignition_skips_blocked_by_incomplete_prereq():
    nodes = [_n("a", 4), _n("b", 1)]
    assert select_micro_ignition(nodes, [_e("a", "b")]).id == "a"


def test_micro_ignition_completed_prereq_unlocks():
    nodes = [_n("a", 4, status="COMPLETED"), _n("b", 1)]
    assert select_micro_ignition(nodes, [_e("a", "b")]).id == "b"


def test_micro_ignition_respects_parent_dependencies():
    nodes = [_n("a", 4), _n("b", 1, deps=["a"])]
    assert select_micro_ignition(nodes, []).id == "a"


def test_micro_ignition_excludes_deleted_and_deferred():
    nodes = [_n("a", 1, deleted=True), _n("b", 1, status="DEFERRED"), _n("c", 5)]
    assert select_micro_ignition(nodes, []).id == "c"


def test_micro_ignition_none_when_all_blocked():
    nodes = [_n("a", 1, status="COMPLETED"), _n("b", 2, deps=["c"]), _n("c", 3, deps=["b"])]
    assert select_micro_ignition(nodes, []) is None
    assert select_micro_ignition([], []) is None


def test_micro_ignition_tiebreak_deadline_then_id():
    nodes = [_n("b", 2, 10, deadline=60), _n("a", 2, 10, deadline=None), _n("c", 2, 10, deadline=30)]
    assert select_micro_ignition(nodes, []).id == "c"
    nodes = [_n("b", 2, 10), _n("a", 2, 10)]
    assert select_micro_ignition(nodes, []).id == "a"


def test_rebalance_micro_ignition_endpoint():
    client = TestClient(app)
    body = {
        "nodes": [_n("a", 4).model_dump(), _n("b", 1).model_dump()],
        "edges": [_e("a", "b").model_dump()],
        "energy_mode": "micro_ignition",
    }
    r = client.post("/api/v2/schedule/rebalance", json=body)
    assert r.status_code == 200
    d = r.json()
    assert d["slots"] == [] and d["is_valid_dag"] is True
    mi = d["micro_ignition"]
    assert mi["node_id"] == "a" and mi["duration_seconds"] == 90 and mi["cognitive_load"] == 4
    body["nodes"] = [_n("a", 1, status="COMPLETED").model_dump()]
    d = client.post("/api/v2/schedule/rebalance", json=body).json()
    assert d["micro_ignition"]["node_id"] is None
