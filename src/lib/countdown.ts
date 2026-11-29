/** Whole seconds remaining in a countdown, clamped to [0, total]. */
export function secondsLeft(startMs: number, nowMs: number, total: number): number {
  const left = total - Math.floor((nowMs - startMs) / 1000);
  return Math.max(0, Math.min(total, left));
}
