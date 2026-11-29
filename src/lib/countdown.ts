/** Whole seconds remaining in a countdown, clamped to [0, total]. */
export function secondsLeft(startMs: number, nowMs: number, total: number): number {
  const left = total - Math.floor((nowMs - startMs) / 1000);
  return Math.max(0, Math.min(total, left));
}

export type IgnitionPhase = "running" | "done" | "stopped";

/** Stopping wins over reaching zero, so a stopped card never chimes or steals focus. */
export function ignitionPhase(left: number, stopped: boolean): IgnitionPhase {
  if (stopped) return "stopped";
  return left <= 0 ? "done" : "running";
}
