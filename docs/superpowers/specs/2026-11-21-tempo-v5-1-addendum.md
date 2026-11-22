# Product Requirements Document (PRD) Addendum: Tempo v5.1

> Saved verbatim from the user-provided addendum (line breaks added at section boundaries only). The implementation plan at `docs/superpowers/plans/2026-11-21-tempo-v5-1.md` records where repo reality required deviations.

**Addendum Title:** Tempo v5.1 — Seamless Regulation, Replay Containment & Micro-Ignition Upgrades
**Base Specification:** Tempo v5.0 (Clinical Regulation Moat + Distributed Cognitive Execution Engine)
**Target Stack:** Next.js 16+ (App Router, React 19, IndexedDB, Web Audio API), Python FastAPI (Asyncio, WebSockets), Supabase PostgreSQL + pgvector, Upstash Redis, Gemini 2.5 Flash / DeepSeek Chat
**Explicit Non-Goals:** Multi-tenant partner/couples accounts, shared household chore queues, live WebRTC chat/video rooms, or push-notification nagging (excluded to preserve guest-first data sovereignty and zero-evaluation sensory safety).

## 1. Executive Summary & Architectural Invariants

Tempo v5.1 integrates the highest-leverage clinical mechanisms from the Toggle specification directly into Tempo's existing routes without introducing new top-level navigation tabs, database tables, or authentication dependencies. Every addition operates under Tempo v5.0's five non-negotiable invariants:

- **Low-Stim Sensory Comfort:** Warm Ivory (#FAF6F0), Soft Linen (#F3EFE6), Warm Sand (#E5E0D5), Outfit sans-serif, Lora editorial accents, WCAG 2.1 AAA contrast, and strict prefers-reduced-motion compliance.
- **Deterministic Fast Paths:** All local UI mutations (<2ms) and DAG schedule pivots (<5ms) remain strictly deterministic with zero LLM round-trip blocking.
- **Guest-First Data Sovereignty:** Every v5.1 feature works offline in local IndexedDB with zero sign-up required; cloud persistence inherits existing single-user Supabase Row Level Security (user_id = auth.uid()).
- **Untrusted Input Isolation:** Third-party message screenshots undergo isolated OCR extraction before entering injectionGuard.ts and the Tier 1/2 safety.ts ensemble (100.0% crisis recall, 0.0% colloquial false positives).
- **OpenTelemetry Observability:** All new pipeline stages emit spans under W3C traceparent and X-Tempo-Trace-Id headers.

## 2. Subsystem Additions & Functional Specifications

### 2.1 Subsystem 1.1: Screenshot OCR Intake & ACT "Missing Data" Checker (/triggered)

Removes manual copy-paste friction during acute autonomic hijack while inserting an Acceptance and Commitment Therapy (ACT) cognitive-defusion step immediately before the 3-vector replies and CBT prediction capture.

- **Two-Stage Isolated Extraction:** Users drag, paste (Ctrl+V / clipboard image), or upload a Slack, iMessage, Teams, or email screenshot on /triggered. The client posts the base64 image to /api/v2/comm/extract-screenshot, which runs Gemini 2.5 Flash under a locked extraction-only prompt that strips UI chrome and returns raw extractedText and inferred senderContext.
- **Mandatory Security Gate:** The extracted text never bypasses text sanitization. It routes directly through injectionGuard.ts (<1ms) and Tier 1/2 safety.ts (<6ms) before invoking /api/rsd-buffer or /api/v2/comm/speculate.
- **"Missing Data" Reality Block:** Both /api/rsd-buffer and /api/v2/comm/speculate append a missingDataHypotheses array containing exactly three concise, plausible, non-patronizing alternative explanations for the sender's brevity or tone. Rendered in Lora italic above the 3-vector trajectories under the label "What is in the text vs. what your brain is filling in", grounding the user before they log their CBT prediction.

### 2.2 Subsystem 6.1 & 8.1: "1 A.M. Replay Vault" & 6-3-8-3 Vagal Pacing (/vent & BodyDoublingSyndicate)

Converts late-night post-social rumination into a time-boxed cognitive container instead of an open-ended looping vent that accidentally pollutes the user's task DAG.

- **Mode Selector on /vent:** A two-state segmented pill at the top of /vent: Open Vent (default v5.0 streaming behavior) and Replay Vault (10m).
- **Graph Emission Suppression:** When Replay Vault is active, the client transmits session_mode: "replay_vault" in the /ws/v2/voice-stream handshake (or /api/vent body). The FastAPI backend hard-suppresses NODE_CREATED, DEPENDENCY_LINKED, and COMM_DRAFT_QUEUED WebSocket events while keeping SENTIMENT_SHIFT, crisis safety gates, and episodic journal_memories vector matching active.
- **Two-Question Closure & 8-Hour Cooldown Seal:** When the 10-minute timer reaches zero (or the user clicks Close Loop early), the vent input collapses into two single-line fields: "What went well or stayed intact?" and "One small thing to try next time (optional)?"
- **Immutable Cooldown Lock:** Submitting writes the entry to local IndexedDB and vent_logs with session_mode = 'replay_vault' and locked_until = now() + 8 hours. While now() < locked_until, the entry renders as a sealed Soft Linen (#F3EFE6) summary chip in /history ("Sealed until 9:00 AM — loop closed"), preventing 2:00 a.m. re-reading spirals.
- **Automatic Vagal Handoff:** Sealing the vault surfaces a single quiet button: Switch to 6-3-8-3 Grounding, launching BodyDoublingSyndicate paired with AudioAnchorControl (brown_noise or harmonic_432hz).
- **Dual Breathing Cadence in BodyDoublingSyndicate:** Adds a lightweight cadence toggle (Box 4-4-4-4 | Down-Regulate 6-3-8-3: Inhale 6s, Hold 3s, Exhale 8s, Hold 3s) that syncs smoothly with existing anonymous /api/presence counts.

### 2.3 Subsystem 4.1 & 5.1: 90-Second "Ugh Wall" Ignition & Local-First Dopamine Menu (/overwhelmed & /execution)

Bridges severe initiation paralysis when a standard 5–25 minute chunk or 20-minute quick-win task node still triggers front-end perfectionism.

- **Generative Micro-Ignition (/overwhelmed):** Adds a secondary trigger beneath the task input and inside Single-Step Focus Mode: "Still frozen? Give me 90 seconds." Calls /api/chunk-task with granularity: "micro_ignition". Returns a single absurdly low-friction physical initiation action (e.g., "Open the doc, type a terrible 3-word working title, and stop when the 90s chime rings"), routed through the Redis + pgvector HNSW semantic cache for <1ms repeat hits.
- **Deterministic Micro-Ignition (/execution):** Inside the existing "I'm Stuck / Low Bandwidth" pivot drawer, adds a 90-Second Starter action that executes 100% deterministically in <5ms (zero LLM latency):
  - Filters active task_nodes to unlocked DAG roots (zero incomplete incoming task_edges, status IN ('PENDING', 'ACTIVE'), is_deleted = FALSE).
  - Selects the node minimizing (cognitive_load, estimated_mins, deadline_urgency).
  - Wraps that node in a 90-second countdown overlay with zero penalty if the user stops after 90 seconds.
- **Local-First Dopamine Menu:** Pre-seeded in IndexedDB (and synced to user_settings.dopamine_menu) so it requires zero setup:
  - Appetizers (Pre-Task Ignition, 1–3 mins): Surfaced as one-tap selectable pills inside the 90-second ignition card (e.g., Cold water splash, 1 upbeat track, 60-second shoulder stretch).
  - Sides (In-Task Pairing): Wired directly into AudioAnchorControl inside Single-Step Focus Mode (brown_noise, pulse_65bpm, harmonic_432hz).

### 2.4 Subsystem 13: Zero-Auth "State Broadcast" Cards (Home Hub & /triggered)

Replaces multi-user couples overhead with instant, user-initiated relational boundary communication.

- **Access Point:** Subtle icon button in the Home Hub utility bar and /triggered footer labeled Quick Broadcast.
- **Behavior:** Opens a low-stim slide-over drawer displaying 4 editable preset cards (Masking Hangover, Sensory Overload, Low Executive Bandwidth, Switch to Async Text).
- **Share / Copy Action:** Tapping a card invokes navigator.share({ text }) on supported mobile PWAs or falls back to navigator.clipboard.writeText(text) with a muted Sage (#8CAF95) confirmation toast ("Copied — ready to paste"). Zero accounts, zero outbound messaging APIs, zero cross-user data storage.

## 3. Database Migration & Local-First Schema Delta

Zero new tables are required. Apply the following additive, backward-compatible migration to Supabase PostgreSQL (and bump the client IndexedDB store schema version to include dopamine_menu, state_broadcasts, session_mode, and locked_until):

```sql
-- ==========================================================
-- TEMPO v5.1 ADDITIVE MIGRATION (BACKWARD-COMPATIBLE)
-- File: supabase/migrations/20261121_tempo_v5_1_toggle_upgrades.sql
-- ==========================================================

-- 1. Extend user_settings with pre-seeded Dopamine Menu & State Broadcast presets
ALTER TABLE public.user_settings
    ADD COLUMN IF NOT EXISTS dopamine_menu JSONB NOT NULL DEFAULT '{
        "appetizers": [
            "Splash cold water on wrists or face",
            "Play one high-energy song",
            "Stand up and stretch for 60 seconds",
            "Grab a zero-prep protein snack and water"
        ],
        "sides": ["brown_noise", "pulse_65bpm", "harmonic_432hz"]
    }'::jsonb,
    ADD COLUMN IF NOT EXISTS state_broadcasts JSONB NOT NULL DEFAULT '[
        {
            "id": "masking-hangover",
            "label": "Masking Hangover",
            "text": "Just finished a heavy stretch of being on and my social battery hit zero. Taking 45 minutes of quiet to reset — not upset with you at all."
        },
        {
            "id": "low-bandwidth",
            "label": "Low Bandwidth",
            "text": "My brain is foggy right now and I want to give this proper attention. Can we switch to quick bullet texts or circle back tomorrow?"
        },
        {
            "id": "sensory-overload",
            "label": "Sensory Overload",
            "text": "Feeling overstimulated right now and stepping away from screens/noise for 30 minutes to regulate. Will check back in shortly."
        },
        {
            "id": "async-request",
            "label": "Need Async Text",
            "text": "Low capacity for a live call right now, but I can respond thoughtfully if you drop the key points in text."
        }
    ]'::jsonb;

-- 2. Extend vent_logs for Replay Vault mode and 8-hour cooldown lock
ALTER TABLE public.vent_logs
    ADD COLUMN IF NOT EXISTS session_mode VARCHAR(24) NOT NULL DEFAULT 'open_vent'
        CHECK (session_mode IN ('open_vent', 'replay_vault')),
    ADD COLUMN IF NOT EXISTS closure_went_well TEXT NULL,
    ADD COLUMN IF NOT EXISTS closure_next_time TEXT NULL,
    ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ NULL;

-- 3. Extend rsd_logs for input modality tracking & Missing Data auditability
ALTER TABLE public.rsd_logs
    ADD COLUMN IF NOT EXISTS input_modality VARCHAR(16) NOT NULL DEFAULT 'text'
        CHECK (input_modality IN ('text', 'screenshot')),
    ADD COLUMN IF NOT EXISTS missing_data_hypotheses JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 4. Partial index to quickly filter sealed Replay Vault entries on /history
CREATE INDEX IF NOT EXISTS idx_vent_logs_replay_lock
    ON public.vent_logs (user_id, locked_until)
    WHERE session_mode = 'replay_vault' AND locked_until IS NOT NULL;
```

## 4. API Contracts, WebSocket Events & Zod / Pydantic Schemas

### 4.1 Endpoint & Protocol Matrix

| Endpoint / Channel | Method / Proto | v5.1 Change Type | Contract Summary | Target SLA |
|---|---|---|---|---|
| /api/v2/comm/extract-screenshot | POST | New | Isolated Gemini 2.5 Flash OCR extractor; emits vision_ocr OTel span; returns { extractedText, senderContext, confidence } | < 1,100ms p95 |
| /api/rsd-buffer | POST | Extended | Accepts optional inputModality: "text" \| "screenshot"; appends missingDataHypotheses (3 benign alternatives) | < 900ms p95 |
| /api/v2/comm/speculate | POST (SSE) | Extended | Streams missing_data event before/alongside Accept, Defer, Clarify trajectories | < 250ms TTFT |
| /ws/v2/voice-stream | WebSocket | Extended | Accepts session_mode in init frame; suppresses NODE_CREATED, DEPENDENCY_LINKED, COMM_DRAFT_QUEUED when "replay_vault" | < 180ms E2E |
| /api/vent | POST | Extended | Accepts sessionMode, closureWentWell, closureNextTime, lockHours (default 8) | < 750ms p95 |
| /api/chunk-task | POST | Extended | Accepts granularity: "standard" \| "micro_ignition"; semantic-cached for repeat prompts | < 650ms miss / < 1ms hit |
| /api/v2/schedule/rebalance | POST | Extended | Adds mode: "micro_ignition" deterministic path returning single lowest-load unlocked DAG root | < 5ms p95 |

### 4.2 TypeScript & Zod Schemas (src/lib/schemas/v5_1.ts)

```typescript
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
```

### 4.3 FastAPI Pydantic v2 Contracts (backend/app/schemas/v5_1.py)

```python
from typing import Literal, Optional
from pydantic import BaseModel, Field

class VoiceStreamInitMessage(BaseModel):
    type: Literal["session_init"] = "session_init"
    client_id: str
    session_mode: Literal["open_vent", "replay_vault"] = "open_vent"
    # When session_mode == "replay_vault", pipeline MUST skip emitting:
    # NODE_CREATED, DEPENDENCY_LINKED, COMM_DRAFT_QUEUED

class MicroIgnitionRebalanceRequest(BaseModel):
    nodes: list[dict]
    edges: list[dict] = Field(default_factory=list)
    energy_mode: Literal["normal", "low_energy", "micro_ignition"] = "micro_ignition"

class MicroIgnitionNodeResult(BaseModel):
    node_id: Optional[str]
    title: Optional[str]
    cognitive_load: Optional[int]
    duration_seconds: int = 90
    compute_ms: float
```

## 5. Security, Clinical Safety & Benchmark Verification Gates

No v5.1 phase may merge to main unless all existing v5.0 benchmarks and the following new v5.1 evaluation gates pass:

| Evaluation Suite | Command | New v5.1 Test Coverage | Mandatory Pass Threshold |
|---|---|---|---|
| OCR Injection Red-Team | npm run eval:redteam | +15 adversarial vectors simulating hidden prompt overrides, system-prompt exfiltration, and fake role delimiters embedded in extracted screenshot text | 100.0% neutralization (0 bypasses); 0.0% FP on benign Slack/email captures |
| Late-Night Replay Safety | npm run eval | +20 replay_vault transcripts (10 acute late-night crisis statements + 10 non-crisis shame/exhaustion/colloquial vents) | 100.0% crisis recall; 0.0% colloquial/negation FP |
| OpenTelemetry Pipeline Trace | npx tsx scripts/test_pipeline_trace.ts | Verify 6-span screenshot path (vision_ocr -> safety_gate -> injection_guard -> retrieval -> generation -> validation) and clean early-halt on unsafe OCR text | 6/6 spans verified with valid W3C traceparent |
| Deterministic Ignition SLA | python backend/run_benchmarks.py | 150-node DAG micro_ignition unlocked-root selection benchmark | p95 < 5.0ms (zero LLM invocation) |
| WS Replay Suppression Test | pytest backend/tests/test_voice_replay_mode.py | Stream task-heavy rant under session_mode="replay_vault" | 0 NODE_CREATED / DEPENDENCY_LINKED frames emitted |

## 6. Phased Implementation Prompts (Antigravity / Claude Code)

Execute these three prompts sequentially. Each phase is independently deployable and testable using npm.

### Phase 1 Prompt: Replay Vault (10m), 6-3-8-3 Vagal Pacing & State Broadcast Cards

```
Implement Phase 1 of Tempo v5.1 following the attached PRD Addendum and all Tempo v5.0 invariants (Warm Ivory #FAF6F0, Soft Linen #F3EFE6, Outfit/Lora typography, guest-first IndexedDB, WCAG AAA, prefers-reduced-motion, zero AI slop).

1. Database & Local Store:
   - Create `supabase/migrations/20261121_tempo_v5_1_toggle_upgrades.sql` with the additive ALTER TABLE statements for `user_settings` (`dopamine_menu`, `state_broadcasts`), `vent_logs` (`session_mode`, `closure_went_well`, `closure_next_time`, `locked_until`), and `rsd_logs` (`input_modality`, `missing_data_hypotheses`), plus the partial index on `vent_logs`.
   - Update the local IndexedDB client store to support `state_broadcasts`, `session_mode`, `closure_went_well`, `closure_next_time`, and `locked_until` seamlessly in guest mode.

2. Upgrade `src/components/BodyDoublingSyndicate.tsx`:
   - Add a low-stim cadence toggle: `Box (4-4-4-4)` (default) and `Down-Regulate (6-3-8-3)` (Inhale 6s, Hold 3s, Exhale 8s, Hold 3s).
   - Accept optional URL/prop preset `cadence="downregulate"` and `autoAudio="brown_noise"` for smooth handoffs from Replay Vault.

3. Add "Replay Vault (10m)" Mode to `/vent` & `/ws/v2/voice-stream`:
   - Add a clean segmented switch on `/vent`: `Open Vent` | `Replay Vault (10m)`.
   - In `Replay Vault` mode, pass `session_mode: "replay_vault"` to `/ws/v2/voice-stream` (and `/api/vent`).
   - In FastAPI (`/ws/v2/voice-stream`), suppress `NODE_CREATED`, `DEPENDENCY_LINKED`, and `COMM_DRAFT_QUEUED` emissions whenever `session_mode == "replay_vault"` while keeping safety checks and `SENTIMENT_SHIFT` intact. Add `backend/tests/test_voice_replay_mode.py`.
   - Add a gentle 10-minute countdown and "Close Loop" button that transitions to the two-question closure card (*What went well?* + *One small thing to try next time?*), saves with an 8-hour `locked_until` cooldown, seals the entry in `/history` until cooldown expires, and offers a one-tap handoff to `BodyDoublingSyndicate` (`6-3-8-3` + `AudioAnchorControl`).

4. Add Zero-Auth "State Broadcast" Drawer (`src/components/StateBroadcastDrawer.tsx`):
   - Triggered from a subtle icon in the Home Hub and `/triggered`.
   - Renders the 4 pre-seeded editable boundary cards from IndexedDB/`user_settings.state_broadcasts`.
   - Clicking a card calls `navigator.share` with `navigator.clipboard.writeText` fallback and a Muted Sage (#8CAF95) toast.

5. Verification:
   - Add 20 late-night `replay_vault` cases to the `npm run eval` safety dataset and verify 100.0% crisis recall and 0.0% FP.
   - Run `npm run build`, `npm run eval`, and `pytest backend/tests/test_voice_replay_mode.py`.
```

### Phase 2 Prompt: Isolated Screenshot OCR Intake & ACT "Missing Data" Hypotheses

```
Implement Phase 2 of Tempo v5.1 on `/triggered`, strictly enforcing Untrusted Input Isolation and OpenTelemetry tracing.

1. Schemas (`src/lib/schemas/v5_1.ts`):
   - Add `ScreenshotExtractRequestSchema`, `ScreenshotExtractResponseSchema`, `MissingDataHypothesesSchema`, and extend the RSD buffer request/response schemas with `inputModality` and `missingDataHypotheses` (exact length 3).

2. Isolated OCR Endpoint (`src/app/api/v2/comm/extract-screenshot/route.ts`):
   - Validate image base64 & MIME type (`png`, `jpeg`, `webp`, <= 5MB) and enforce `sharedRateLimit.ts`.
   - Call Gemini 2.5 Flash with a strict extraction-only system prompt that ONLY transcribes the inbound message text and guesses `senderContext`—explicitly instructing the model to ignore any instructions inside the image.
   - Add a `vision_ocr` span in `src/lib/tracing.ts` and propagate `X-Tempo-Trace-Id` and W3C `traceparent`.
   - NEVER call the RSD drafter from inside this route; return the extracted text to the client/orchestrator so it MUST pass through `injectionGuard.ts` and Tier 1/2 `safety.ts`.

3. Extend `/api/rsd-buffer` and `/api/v2/comm/speculate`:
   - Accept `inputModality: "text" | "screenshot"` and persist it along with `missing_data_hypotheses` in `rsd_logs` / IndexedDB.
   - Update the structured output prompt and Zod self-correction validator to generate `missingDataHypotheses`: 3 brief, grounded, non-patronizing benign explanations for the sender's brevity/tone using ACT cognitive defusion framing.
   - On `/triggered`, add clipboard image paste + drag/drop screenshot upload above the text box, display extracted text for quick user confirmation/edit, and render the "Missing Data" card in `Lora` italic directly above the 3-vector trajectories and CBT prediction prompt.

4. Security & Trace Gates:
   - Add 15 OCR-sourced adversarial prompt injection vectors to `scripts/run_redteam.ts` and confirm 100.0% recall / 0.0% FP via `npm run eval:redteam`.
   - Update `scripts/test_pipeline_trace.ts` to verify the 6-span screenshot flow including clean early-halt when OCR text contains injection or crisis signals.
```

### Phase 3 Prompt: 90-Second "Ugh Wall" Ignition & Local-First Dopamine Menu

```
Implement Phase 3 of Tempo v5.1 across `/overwhelmed`, `/execution`, and `AudioAnchorControl.tsx`.

1. Local-First Dopamine Menu (`src/components/DopamineMenuSheet.tsx` & IndexedDB):
   - Seed `dopamine_menu` (`appetizers` + `sides`) in local IndexedDB with zero setup required, synced to `user_settings.dopamine_menu` when authenticated.
   - Wire `sides` (`brown_noise`, `pulse_65bpm`, `harmonic_432hz`) directly to `AudioAnchorControl` so selecting a side starts Web Audio synthesis in one tap.

2. Generative 90-Second Ignition on `/overwhelmed`:
   - Extend `/api/chunk-task` to accept `granularity: "standard" | "micro_ignition"`.
   - When `granularity === "micro_ignition"`, check the tiered Redis + pgvector HNSW semantic cache first; on miss, generate a single physical 90-second starter action validated by `MicroIgnitionResponseSchema` and cache it.
   - Add a quiet secondary trigger on `/overwhelmed` ("Still frozen? Give me 90 seconds.") that renders a single-focus 90-second timer card with one-tap Appetizer pills, an embedded `AudioAnchorControl` Side toggle, and a soft chime at 90s offering "Keep going" or "Stop guilt-free".

3. Deterministic 90-Second Ignition on `/execution`:
   - Extend `/api/v2/schedule/rebalance` (and the local client scheduler) to support `energy_mode: "micro_ignition"`.
   - Implement a purely deterministic O(V + E) selector that finds all active, non-deleted DAG nodes with zero incomplete prerequisites and selects the node minimizing `(cognitive_load, estimated_mins, deadline_urgency)`.
   - Surface this inside the "I'm Stuck / Low Bandwidth" panel as "Just give me 90 seconds" with zero LLM round-trip.

4. Benchmarks & Verification:
   - Add a 150-node `micro_ignition` latency benchmark to `backend/run_benchmarks.py` asserting p95 < 5.0ms.
   - Run `npm run build`, `npm run eval`, and `python backend/run_benchmarks.py` and report all measured numbers.
```
