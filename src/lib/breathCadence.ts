export type Cadence = "box" | "downregulate";
export type BreathPhaseName = "Inhale" | "Hold" | "Exhale";

export const CADENCES: Record<Cadence, { phase: BreathPhaseName; seconds: number }[]> = {
  box: [
    { phase: "Inhale", seconds: 4 },
    { phase: "Hold", seconds: 4 },
    { phase: "Exhale", seconds: 4 },
    { phase: "Hold", seconds: 4 },
  ],
  downregulate: [
    { phase: "Inhale", seconds: 6 },
    { phase: "Hold", seconds: 3 },
    { phase: "Exhale", seconds: 8 },
    { phase: "Hold", seconds: 3 },
  ],
};

export function getBreathPhase(
  cadence: Cadence,
  elapsedMs: number
): { index: number; phase: string; secondsLeft: number; cycleSeconds: number } {
  const steps = CADENCES[cadence];
  const cycleSeconds = steps.reduce((n, s) => n + s.seconds, 0);
  const cycleMs = cycleSeconds * 1000;
  const t = Number.isFinite(elapsedMs) ? ((elapsedMs % cycleMs) + cycleMs) % cycleMs : 0;
  let acc = 0;
  for (let i = 0; i < steps.length; i++) {
    const end = acc + steps[i].seconds * 1000;
    if (t < end) {
      return { index: i, phase: steps[i].phase, secondsLeft: Math.ceil((end - t) / 1000), cycleSeconds };
    }
    acc = end;
  }
  return { index: 0, phase: steps[0].phase, secondsLeft: steps[0].seconds, cycleSeconds };
}
