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
