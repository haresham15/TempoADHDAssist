-- Tempo V3/V4: Database Schema & Row Level Security (RLS)
-- Run this entire file in your Supabase SQL Editor.
-- It is 100% idempotent: safe to run on both brand-new and pre-existing databases.

-- Enable pgvector extension for semantic similarity search
create extension if not exists vector;

-- ==========================================================
-- 1. TABLE DEFINITIONS
-- ==========================================================

-- RSD Communication Buffer Logs (with 768-dim semantic embedding)
create table if not exists public.rsd_logs (
  id uuid default gen_random_uuid() primary key,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  user_id uuid references auth.users(id) on delete cascade null,
  original_message text not null,
  neutral_translation text not null,
  relationship_category text not null default 'general',
  distortions jsonb not null default '{}'::jsonb,
  embedding vector(768) null
);

-- Task Chunker Steps (Text & Spatial)
create table if not exists public.task_chunks (
  id uuid default gen_random_uuid() primary key,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  user_id uuid references auth.users(id) on delete cascade null,
  original_task text not null,
  steps jsonb not null
);

-- Voice & Written Vent Logs
create table if not exists public.vent_logs (
  id uuid default gen_random_uuid() primary key,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  user_id uuid references auth.users(id) on delete cascade null,
  transcript text not null,
  ai_reply text not null
);

-- User Preferences, Settings & Future-Self Coping Card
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

-- CBT Prediction-Error Loop Logs (Was I Right to Worry?)
create table if not exists public.predictions (
  id uuid default gen_random_uuid() primary key,
  client_id text null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  user_id uuid references auth.users(id) on delete cascade null,
  relationship_category text not null default 'general',
  message_snippet text not null,
  reframed_snippet text null,
  pattern text null,
  predicted_outcome text not null check (predicted_outcome in ('upset', 'worse', 'fine', 'unsure')),
  actual_outcome text null check (actual_outcome is null or actual_outcome in ('upset', 'worse', 'fine', 'unsure')),
  resolved_at timestamp with time zone null
);

-- Community Feedback & Suggestions
create table if not exists public.suggestions (
  id uuid default gen_random_uuid() primary key,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  user_id uuid references auth.users(id) on delete set null null,
  category text not null default 'general',
  content text not null,
  contact_email text null
);

-- ==========================================================
-- 2. SAFE COLUMN MIGRATIONS (For pre-existing tables)
-- ==========================================================

-- Ensure rsd_logs has user_id, relationship_category, and distortions
alter table public.rsd_logs add column if not exists user_id uuid references auth.users(id) on delete cascade null;
alter table public.rsd_logs add column if not exists relationship_category text not null default 'general';
alter table public.rsd_logs add column if not exists distortions jsonb not null default '{}'::jsonb;

-- Ensure user_settings has coping_card
alter table public.user_settings add column if not exists coping_card text null;

-- Ensure task_chunks has user_id
alter table public.task_chunks add column if not exists user_id uuid references auth.users(id) on delete cascade null;

-- Ensure vent_logs has user_id
alter table public.vent_logs add column if not exists user_id uuid references auth.users(id) on delete cascade null;

-- Ensure suggestions has user_id, category, and contact_email
alter table public.suggestions add column if not exists user_id uuid references auth.users(id) on delete set null null;
alter table public.suggestions add column if not exists category text not null default 'general';
alter table public.suggestions add column if not exists contact_email text null;

-- ==========================================================
-- 3. INDEXES
-- ==========================================================

create index if not exists idx_rsd_logs_relationship on public.rsd_logs(relationship_category);
create index if not exists idx_rsd_logs_user_id on public.rsd_logs(user_id);
create index if not exists idx_task_chunks_user_id on public.task_chunks(user_id);
create index if not exists idx_vent_logs_user_id on public.vent_logs(user_id);
create index if not exists idx_suggestions_user_id on public.suggestions(user_id);
create index if not exists idx_predictions_user_id on public.predictions(user_id);
create index if not exists idx_predictions_relationship on public.predictions(relationship_category);

-- ==========================================================
-- 4. ROW LEVEL SECURITY (RLS) ACTIVATION
-- ==========================================================

alter table public.rsd_logs enable row level security;
alter table public.task_chunks enable row level security;
alter table public.vent_logs enable row level security;
alter table public.user_settings enable row level security;
alter table public.suggestions enable row level security;
alter table public.predictions enable row level security;

-- ==========================================================
-- 5. INSERT POLICIES
-- Guests (user_id is null) or Authenticated users can insert
-- ==========================================================

drop policy if exists "Allow inserts to rsd_logs" on public.rsd_logs;
create policy "Allow inserts to rsd_logs" on public.rsd_logs 
  for insert 
  with check (user_id is null or user_id = auth.uid());

drop policy if exists "Allow inserts to task_chunks" on public.task_chunks;
create policy "Allow inserts to task_chunks" on public.task_chunks 
  for insert 
  with check (user_id is null or user_id = auth.uid());

drop policy if exists "Allow inserts to vent_logs" on public.vent_logs;
create policy "Allow inserts to vent_logs" on public.vent_logs 
  for insert 
  with check (user_id is null or user_id = auth.uid());

drop policy if exists "Allow inserts to user_settings" on public.user_settings;
create policy "Allow inserts to user_settings" on public.user_settings 
  for insert 
  with check (user_id = auth.uid());

drop policy if exists "Allow inserts to predictions" on public.predictions;
create policy "Allow inserts to predictions" on public.predictions 
  for insert 
  with check (user_id is null or user_id = auth.uid());

drop policy if exists "Allow insert suggestions" on public.suggestions;
create policy "Allow insert suggestions" on public.suggestions 
  for insert 
  with check (true);

-- ==========================================================
-- 6. SELECT POLICIES (Privacy Guarantee: Zero Public Read)
-- Guests (anon role where auth.uid() is null) have ZERO read access.
-- Authenticated users can ONLY read rows matching their own auth.uid().
-- ==========================================================

drop policy if exists "Allow select own rsd_logs" on public.rsd_logs;
create policy "Allow select own rsd_logs" on public.rsd_logs 
  for select 
  using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow select own task_chunks" on public.task_chunks;
create policy "Allow select own task_chunks" on public.task_chunks 
  for select 
  using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow select own vent_logs" on public.vent_logs;
create policy "Allow select own vent_logs" on public.vent_logs 
  for select 
  using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow select own user_settings" on public.user_settings;
create policy "Allow select own user_settings" on public.user_settings 
  for select 
  using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow select own predictions" on public.predictions;
create policy "Allow select own predictions" on public.predictions 
  for select 
  using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow select own suggestions" on public.suggestions;
create policy "Allow select own suggestions" on public.suggestions 
  for select 
  using (auth.uid() is not null and user_id = auth.uid());

-- ==========================================================
-- 7. UPDATE POLICIES
-- ==========================================================

drop policy if exists "Allow update own user_settings" on public.user_settings;
create policy "Allow update own user_settings" on public.user_settings 
  for update 
  using (auth.uid() is not null and user_id = auth.uid())
  with check (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow update own predictions" on public.predictions;
create policy "Allow update own predictions" on public.predictions 
  for update 
  using (auth.uid() is not null and user_id = auth.uid())
  with check (auth.uid() is not null and user_id = auth.uid());

-- ==========================================================
-- 8. DELETE POLICIES (User Data Sovereignty)
-- ==========================================================

drop policy if exists "Allow delete own rsd_logs" on public.rsd_logs;
create policy "Allow delete own rsd_logs" on public.rsd_logs 
  for delete 
  using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow delete own task_chunks" on public.task_chunks;
create policy "Allow delete own task_chunks" on public.task_chunks 
  for delete 
  using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow delete own vent_logs" on public.vent_logs;
create policy "Allow delete own vent_logs" on public.vent_logs 
  for delete 
  using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow delete own predictions" on public.predictions;
create policy "Allow delete own predictions" on public.predictions 
  for delete 
  using (auth.uid() is not null and user_id = auth.uid());

-- ==========================================================
-- 9. PGVECTOR SEMANTIC RETRIEVAL (RAG FOR RSD REFLECTIONS)
-- ==========================================================

-- Ensure embedding column exists on pre-existing databases
alter table public.rsd_logs add column if not exists embedding vector(768) null;

-- Vector cosine similarity index (HNSW works accurately even on small/empty tables)
drop index if exists public.rsd_logs_embedding_idx;
create index if not exists rsd_logs_embedding_hnsw_idx on public.rsd_logs 
  using hnsw (embedding vector_cosine_ops) with (m = 16, ef_construction = 64);

-- RPC Stored Procedure: Match similar past RSD reflections
create or replace function public.match_rsd_logs (
  query_embedding vector(768),
  match_threshold float default 0.55,
  match_count int default 3,
  p_user_id uuid default null
)
returns table (
  id uuid,
  created_at timestamp with time zone,
  original_message text,
  neutral_translation text,
  relationship_category text,
  distortions jsonb,
  similarity float
)
language plpgsql
stable
as $$
begin
  return query
  select
    rsd_logs.id,
    rsd_logs.created_at,
    rsd_logs.original_message,
    rsd_logs.neutral_translation,
    rsd_logs.relationship_category,
    rsd_logs.distortions,
    (1 - (rsd_logs.embedding <=> query_embedding))::float as similarity
  from public.rsd_logs
  where rsd_logs.embedding is not null
    and (p_user_id is null or rsd_logs.user_id = p_user_id)
    and (1 - (rsd_logs.embedding <=> query_embedding)) > match_threshold
  order by rsd_logs.embedding <=> query_embedding
  limit match_count;
end;
$$;


-- ==========================================================
-- 10. TEMPO v2.0 DISTRIBUTED ENGINE & HLC CRDT TABLES
-- ==========================================================

-- 10.1 Task DAG Nodes with Hybrid Logical Clock (HLC) versioning
create table if not exists public.task_nodes (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users(id) on delete cascade null,
    parent_goal_id uuid null,
    title text not null,
    status varchar(20) not null default 'PENDING', -- PENDING, ACTIVE, COMPLETED, DEFERRED
    estimated_mins int not null check (estimated_mins > 0),
    cognitive_load smallint not null check (cognitive_load between 1 and 5),
    context_tag varchar(32) not null default 'deep_work',
    scheduled_start timestamptz null,
    deadline timestamptz null,
    hlc_timestamp varchar(64) not null, -- Format: <epoch_ms>:<counter>:<node_id>
    is_deleted boolean not null default false,
    updated_at timestamptz not null default now()
);

-- 10.2 DAG Adjacency List for Subtask Dependencies
create table if not exists public.task_edges (
    user_id uuid references auth.users(id) on delete cascade null,
    from_node_id uuid not null references public.task_nodes(id) on delete cascade,
    to_node_id uuid not null references public.task_nodes(id) on delete cascade,
    hlc_timestamp varchar(64) not null,
    is_deleted boolean not null default false,
    primary key (from_node_id, to_node_id)
);

-- 10.3 Voice Journal Segments & Episodic Vector Memory
create table if not exists public.journal_memories (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users(id) on delete cascade null,
    transcript_segment text not null,
    extracted_intents jsonb not null default '[]'::jsonb,
    cognitive_state_score float null,
    embedding vector(768) null,
    created_at timestamptz not null default now()
);

-- 10.4 Semantic Prompt & Graph Cache Table
create table if not exists public.semantic_cache (
    id uuid primary key default gen_random_uuid(),
    prompt text not null,
    embedding vector(768) not null,
    result_json jsonb not null,
    hit_count int not null default 0,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- High-Performance Indexes
create index if not exists idx_task_nodes_user_schedule on public.task_nodes (user_id, status, scheduled_start) where is_deleted = false;
create index if not exists idx_task_nodes_hlc on public.task_nodes (hlc_timestamp);
create index if not exists idx_journal_memories_hnsw on public.journal_memories using hnsw (embedding vector_cosine_ops) with (m = 16, ef_construction = 64);
create index if not exists idx_semantic_cache_hnsw on public.semantic_cache using hnsw (embedding vector_cosine_ops) with (m = 16, ef_construction = 64);

-- Enable RLS
alter table public.task_nodes enable row level security;
alter table public.task_edges enable row level security;
alter table public.journal_memories enable row level security;
alter table public.semantic_cache enable row level security;

-- Owner-scoped RLS policies (zero public read/write across users)
drop policy if exists "Allow read own or guest task_nodes" on public.task_nodes;
drop policy if exists "Allow select own task_nodes" on public.task_nodes;
create policy "Allow select own task_nodes" on public.task_nodes
  for select using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow insert own or guest task_nodes" on public.task_nodes;
drop policy if exists "Allow insert own task_nodes" on public.task_nodes;
create policy "Allow insert own task_nodes" on public.task_nodes
  for insert with check (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow update own or guest task_nodes" on public.task_nodes;
drop policy if exists "Allow update own task_nodes" on public.task_nodes;
create policy "Allow update own task_nodes" on public.task_nodes
  for update
  using (auth.uid() is not null and user_id = auth.uid())
  with check (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow delete own task_nodes" on public.task_nodes;
create policy "Allow delete own task_nodes" on public.task_nodes
  for delete using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow read own or guest task_edges" on public.task_edges;
drop policy if exists "Allow select own task_edges" on public.task_edges;
create policy "Allow select own task_edges" on public.task_edges
  for select using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow insert own or guest task_edges" on public.task_edges;
drop policy if exists "Allow insert own task_edges" on public.task_edges;
create policy "Allow insert own task_edges" on public.task_edges
  for insert with check (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow update own or guest task_edges" on public.task_edges;
drop policy if exists "Allow update own task_edges" on public.task_edges;
create policy "Allow update own task_edges" on public.task_edges
  for update
  using (auth.uid() is not null and user_id = auth.uid())
  with check (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow delete own task_edges" on public.task_edges;
create policy "Allow delete own task_edges" on public.task_edges
  for delete using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow read own or guest journal_memories" on public.journal_memories;
drop policy if exists "Allow select own journal_memories" on public.journal_memories;
create policy "Allow select own journal_memories" on public.journal_memories
  for select using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow insert own or guest journal_memories" on public.journal_memories;
drop policy if exists "Allow insert own journal_memories" on public.journal_memories;
create policy "Allow insert own journal_memories" on public.journal_memories
  for insert with check (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow delete own journal_memories" on public.journal_memories;
create policy "Allow delete own journal_memories" on public.journal_memories
  for delete using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow read semantic_cache" on public.semantic_cache;
drop policy if exists "Allow insert semantic_cache" on public.semantic_cache;
drop policy if exists "Service role manage semantic_cache" on public.semantic_cache;
create policy "Service role manage semantic_cache" on public.semantic_cache
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- Atomic HLC-driven LWW Upsert Function
create or replace function public.upsert_task_node_hlc(
    p_id uuid,
    p_user_id uuid,
    p_title text,
    p_status varchar(20),
    p_estimated_mins int,
    p_cognitive_load smallint,
    p_context_tag varchar(32),
    p_hlc_timestamp varchar(64),
    p_is_deleted boolean default false
)
returns boolean
language plpgsql
as $$
declare
    v_applied boolean := false;
begin
    insert into public.task_nodes (
        id, user_id, title, status, estimated_mins, cognitive_load,
        context_tag, hlc_timestamp, is_deleted, updated_at
    )
    values (
        p_id, p_user_id, p_title, p_status, p_estimated_mins, p_cognitive_load,
        p_context_tag, p_hlc_timestamp, p_is_deleted, now()
    )
    on conflict (id) do update
    set
        title = excluded.title,
        status = excluded.status,
        estimated_mins = excluded.estimated_mins,
        cognitive_load = excluded.cognitive_load,
        context_tag = excluded.context_tag,
        hlc_timestamp = excluded.hlc_timestamp,
        is_deleted = excluded.is_deleted,
        updated_at = now()
    where excluded.hlc_timestamp > task_nodes.hlc_timestamp
      and task_nodes.user_id is not distinct from excluded.user_id;

    if found then
        v_applied := true;
    end if;

    return v_applied;
end;
$$;

-- v5.1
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
