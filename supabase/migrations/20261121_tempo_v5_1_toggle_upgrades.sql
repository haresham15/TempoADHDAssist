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
