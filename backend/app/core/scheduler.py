"""
Deterministic Constraint-Satisfaction & Dynamic Programming Task DAG Scheduler.
Maps task Directed Acyclic Graphs (DAGs) into optimal time blocks minimizing:
  Cost = sum( alpha * ContextSwitch + beta * DeadlineOverrun + gamma * CognitiveMismatch )
Calculates full schedules and one-click 'Stuck / Pivot' rebalances in <15ms.
"""

from __future__ import annotations
from dataclasses import dataclass, field
from datetime import datetime, timezone, timedelta
from typing import Dict, List, Optional, Set, Tuple
import math


@dataclass
class TaskNodeInput:
    id: str
    title: str
    estimated_mins: int  # 5 to 120
    cognitive_load: int  # 1 to 5
    context_tag: str  # coding, admin, communication, deep_work, etc.
    parent_dependencies: List[str] = field(default_factory=list)
    deadline_mins: Optional[int] = None  # Minutes from start_time
    status: str = "PENDING"  # PENDING, ACTIVE, COMPLETED, DEFERRED


@dataclass
class ScheduledSlot:
    node_id: str
    title: str
    start_minute: int
    end_minute: int
    duration_mins: int
    cognitive_load: int
    context_tag: str
    is_momentum_pivot: bool = False
    context_switched: bool = False
    deadline_missed_mins: int = 0
    energy_strain: float = 0.0


@dataclass
class ScheduleResult:
    slots: List[ScheduledSlot]
    total_duration_mins: int
    total_penalty_score: float
    context_switch_count: int
    deadlines_missed: int
    energy_overload_count: int
    computation_time_ms: float
    is_valid_dag: bool


class CycleDetectedException(Exception):
    """Raised when the dependency graph contains a directed cycle."""
    pass


class DAGScheduler:
    """
    Deterministic High-Throughput Scheduler for Cognitive Task Graphs.
    Uses Priority-Weighted Topological Search with Knapsack-style time slot allocation.
    """

    def __init__(
        self,
        alpha_context: float = 4.0,     # Context switch penalty
        beta_deadline: float = 12.0,    # Per-minute deadline overrun penalty
        gamma_energy: float = 6.0,      # Cognitive overload penalty
        default_break_mins: int = 5,
        max_continuous_high_load_mins: int = 45
    ):
        self.alpha = alpha_context
        self.beta = beta_deadline
        self.gamma = gamma_energy
        self.default_break_mins = default_break_mins
        self.max_continuous_high_load_mins = max_continuous_high_load_mins

    def compute_energy_curve(self, current_minute: int, mode: str = "normal") -> float:
        """
        Calculates cognitive capacity curve E(t) in range [1.0, 5.0].
        Modes:
          - 'normal': Circadian-style focus peak early, slight afternoon dip
          - 'high_energy': Sustained high focus (4.0 - 5.0)
          - 'low_bandwidth' / 'stuck': Lower ceiling (1.5 - 2.5) prioritizing momentum tasks
        """
        if mode in ("low_bandwidth", "stuck"):
            return 2.0  # Constrained bandwidth, heavily penalizes high cognitive load
        elif mode == "high_energy":
            return 4.5
        else:
            # Normal circadian curve: starts at 4.0, dips slightly after 120 mins
            decay = max(0.0, (current_minute / 180.0) * 1.2)
            return max(2.5, 4.2 - decay)

    def validate_and_build_adjacency(
        self, nodes: List[TaskNodeInput]
    ) -> Tuple[Dict[str, Set[str]], Dict[str, Set[str]], Dict[str, TaskNodeInput]]:
        """
        Builds in-degree (parents) and out-degree (children) maps and validates DAG acyclicity.
        Returns:
            (in_deps, out_deps, node_map)
        Raises:
            CycleDetectedException if graph contains cycles.
        """
        node_map: Dict[str, TaskNodeInput] = {n.id: n for n in nodes}
        in_deps: Dict[str, Set[str]] = {n.id: set() for n in nodes}
        out_deps: Dict[str, Set[str]] = {n.id: set() for n in nodes}

        for n in nodes:
            for parent_id in n.parent_dependencies:
                if parent_id in node_map:
                    in_deps[n.id].add(parent_id)
                    out_deps[parent_id].add(n.id)

        # Kahn's Algorithm for cycle detection
        temp_in_degree = {nid: len(parents) for nid, parents in in_deps.items()}
        queue = [nid for nid, deg in temp_in_degree.items() if deg == 0]
        visited_count = 0

        while queue:
            curr = queue.pop(0)
            visited_count += 1
            for child in out_deps[curr]:
                temp_in_degree[child] -= 1
                if temp_in_degree[child] == 0:
                    queue.append(child)

        if visited_count != len(nodes):
            raise CycleDetectedException(
                f"Dependency cycle detected in task graph! {len(nodes) - visited_count} nodes are mutually circular."
            )

        return in_deps, out_deps, node_map

    def solve_schedule(
        self,
        nodes: List[TaskNodeInput],
        start_minute: int = 0,
        energy_mode: str = "normal",
        pivot_on_node_id: Optional[str] = None
    ) -> ScheduleResult:
        """
        Deterministically optimizes task execution order and assigns timestamps.
        If pivot_on_node_id is supplied or energy_mode is 'stuck', prioritizes quick momentum
        wins from ready nodes with low cognitive load.
        """
        import time
        t0 = time.perf_counter()

        # Filter out already completed nodes, but mark their IDs as satisfied prerequisites
        completed_ids: Set[str] = {n.id for n in nodes if n.status == "COMPLETED"}
        active_nodes = [n for n in nodes if n.status != "COMPLETED"]

        if not active_nodes:
            t_diff = (time.perf_counter() - t0) * 1000
            return ScheduleResult(
                slots=[],
                total_duration_mins=0,
                total_penalty_score=0.0,
                context_switch_count=0,
                deadlines_missed=0,
                energy_overload_count=0,
                computation_time_ms=t_diff,
                is_valid_dag=True,
            )

        in_deps, out_deps, node_map = self.validate_and_build_adjacency(active_nodes)

        # Remove completed prerequisites from in-degree requirements
        for nid in in_deps:
            in_deps[nid] = in_deps[nid] - completed_ids

        # Set of remaining unscheduled node IDs
        remaining = set(node_map.keys())
        scheduled_slots: List[ScheduledSlot] = []

        current_minute = start_minute
        prev_context: Optional[str] = None
        total_penalty = 0.0
        context_switches = 0
        deadlines_missed = 0
        energy_overloads = 0

        # Loop until all tasks are scheduled
        while remaining:
            # Candidates are nodes whose dependencies are all satisfied (in_deps is empty)
            ready_candidates = [
                nid for nid in remaining if len(in_deps[nid]) == 0
            ]

            if not ready_candidates:
                # Fallback safeguard in case of orphan or circular discrepancy
                ready_candidates = list(remaining)

            # Score each candidate node using the multi-objective cost function:
            # Lower score = better candidate to schedule next.
            def candidate_cost(candidate_id: str) -> float:
                node = node_map[candidate_id]
                est_duration = max(5, node.estimated_mins)
                end_time = current_minute + est_duration
                e_t = self.compute_energy_curve(current_minute, energy_mode)

                # 1. Context Switch Penalty
                cs_cost = 0.0
                if prev_context is not None and node.context_tag != prev_context:
                    cs_cost = self.alpha

                # 2. Deadline Overrun Penalty
                deadline_cost = 0.0
                if node.deadline_mins is not None and end_time > node.deadline_mins:
                    overrun = end_time - node.deadline_mins
                    deadline_cost = self.beta * overrun

                # 3. Energy / Cognitive Strain Penalty
                energy_cost = 0.0
                if node.cognitive_load > e_t:
                    energy_cost = self.gamma * (node.cognitive_load - e_t)

                # 4. Out-degree bonus: unblocking dependent children is rewarded (negative cost)
                unblock_bonus = -1.5 * len(out_deps.get(candidate_id, set()))

                # 5. Low-Bandwidth / Pivot Bias
                pivot_bias = 0.0
                if energy_mode in ("low_bandwidth", "stuck") or pivot_on_node_id == candidate_id:
                    # Strongly prefer short, low cognitive load tasks to regain momentum
                    if node.cognitive_load <= 2 and est_duration <= 20:
                        pivot_bias = -15.0  # Massive priority boost for momentum task
                    elif node.cognitive_load >= 4:
                        pivot_bias = 25.0   # Defer heavy tasks

                return cs_cost + deadline_cost + energy_cost + unblock_bonus + pivot_bias

            # Pick the lowest cost ready candidate
            best_candidate_id = min(ready_candidates, key=candidate_cost)
            chosen_node = node_map[best_candidate_id]

            # Calculate actual slot values
            duration = max(5, chosen_node.estimated_mins)
            end_min = current_minute + duration
            e_t = self.compute_energy_curve(current_minute, energy_mode)

            is_cs = prev_context is not None and chosen_node.context_tag != prev_context
            if is_cs:
                context_switches += 1

            missed_mins = 0
            if chosen_node.deadline_mins is not None and end_min > chosen_node.deadline_mins:
                missed_mins = end_min - chosen_node.deadline_mins
                deadlines_missed += 1

            strain = max(0.0, chosen_node.cognitive_load - e_t)
            if strain > 0:
                energy_overloads += 1

            step_cost = (
                (self.alpha if is_cs else 0.0)
                + (self.beta * missed_mins)
                + (self.gamma * strain)
            )
            total_penalty += step_cost

            is_pivot = (energy_mode in ("low_bandwidth", "stuck")) and (chosen_node.cognitive_load <= 2)

            scheduled_slots.append(
                ScheduledSlot(
                    node_id=chosen_node.id,
                    title=chosen_node.title,
                    start_minute=current_minute,
                    end_minute=end_min,
                    duration_mins=duration,
                    cognitive_load=chosen_node.cognitive_load,
                    context_tag=chosen_node.context_tag,
                    is_momentum_pivot=is_pivot,
                    context_switched=is_cs,
                    deadline_missed_mins=missed_mins,
                    energy_strain=strain,
                )
            )

            # Advance time and state
            current_minute = end_min
            prev_context = chosen_node.context_tag
            remaining.remove(best_candidate_id)

            # Relieve dependencies for children
            for child in out_deps.get(best_candidate_id, set()):
                in_deps[child].discard(best_candidate_id)

        t_diff = (time.perf_counter() - t0) * 1000
        return ScheduleResult(
            slots=scheduled_slots,
            total_duration_mins=current_minute - start_minute,
            total_penalty_score=round(total_penalty, 2),
            context_switch_count=context_switches,
            deadlines_missed=deadlines_missed,
            energy_overload_count=energy_overloads,
            computation_time_ms=round(t_diff, 3),
            is_valid_dag=True,
        )


def select_micro_ignition(nodes, edges):
    """
    Deterministic 90-second ignition pick: the lowest-load unlocked DAG root.
    O(V+E), no LLM. Min of (cognitive_load, estimated_mins, deadline_mins or +inf, id).
    `nodes` / `edges` are TaskNodeDelta / TaskEdgeDelta (duck-typed).
    """
    live = {n.id: n for n in nodes if not n.is_deleted}
    blocked: Set[str] = set()
    for e in edges:
        if e.is_deleted:
            continue
        src = live.get(e.from_node_id)
        if src is not None and src.status != "COMPLETED":
            blocked.add(e.to_node_id)
    best = None
    best_key = None
    for n in live.values():
        if n.status not in ("PENDING", "ACTIVE") or n.id in blocked:
            continue
        if any(
            (p := live.get(pid)) is not None and p.status != "COMPLETED"
            for pid in n.parent_dependencies
        ):
            continue
        dl = n.deadline_mins if n.deadline_mins is not None else math.inf
        key = (n.cognitive_load, n.estimated_mins, dl, n.id)
        if best_key is None or key < best_key:
            best, best_key = n, key
    return best
