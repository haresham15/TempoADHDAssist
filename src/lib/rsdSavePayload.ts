import { normalizeHypotheses } from "./missingData";

export interface RsdSaveInput {
  originalMessage: string;
  translation: string;
  category: string;
  userId: string | null;
  emotion?: unknown;
  pattern?: unknown;
  userReframe?: unknown;
  inputModality?: unknown;
  missingDataHypotheses?: unknown;
}

/** Builds the rsd_logs insert row. input_modality and missing_data_hypotheses are real columns. */
export function buildRsdInsertPayload(i: RsdSaveInput): Record<string, unknown> {
  const distortions: Record<string, string> = {
    emotion: (typeof i.emotion === "string" && i.emotion) || "Reflected emotion",
    pattern: (typeof i.pattern === "string" && i.pattern) || "Thinking pattern",
    relationship_category: i.category,
  };
  if (typeof i.userReframe === "string" && i.userReframe.trim()) {
    distortions.user_reframe = i.userReframe.trim().slice(0, 1000);
  }
  return {
    original_message: i.originalMessage,
    neutral_translation: i.translation,
    relationship_category: i.category,
    distortions,
    input_modality: i.inputModality === "screenshot" ? "screenshot" : "text",
    missing_data_hypotheses: normalizeHypotheses(i.missingDataHypotheses),
    user_id: i.userId,
  };
}
