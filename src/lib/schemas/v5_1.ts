import { z } from "zod";

// 1. Isolated Screenshot OCR Intake
export const ScreenshotExtractRequestSchema = z.object({
  imageBase64: z
    .string()
    .min(100)
    .max(7_000_000, "Screenshot payload exceeds 5MB decoded limit"),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
});

export const ScreenshotExtractResponseSchema = z.object({
  extractedText: z.string().min(1).max(4000),
  senderContext: z
    .enum(["manager", "colleague", "partner", "friend", "family", "unknown"])
    .default("unknown"),
  platformHint: z.string().max(40).optional(),
  traceId: z.string(),
});

// 2. Extended RSD Buffer Output (+ Missing Data Hypotheses)
export const MissingDataHypothesesSchema = z
  .array(z.string().min(10).max(220))
  .length(3);

export const RsdBufferRequestV51Schema = z.object({
  message: z.string().min(1).max(4000),
  relationship: z.string().default("general"),
  clientId: z.string().optional(),
  inputModality: z.enum(["text", "screenshot"]).default("text"),
});

export const RsdBufferResponseV51ExtensionSchema = z.object({
  missingDataHypotheses: MissingDataHypothesesSchema,
});

// 3. Replay Vault Closure & Cooldown Lock
export const ReplayVaultCloseSchema = z.object({
  transcript: z.string().min(1).max(12000),
  sessionMode: z.literal("replay_vault"),
  closureWentWell: z.string().min(1).max(500),
  closureNextTime: z.string().max(500).optional().default(""),
  lockHours: z.number().int().min(1).max(24).default(8),
});

// 4. 90-Second Micro-Ignition Task Chunker
export const ChunkTaskRequestV51Schema = z.object({
  task: z.string().min(1).max(1000),
  granularity: z.enum(["standard", "micro_ignition"]).default("standard"),
});

export const MicroIgnitionResponseSchema = z.object({
  granularity: z.literal("micro_ignition"),
  ignitionAction: z.string().min(5).max(180),
  permissionToStop: z.string().min(5).max(140),
  durationSeconds: z.literal(90),
  recommendedSide: z.enum(["brown_noise", "pulse_65bpm", "harmonic_432hz"]),
});

// 5. Local-First Dopamine Menu & State Broadcast Presets
export const DopamineMenuSchema = z.object({
  appetizers: z.array(z.string().min(2).max(120)).min(1).max(12),
  sides: z
    .array(z.enum(["brown_noise", "pulse_65bpm", "harmonic_432hz"]))
    .min(1)
    .max(3),
});

export const StateBroadcastCardSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(2).max(48),
  text: z.string().min(5).max(320),
});

export const StateBroadcastListSchema = z
  .array(StateBroadcastCardSchema)
  .min(1)
  .max(10);

import type { AnchorMode } from "@/lib/audioAnchor";

export type SideMode = "brown_noise" | "pulse_65bpm" | "harmonic_432hz";

export const SIDE_TO_ANCHOR: Record<SideMode, AnchorMode> = {
  brown_noise: "brown",
  pulse_65bpm: "pulse",
  harmonic_432hz: "drone",
};

export const DEFAULT_DOPAMINE_MENU = {
  appetizers: [
    "Splash cold water on wrists or face",
    "Play one high-energy song",
    "Stand up and stretch for 60 seconds",
    "Grab a zero-prep protein snack and water",
  ],
  sides: ["brown_noise", "pulse_65bpm", "harmonic_432hz"],
};

export const DEFAULT_STATE_BROADCASTS = [
  {
    id: "masking-hangover",
    label: "Masking Hangover",
    text: "Just finished a heavy stretch of being on and my social battery hit zero. Taking 45 minutes of quiet to reset — not upset with you at all.",
  },
  {
    id: "low-bandwidth",
    label: "Low Bandwidth",
    text: "My brain is foggy right now and I want to give this proper attention. Can we switch to quick bullet texts or circle back tomorrow?",
  },
  {
    id: "sensory-overload",
    label: "Sensory Overload",
    text: "Feeling overstimulated right now and stepping away from screens/noise for 30 minutes to regulate. Will check back in shortly.",
  },
  {
    id: "async-request",
    label: "Need Async Text",
    text: "Low capacity for a live call right now, but I can respond thoughtfully if you drop the key points in text.",
  },
];

export const DEFAULT_MISSING_DATA_HYPOTHESES: [string, string, string] = [
  "They may have typed this quickly between other things, so the brevity reflects their time, not their view of you.",
  "Short replies can simply be how they write, even when they feel fine about the conversation.",
  "They might be carrying something unrelated today, and the tone holds their stress rather than a judgment of you.",
];
