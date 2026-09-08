# Product Requirements Document (PRD): Tempo

**Project:** Tempo — RSD Communication Buffer & Clinical Neurodivergent Regulation Suite  
**Status:** V4 (Clinical Moat & Evidence-Generating Mechanism — Completed)  
**Target Audience:** Adults with ADHD, Rejection Sensitive Dysphoria (RSD), and Executive Dysfunction  
**Last Updated:** September 2026  

---

## 1. Executive Summary

Tempo is an AI-assisted emotional buffer, communication coach, and executive regulation suite designed specifically for individuals navigating Rejection Sensitive Dysphoria (RSD), ADHD task paralysis, and sensory overload.

While generic AI tone-softeners (e.g., standard polite rewrites or academic crowdsourced tone tools) offer in-the-moment soothing, the reframe alone does not break the cognitive distortion loop. Without post-event evidence, the catastrophic fear returns during the next trigger.

Tempo operates as a **tactical, state-dependent circuit breaker and evidence-generating mechanism**:
1. **In the Trigger Moment:** It provides a zero-destination holding space to pause, ground the autonomic nervous system, surface the user's own calm voice (Coping Cards), label distorted cognitive patterns in plain English, and generate de-escalated communication options.
2. **Closing the Clinical Loop (V4 Moat):** It turns Tempo into an **evidence-generating tool** through a **CBT Prediction-Error Loop** ("Was I right to worry?"). By capturing predictions immediately post-reframe, following up with gentle check-ins, and charting **Anticipated Catastrophe vs. Actual Reality**, Tempo provides undeniable personal track-record evidence that retrains catastrophic RSD hypervigilance over time.
3. **Radical Neurodivergent Accommodations:**
   - **DBT Future-Self Coping Cards:** User-authored calm anchors surfaced before AI generation.
   - **The Distortion Fingerprint:** Contextual cognitive pattern tracking tied to relationship dynamics (Manager, Partner, Friend, Family, Colleague).
   - **Ambient Co-Breathing Presence:** Anonymous, zero-chat live co-regulation indicator on the breathing pacer.
   - **Spatial Task Chunker (The Visual Bypass):** Eliminating text input for physical clutter through single-item computer vision spotlighting.
   - **Dynamic Auditory Anchoring:** Zero-bandwidth browser-synthesized Web Audio grounding soundscapes (Brown Noise, 65 BPM pulse, 432Hz drone).
   - **100% Guest-First Privacy & Local Storage:** Full functionality without mandatory accounts or tracking.

---

## 2. Problem Statement & Target Audience

### 2.1 The Clinical & Emotional Problem

1. **Rejection Sensitive Dysphoria (RSD) & The Distortion Loop:**
   - Individuals with ADHD experience intense, visceral emotional pain in response to perceived or actual rejection, criticism, or abandonment.
   - Under acute distress, the autonomic nervous system enters fight-or-flight, offline-ing the prefrontal cortex. Users react defensively, impulsively, or with excessive apologies, creating social friction followed by shame spirals.
   - **The Core Clinical Gap:** In cognitive behavioral therapy (CBT), anxiety and catastrophic rumination persist because catastrophic predictions are never systematically contrasted against actual outcomes. Generic tone tools soften words in the moment, but the fear remains unaddressed by evidence.

2. **Executive Dysfunction & Blank-Page Paralysis:**
   - Ambiguous or multi-step tasks trigger acute initiation freeze. Complex task managers (Jira, Notion, Todoist) aggravate cognitive load and amplify guilt.

3. **Physical Environment Clutter & The Description Barrier:**
   - When a room or desk is cluttered, articulating a cleanup plan in text demands the exact executive function that is already exhausted.

4. **Isolation in Distress:**
   - RSD spirals are accompanied by profound feelings of isolation ("no one else overreacts like this"). However, social/community features introduce evaluation anxiety and privacy concerns.

### 2.2 Target Personas

- **Persona A — The Sensitive Professional (Jordan, 29, ADHD):**
  - *Context:* Receives a terse Slack from their manager: *"Can you jump on a quick call right now?"*
  - *Trigger:* Heart races, predicts they are about to be fired, drafts an emotionally defensive 3-paragraph reply.
  - *Tempo Journey:* Opens `/triggered`, reads their own pre-written Coping Card (*"Take a breath. Brevity in managers is about their calendar, not your competence"*), selects "Manager / Boss", and decompresses the message. Captures their prediction (*"It'll get worse"*). The next morning on the Home hub, a gentle check-in prompts *"What actually happened?"*. Jordan taps *"It was fine"*. The Insights page updates their reality relief track record (86% relief rate).

- **Persona B — The Paralyzed Student/Creative (Sam, 22, AuDHD):**
  - *Context:* Stares at a cluttered dorm desk with papers, cups, and cables; cannot begin studying.
  - *Trigger:* Executive paralysis and sensory overwhelm; text task managers feel overwhelming.
  - *Tempo Journey:* Opens `/overwhelmed`, snaps a photo with the Spatial Chunker. Gemini spotlights item #1 (a coffee mug), dims everything else, and plays a soothing 528Hz completion tone. Sam turns on the 65 BPM audio pulse and sees *"4 people focusing with you right now"*.

- **Persona C — The Overstimulated Partner (Alex, 34, ADHD):**
  - *Context:* Emotionally flooded after a high-conflict work day, afraid of snapping at their partner.
  - *Trigger:* Needs to vent immediate feelings without judgment or unsolicited problem-solving.
  - *Tempo Journey:* Opens `/vent`, selects "Write Instead" or speaks freely into the microphone with brown noise active. Tempo mirrors the feeling with warmth, space, and zero advice.

---

## 3. Neurodivergent Research Principles & Core Philosophy

Tempo's architecture maps directly to empirical neurodiversity and cognitive behavioral research:

| Clinical Need | Scientific Mechanism | Tempo V4 Implementation |
| :--- | :--- | :--- |
| **Cognitive Reality Testing** | CBT Behavioral Experiments & Prediction-Error Learning | **"Was I right to worry?" Loop:** Captures predicted worst-case outcome, verifies actual outcome, and charts catastrophic accuracy vs. reality relief. |
| **Self-Authored Grounding** | DBT Distress Tolerance & Self-Authored Coping Cards | **Future-Self Coping Cards:** Displays the user's calm words before any AI generation. |
| **Contextual Triggers** | Relational Schemas & Cognitive Distortion Mapping | **The Distortion Fingerprint:** Categorizes distortions by relationship context (Manager, Partner, Friend, Family, Colleague). |
| **Autonomic Down-Regulation** | Polyvagal Theory & Parasympathetic Activation | **Guided Box Breathing & Auditory Anchors:** 4-second breathing pacer + 65 BPM rhythmic pulse. |
| **Social Facilitation Without Anxiety** | Triplett's Law & Ambient Body-Doubling | **Ambient Co-Breathing & Syndicate Presence:** Anonymous live count (`"5 breathing with you"`, `"4 focusing right now"`). |
| **Task Initiation Friction** | Working Memory Limits & Visual Saliency | **Spatial Task Chunker:** Computer vision photo breakdown highlighting a single physical target. |
| **Metacognitive Skill-Building** | Cognitive Restructuring & Affect Labeling | **Distortion Pattern Identification:** Plain-English cognitive labels (*"Mind Reading"*, *"Catastrophizing"*). |
| **Sensory & Privacy Sovereignty** | Psychological Safety & Data Autonomy | **100% Guest-First Privacy:** Zero forced signup, local storage fallback, deterministic crisis interceptor. |

---

## 4. Product Features & Detailed Specifications

### 4.1 Home Intent Hub (`/`)

- **Purpose:** Immediate emotional triage, parasympathetic regulation, and CBT loop resolution.
- **Key Components:**
  - **Brand Header:** Brand identity, auth state, and navigation.
  - **Physiological Down-Regulation:** 4-second box-breathing visual pacer (`Inhale` → `Hold` → `Exhale` → `Pause`).
  - **Ambient Co-Breathing Presence (V4):** Live anonymous indicator (`"5 breathing with you"`) displaying real-time co-regulation count with zero tracking or identity overhead.
  - **Prediction Nudge Card (V4 Loop Closer):** Surfaces pending unresolved predictions from previous reframes (*"Earlier you reframed a message with your manager. What actually happened?"*).
    - 4 quick-tap resolution targets: `They were upset`, `It got worse`, `It was fine`, `Didn't send / Not sure`.
    - Instant relief confirmation banner (*"Reality check: Your fear didn't happen. This evidence has been added to your Insights track record"*).
    - Direct link to `/history`.
  - **Intent Cards:**
    - *I'm triggered* (`~30 sec`) → `/triggered`
    - *I'm overwhelmed* (`~2 min`) → `/overwhelmed`
    - *I need to vent* (`~60 sec`) → `/vent`

### 4.2 Module 1: RSD Communication Buffer (`/triggered`)

- **Purpose:** Holding space between incoming provocation and outgoing reaction.
- **Workflow:**
  1. **Future-Self Coping Card Display (V4):** Prominently renders the user's self-authored grounding note in an amber highlight banner at the top of the interface *before* input.
  2. **Zero-Friction Input:** Distraction-free textarea with paste shortcut and live counter.
  3. **Relationship Context Selector (V4):** Segmented buttons: `General`, `Manager / Boss`, `Partner`, `Friend`, `Family`, `Colleague`.
  4. **Practice Mode (Optional):** "Try reframing first" allows self-directed cognitive practice.
  5. **Deterministic Crisis Interceptor:** Runs `src/lib/safety.ts` regex check before model execution. If crisis markers match, renders 988 and 741741 lifelines instantly.
  6. **AI Analysis & Grounding Anchor:** Calls dual-provider API (`/api/rsd-buffer`), generating:
     - *Reflected Emotion:* Empathetic validation without clinical jargon.
     - *Thinking Pattern:* Concise plain-English cognitive filter label (e.g., *"Your brain jumped to the worst-case version"*).
     - *Relationship Anchor (V4):* Grounded historical reminder based on relationship dynamics (e.g., manager brevity context).
     - *Calm Translation:* De-escalated draft with 1-tap clipboard copy.
  7. **CBT Prediction Capture (V4 Moat):** Prompt: *"What do you think happens if you send the calmer version?"*
     - 4 tap options: `They'll be upset`, `It'll get worse`, `It'll be fine`, `Not sure`.
     - Stored locally (`tempo_predictions`) and synced to Supabase when authenticated.
  8. **Data Sovereignty:** 1-tap "Save privately" button with dual cloud/local persistence.

### 4.3 Future-Self Coping Cards (`/settings` & `/triggered`)

- **Purpose:** Replace generic advice with the user's authentic voice during dysregulation.
- **Specifications:**
  - Configured and edited in `/settings`.
  - Character-limited (300 chars) for high readability during cognitive tunnel vision.
  - **Clinical Starter Presets:**
    - *RSD Grounding:* *"Take a breath. This message feels like rejection, but that's my nervous system talking. I have permission to wait before replying."*
    - *Permission to Wait:* *"I don't have to solve this in the next 10 minutes. A calm reply tomorrow is 10x better than an anxious reply right now."*
    - *Track Record Anchor:* *"Remember my track record: 80%+ of the time I felt this panic, nothing bad actually happened. Pause first."*
  - Synchronized via `TempoContext`, persisted in `localStorage`, and synced to `user_settings.coping_card`.

### 4.4 Long-Term Insights & The Distortion Fingerprint (`/history`)

- **Purpose:** Transform Tempo from an ephemeral soothing tool into an **evidence-generating counter-distortion dashboard**.
- **Features:**
  1. **"Was I Right to Worry?" (CBT Reality Check):**
     - **Catastrophic Accuracy %:** Percentage of times worst-case fears actually occurred (e.g., 14%).
     - **Reality Relief Rate %:** Percentage of times fears were unfounded (e.g., 86%).
     - **Closed Experiments Count:** Total resolved behavioral tests.
     - **Comparative Visual Bars:** Anticipated Catastrophe (`They'll be upset` / `It'll get worse`) vs. Actual Reality (`It was fine` / `Not sure`).
     - **Clinical Counter-Evidence Summary:** Formatted takeaway dismantling catastrophic expectations with personal data.
  2. **The Distortion Fingerprint (Contextual Recurrence):**
     - Relationship filter pills: `All Contexts`, `Manager / Boss`, `Partner`, `Friend`, `Family`, `Colleague`.
     - Context-specific pattern recurrence bars.
     - Dynamic Context Insight banner (e.g., *"In messages tagged 'Manager / Boss', 'Your brain jumped to the worst-case version' appears in 75% of entries"*).
  3. **Saved Reflections Archive:** Chronological logs for Buffer reframes, Task Chunks, and Vent reflections with local/cloud deletion support.

### 4.5 Module 2: Task Chunker & Spatial Visual Bypass (`/overwhelmed`)

- **Text Mode:** Breaks complex tasks into 3 to 5 low-friction micro-actions with energy level rating (`Very Low`, `Low`, `Medium`).
- **Spatial Mode (The Visual Bypass):** Eliminates text input by photographing messy physical spaces. Gemini 3.5 Flash Lite detects bounding boxes and spotlights item #1 on a Canvas/SVG overlay with a soothing 528Hz completion tone.
- **Focus Mode ("🎯 One Step at a Time"):** Isolates the active micro-step, hiding background clutter.
- **Ambient Body-Doubling Syndicate:** Displays live peer focus count (`"4 focusing right now"`) and peer completion ripples.

### 4.6 Module 3: Sensory Venting (`/vent`)

- **Voice Mode:** Real-time audio waveform capture with elapsed timer; processed via Gemini multimodal audio understanding.
- **Write Mode ("✍️ Write Instead"):** Silent, sensory-friendly journaling for non-verbal moments.
- **Auditory Anchor Engine:** Synthesized Web Audio soundscapes:
  - *Brown Noise:* Low-frequency soothing roar for overstimulation.
  - *65 BPM Grounding Pulse:* Rhythmic pulse to down-regulate heart rate.
  - *432Hz Harmonic Warm Drone:* Harmonic resonance for sensory grounding.
- **AI Mirroring:** Strictly non-directive, validating reflection with zero unsolicited advice.

---

## 5. System Architecture & Technical Specifications

```text
[ Client: Next.js 16 / React 19 / Web Audio API / LocalStorage ]
                             │
     ┌───────────────────────┼───────────────────────┐
     ▼                       ▼                       ▼
[/triggered]           [/overwhelmed]             [/vent]
- Coping Card Banner   - Spatial Computer Vision  - Dual Voice/Text
- Context Selector     - Focus Single Step        - Auditory Anchor
- Prediction Selector  - Body Doubling Presence   - Empathetic Reflection
     │                       │                       │
     └───────────────────────┬───────────────────────┘
                             ▼
                 [ Next.js Route Handlers ]
                 - Rate Limiter (120 dev / 30 prod)
                 - Deterministic Crisis Safety Layer
                 - /api/predictions (GET, POST, PATCH)
                 - /api/presence
                             │
          ┌──────────────────┴──────────────────┐
          ▼                                     ▼
    [ Primary AI ]                     [ Multimodal & Vision ]
      DeepSeek                              Google Gemini
  (`deepseek-chat`)                     (`gemini-3.5-flash-lite`)
  - RSD JSON Generation                 - Spatial Bounding Boxes
  - Cognitive Reframing                 - Multimodal Audio Vent
          │                                     │
          └──────────────────┬──────────────────┘
                             ▼
             [ Supabase PostgreSQL Backend ]
             - predictions (CBT prediction-error loop)
             - user_settings with coping_card column
             - rsd_logs, task_chunks, vent_logs
             - Strict RLS (Zero Public Read)
```

### 5.1 Tech Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Framework** | Next.js 16.3.2 (App Router, Turbopack), React 19, TypeScript | Server/Client boundaries, fast route execution, strict type safety. |
| **Styling** | Vanilla CSS Modules, CSS Custom Properties | Zero runtime overhead, complete theme customization (dark/light), no Tailwind bloat. |
| **Client Storage** | `localStorage` (`tempo_predictions`, `tempo_local_*`) | 100% guest privacy, offline resilience, zero-forced login. |
| **Audio Engine** | Native Web Audio API | Client-synthesized brown noise, 65 BPM pulse, 432Hz drone, and completion chimes with zero bandwidth. |
| **Computer Vision** | Google Gemini 3.5 Flash Lite Multimodal Vision | Sub-2s normalized bounding box detection for spatial cleanup. |
| **Primary LLM** | DeepSeek (`deepseek-chat`) | Nuanced, empathetic communication translation and pattern labeling. |
| **Multimodal LLM** | Google Gemini 3.5 Flash Lite | High-speed audio transcription, multimodal reflection, and spatial analysis. |
| **Database & Auth** | Supabase (PostgreSQL 15, GoTrue Auth) | Row Level Security, guest-resilient inserts, encrypted storage. |
| **Safety Interceptor** | Deterministic Regex Matcher (`src/lib/safety.ts`) | Zero-latency crisis detection preventing AI hallucination during emergency situations. |

### 5.2 Database Schema & Security Policies

```sql
-- CBT Prediction-Error Loop Logs
create table if not exists public.predictions (
  id uuid default gen_random_uuid() primary key,
  client_id text null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  user_id uuid references auth.users(id) on delete cascade null,
  relationship_category text not null default 'general',
  message_snippet text not null,
  reframed_snippet text null,
  pattern text null,
  predicted_outcome text not null, -- 'upset' | 'worse' | 'fine' | 'unsure'
  actual_outcome text null,       -- 'upset' | 'worse' | 'fine' | 'unsure'
  resolved_at timestamp with time zone null
);

-- User Settings & Future-Self Coping Card
create table if not exists public.user_settings (
  user_id uuid references auth.users(id) on delete cascade primary key,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  user_name text default 'Friend',
  theme text default 'system',
  motion text default 'system',
  text_size text default 'default',
  coping_card text null
);
```

- **Row Level Security (RLS):** Zero public read. Authenticated users can only read, update, and delete their own rows (`user_id = auth.uid()`). Unauthenticated guests may insert private logs anonymously without read permissions.

---

## 6. Verification & Quality Standards

- **TypeScript (`tsc --noEmit`):** 0 compilation errors across all server and client files.
- **ESLint 9 (`npm run lint`):** 0 errors, 0 warnings; compliant with Next.js 16 and React 19 hook lifecycles.
- **Production Bundle (`npm run build`):** Turbopack builds in ~2.4s across all 25 application routes.
- **Automated Browser Verification:** 12-step end-to-end user flow validated live, including box-breathing presence, coping card display, manager reframe, prediction logging, reality check-in resolution, distortion fingerprinting, task chunking, and text venting.

---

## 7. Version History & Roadmap

### Version 1.0 — Foundation
- Initial Next.js structure with 3 raw modules (Buffer, Tasks, Vent).

### Version 2.0 — Safety & Security Hardening
- Implemented deterministic regex crisis interceptor (`src/lib/safety.ts`).
- Established strict Supabase RLS (zero public read).

### Version 3.0 — High-Availability Architecture
- Dual-provider DeepSeek + Gemini 3.5 failover pipeline with offline heuristic fallback.
- Dual-mode voice & text sensory venting.
- Single-step task focus mode with completion chimes.
- WCAG 2.1 AAA accessible palette and organic branding suite.

### Version 4.0 — Clinical Moat & Evidence-Generating Mechanism
- [x] **"Was I Right to Worry?" Prediction-Error Loop:** CBT behavioral experiments mechanism with post-reframe predictions, home nudge check-ins, and comparative reality analytics.
- [x] **Future-Self Coping Cards:** DBT self-authored grounding note editor with clinical presets, surfaced before AI generation.
- [x] **The Distortion Fingerprint:** Contextual cognitive distortion mapping by relationship (Manager, Partner, Friend, Family, Colleague).
- [x] **Ambient Co-Breathing Presence:** Anonymous live co-regulation counter on breathing pacer.
- [x] **Spatial Task Chunker:** Computer vision photo breakdown with canvas item spotlighting.
- [x] **Dynamic Auditory Anchoring:** Web Audio Brown Noise, 65 BPM pulse, and 432Hz harmonic drone.
- [x] **100% Guest-First Persistence:** Dual local-first storage and deletion across all modules.

### Version 4.1 — AI/ML Production Infrastructure & pgvector RAG (Current)
- [x] **pgvector Semantic Retrieval (RAG):** Dense vector cosine similarity search over historical reflections using Google `gemini-embedding-001` (768-dim Matryoshka Representation Learning) and Supabase PostgreSQL `IVFFlat` vector index. Automatically surfaces analogous past triggers in the UI to de-escalate acute RSD spirals.
- [x] **Automated AI/ML Evaluation Harness (`npm run eval`):** 30-case hand-labeled test set (`eval/dataset.json`) measuring Crisis Recall (100.0%), Colloquial False Positive Rate (0.0%), Zod validity (100.0%), Provider Latency (DeepSeek p50 644ms, Gemini p50 828ms), and Top-1 retrieval precision (100.0%).
- [x] **Zod Structured Output Validation & Self-Correction:** Strict runtime schema bounds (`RsdOutputSchema`, `TaskChunkerOutputSchema`) with a 1-turn automated error-reflection prompt retry loop.
- [x] **Defense-in-Depth Safety Ensemble:** Two-tier pre-LLM safety gate combining deterministic regex with a tokenized n-gram crisis classifier with colloquial idiom dampeners.
- [x] **Quantified Metrics & Architecture Case Studies:** Complete transparency through `AI_EVAL.md` and `ARCHITECTURE.md`.

### Future Roadmap
- [ ] **Offline PWA Service Worker:** Complete offline client-side caching for mobile web installation.
- [ ] **Clinical Reflection PDF Export:** Encrypted summary report formatted for therapist review.
- [ ] **Wearable Haptic Breathing:** Web Bluetooth / Apple Watch haptic synchronization with the 4-second breathing pacer.
