import { z } from "zod";
import { MissingDataHypothesesSchema } from "./schemas/v5_1";

/**
 * Zod Schema for RSD Communication Buffer LLM Output
 * Enforces structured format and rejects hallucinations or missing keys.
 */
export const RsdOutputSchema = z.object({
  emotion: z
    .string()
    .min(3, "Emotion reflection must be at least 3 characters")
    .max(300, "Emotion reflection must not exceed 300 characters"),
  pattern: z
    .string()
    .min(3, "Pattern name must be at least 3 characters")
    .max(100, "Pattern name must not exceed 100 characters"),
  translation: z
    .string()
    .min(5, "Translation must be at least 5 characters")
    .max(1200, "Translation must not exceed 1200 characters"),
  relationshipAnchor: z
    .string()
    .nullable()
    .optional(),
  missingDataHypotheses: MissingDataHypothesesSchema.optional(),
});

export type RsdOutput = z.infer<typeof RsdOutputSchema>;

/**
 * Zod Schema for Task Chunker LLM Output
 */
export const TaskChunkerOutputSchema = z.object({
  energyLevel: z.enum(["Very Low", "Low", "Medium"]).default("Low"),
  steps: z
    .array(z.string().min(2))
    .min(2, "Must provide at least 2 micro-steps")
    .max(6, "Cannot exceed 6 micro-steps"),
});

export type TaskChunkerOutput = z.infer<typeof TaskChunkerOutputSchema>;
