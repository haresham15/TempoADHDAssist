"""
Hybrid Logical Clock (HLC) & CRDT LWW Conflict Resolution Engine.
Implements the Kulkarni et al. formulation for distributed monotonic causality tracking
without synchronized physical clocks.
"""

from __future__ import annotations
import time
from typing import Any, Dict, List, Optional, Tuple


class HLCTimestamp:
    """
    Monotonic Hybrid Logical Clock Timestamp: (physical_time_ms, logical_counter, node_id).
    Supports serialization to/from standard '<epoch_ms>:<counter>:<node_id>' strings.
    """
    __slots__ = ("millis", "counter", "node_id")

    def __init__(self, millis: int, counter: int, node_id: str):
        self.millis = int(millis)
        self.counter = int(counter)
        self.node_id = str(node_id)

    @classmethod
    def parse(cls, raw: str) -> "HLCTimestamp":
        parts = raw.split(":")
        if len(parts) != 3:
            raise ValueError(f"Invalid HLC timestamp format: '{raw}'. Expected 'millis:counter:node_id'")
        return cls(int(parts[0]), int(parts[1]), parts[2])

    def serialize(self) -> str:
        return f"{self.millis}:{self.counter}:{self.node_id}"

    def __str__(self) -> str:
        return self.serialize()

    def __repr__(self) -> str:
        return f"HLCTimestamp({self.millis}, {self.counter}, '{self.node_id}')"

    def __lt__(self, other: "HLCTimestamp") -> bool:
        if self.millis != other.millis:
            return self.millis < other.millis
        if self.counter != other.counter:
            return self.counter < other.counter
        return self.node_id < other.node_id

    def __le__(self, other: "HLCTimestamp") -> bool:
        return self < other or self == other

    def __gt__(self, other: "HLCTimestamp") -> bool:
        return not (self <= other)

    def __ge__(self, other: "HLCTimestamp") -> bool:
        return not (self < other)

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, HLCTimestamp):
            return False
        return (
            self.millis == other.millis
            and self.counter == other.counter
            and self.node_id == other.node_id
        )

    def __hash__(self) -> int:
        return hash((self.millis, self.counter, self.node_id))


class HLCClock:
    """
    Stateful Hybrid Logical Clock generator maintaining local monotonic progress.
    """
    def __init__(self, node_id: str, max_drift_ms: int = 60_000):
        self.node_id = node_id
        self.max_drift_ms = max_drift_ms
        self.latest_millis = int(time.time() * 1000)
        self.counter = 0

    def now(self) -> HLCTimestamp:
        """Generates a monotonic timestamp for a local mutation event."""
        physical_now = int(time.time() * 1000)
        if physical_now > self.latest_millis:
            self.latest_millis = physical_now
            self.counter = 0
        else:
            self.counter += 1
        return HLCTimestamp(self.latest_millis, self.counter, self.node_id)

    def update(self, remote_hlc: HLCTimestamp) -> HLCTimestamp:
        """
        Advances local clock upon receiving a remote HLC timestamp, ensuring
        causal consistency across client-server or peer-to-peer sync.
        """
        physical_now = int(time.time() * 1000)
        max_millis = max(self.latest_millis, remote_hlc.millis, physical_now)

        if max_millis == self.latest_millis == remote_hlc.millis:
            self.counter = max(self.counter, remote_hlc.counter) + 1
        elif max_millis == self.latest_millis:
            self.counter += 1
        elif max_millis == remote_hlc.millis:
            self.counter = remote_hlc.counter + 1
        else:
            self.counter = 0

        self.latest_millis = max_millis
        return HLCTimestamp(self.latest_millis, self.counter, self.node_id)


class LWWElementSetResolver:
    """
    Deterministic Last-Write-Wins Element-Set (LWW-Element-Set) CRDT resolver.
    Handles add-sets and remove-sets (tombstones) with strict HLC ordering.
    """

    @staticmethod
    def resolve_mutation(
        existing_record: Optional[Dict[str, Any]],
        incoming_record: Dict[str, Any]
    ) -> Tuple[bool, Dict[str, Any]]:
        """
        Compares HLC timestamps between existing local/server state and incoming delta.
        Returns:
            (should_apply: bool, resolved_record: Dict[str, Any])
        """
        if existing_record is None:
            return True, incoming_record

        existing_hlc_str = existing_record.get("hlc_timestamp")
        incoming_hlc_str = incoming_record.get("hlc_timestamp")

        if not incoming_hlc_str:
            # Incoming has no HLC - reject or treat as legacy
            return False, existing_record

        if not existing_hlc_str:
            # Existing has no HLC, accept incoming
            return True, incoming_record

        existing_hlc = HLCTimestamp.parse(existing_hlc_str)
        incoming_hlc = HLCTimestamp.parse(incoming_hlc_str)

        if incoming_hlc > existing_hlc:
            # Incoming is causally newer
            return True, incoming_record
        elif incoming_hlc < existing_hlc:
            # Existing is newer, discard stale incoming
            return False, existing_record
        else:
            # Concurrent identical HLC (same millis, counter, node_id)
            # Deterministic tie-break based on JSON hash or field comparison
            return False, existing_record

    @staticmethod
    def merge_deltas(
        current_state: Dict[str, Dict[str, Any]],
        deltas: List[Dict[str, Any]]
    ) -> Tuple[Dict[str, Dict[str, Any]], List[str], List[str]]:
        """
        Batch resolves incoming deltas against current state.
        Returns:
            (updated_state, applied_ids, rejected_ids)
        """
        updated = dict(current_state)
        applied: List[str] = []
        rejected: List[str] = []

        for delta in deltas:
            record_id = str(delta["id"])
            existing = updated.get(record_id)
            apply_change, winner = LWWElementSetResolver.resolve_mutation(existing, delta)

            if apply_change:
                updated[record_id] = winner
                applied.append(record_id)
            else:
                rejected.append(record_id)

        return updated, applied, rejected
