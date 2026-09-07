"use client";

export type PredictedOutcome = "upset" | "worse" | "fine" | "unsure";
export type ActualOutcome = "upset" | "worse" | "fine" | "unsure";

export interface PredictionRecord {
  id: string;
  createdAt: string; // ISO string
  relationshipCategory: string;
  messageSnippet: string;
  reframedSnippet?: string;
  pattern?: string;
  predictedOutcome: PredictedOutcome;
  actualOutcome?: ActualOutcome;
  resolvedAt?: string;
}

const STORAGE_KEY = "tempo_predictions";
const DISMISSED_KEY = "tempo_dismissed_nudges";

export function getLocalPredictions(): PredictionRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.error("Failed to read local predictions:", e);
    return [];
  }
}

export function saveLocalPrediction(
  data: Omit<PredictionRecord, "id" | "createdAt">
): PredictionRecord {
  const newRecord: PredictionRecord = {
    ...data,
    id: "pred_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
    createdAt: new Date().toISOString(),
  };

  if (typeof window !== "undefined") {
    try {
      const existing = getLocalPredictions();
      const updated = [newRecord, ...existing];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));

      // Attempt background sync to Supabase (fire-and-forget)
      fetch("/api/predictions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newRecord),
      }).catch(() => {});
    } catch (e) {
      console.error("Failed to save local prediction:", e);
    }
  }

  return newRecord;
}

export function resolveLocalPrediction(
  id: string,
  actualOutcome: ActualOutcome
): PredictionRecord | null {
  if (typeof window === "undefined") return null;

  try {
    const existing = getLocalPredictions();
    let updatedRecord: PredictionRecord | null = null;

    const updated = existing.map((p) => {
      if (p.id === id) {
        updatedRecord = {
          ...p,
          actualOutcome,
          resolvedAt: new Date().toISOString(),
        };
        return updatedRecord;
      }
      return p;
    });

    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));

    // Attempt background sync
    fetch("/api/predictions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, actualOutcome }),
    }).catch(() => {});

    return updatedRecord;
  } catch (e) {
    console.error("Failed to resolve prediction:", e);
    return null;
  }
}

export function getPendingPrediction(): PredictionRecord | null {
  const list = getLocalPredictions();
  if (list.length === 0) return null;

  let dismissedIds: string[] = [];
  try {
    const rawDismissed = localStorage.getItem(DISMISSED_KEY);
    if (rawDismissed) dismissedIds = JSON.parse(rawDismissed);
  } catch {
    dismissedIds = [];
  }

  // Find the most recent pending prediction that hasn't been dismissed in this session
  const pending = list.find(
    (p) => !p.actualOutcome && !dismissedIds.includes(p.id)
  );

  return pending || null;
}

export function dismissPredictionNudge(id: string): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(DISMISSED_KEY);
    const dismissed: string[] = raw ? JSON.parse(raw) : [];
    if (!dismissed.includes(id)) {
      dismissed.push(id);
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(dismissed));
    }
  } catch (e) {
    console.error("Failed to dismiss nudge:", e);
  }
}

export interface PredictionStats {
  totalPredictions: number;
  resolvedCount: number;
  catastrophicPredicted: number; // predicted 'upset' or 'worse'
  catastrophicConfirmed: number; // actually was 'upset' or 'worse'
  accuracyRate: number; // % times worst-case actually came true (e.g. 14%)
  reliefRate: number; // % times fear was unfounded (e.g. 86%)
  isDemoSample?: boolean;
  predictedBreakdown: Record<PredictedOutcome, number>;
  actualBreakdown: Record<ActualOutcome, number>;
}

export const SAMPLE_BASELINE_PREDICTIONS: PredictionRecord[] = [
  {
    id: "sample_1",
    createdAt: new Date(Date.now() - 86400000 * 5).toISOString(),
    relationshipCategory: "manager",
    messageSnippet: "Can we talk about the project timeline tomorrow?",
    pattern: "Your brain jumped to the worst-case version",
    predictedOutcome: "worse",
    actualOutcome: "fine",
    resolvedAt: new Date(Date.now() - 86400000 * 4).toISOString(),
  },
  {
    id: "sample_2",
    createdAt: new Date(Date.now() - 86400000 * 4).toISOString(),
    relationshipCategory: "partner",
    messageSnippet: "Fine. Whatever.",
    pattern: "Treating brevity as anger",
    predictedOutcome: "upset",
    actualOutcome: "fine",
    resolvedAt: new Date(Date.now() - 86400000 * 3).toISOString(),
  },
  {
    id: "sample_3",
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
    relationshipCategory: "colleague",
    messageSnippet: "Please review the updated deck when you get a chance.",
    pattern: "Assuming you missed something critical",
    predictedOutcome: "worse",
    actualOutcome: "fine",
    resolvedAt: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
  {
    id: "sample_4",
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    relationshipCategory: "friend",
    messageSnippet: "Read 2:14 PM (no reply)",
    pattern: "Mind reading: assuming they are tired of you",
    predictedOutcome: "upset",
    actualOutcome: "fine",
    resolvedAt: new Date(Date.now() - 86400000 * 1).toISOString(),
  },
  {
    id: "sample_5",
    createdAt: new Date(Date.now() - 86400000 * 1).toISOString(),
    relationshipCategory: "manager",
    messageSnippet: "We need to revise the proposal before Thursday.",
    pattern: "Your brain jumped to the worst-case version",
    predictedOutcome: "worse",
    actualOutcome: "worse",
    resolvedAt: new Date().toISOString(),
  },
  {
    id: "sample_6",
    createdAt: new Date().toISOString(),
    relationshipCategory: "family",
    messageSnippet: "Call me when you can.",
    pattern: "Catastrophizing the unknown",
    predictedOutcome: "worse",
    actualOutcome: "fine",
    resolvedAt: new Date().toISOString(),
  },
];

export function calculatePredictionStats(
  predictions: PredictionRecord[],
  allowSampleFallback: boolean = true
): PredictionStats {
  const useSample = predictions.length === 0 && allowSampleFallback;
  const list = useSample ? SAMPLE_BASELINE_PREDICTIONS : predictions;

  const resolved = list.filter((p) => Boolean(p.actualOutcome));

  let catastrophicPredicted = 0;
  let catastrophicConfirmed = 0;

  const predictedBreakdown: Record<PredictedOutcome, number> = {
    upset: 0,
    worse: 0,
    fine: 0,
    unsure: 0,
  };

  const actualBreakdown: Record<ActualOutcome, number> = {
    upset: 0,
    worse: 0,
    fine: 0,
    unsure: 0,
  };

  list.forEach((p) => {
    if (predictedBreakdown[p.predictedOutcome] !== undefined) {
      predictedBreakdown[p.predictedOutcome]++;
    }
  });

  resolved.forEach((p) => {
    if (p.actualOutcome && actualBreakdown[p.actualOutcome] !== undefined) {
      actualBreakdown[p.actualOutcome]++;
    }

    const wasCatastrophicPrediction =
      p.predictedOutcome === "upset" || p.predictedOutcome === "worse";
    if (wasCatastrophicPrediction) {
      catastrophicPredicted++;
      if (p.actualOutcome === "upset" || p.actualOutcome === "worse") {
        catastrophicConfirmed++;
      }
    }
  });

  const accuracyRate =
    catastrophicPredicted > 0
      ? Math.round((catastrophicConfirmed / catastrophicPredicted) * 100)
      : 0;

  const reliefRate = 100 - accuracyRate;

  return {
    totalPredictions: list.length,
    resolvedCount: resolved.length,
    catastrophicPredicted,
    catastrophicConfirmed,
    accuracyRate,
    reliefRate,
    isDemoSample: useSample,
    predictedBreakdown,
    actualBreakdown,
  };
}
