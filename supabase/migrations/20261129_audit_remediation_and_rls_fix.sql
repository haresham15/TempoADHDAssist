-- ==========================================================
-- TEMPO DATABASE AUDIT REMEDIATION & RLS HARDENING MIGRATION
-- File: supabase/migrations/20261129_audit_remediation_and_rls_fix.sql
-- Safe & idempotent: run in Supabase SQL Editor or CLI.
-- ==========================================================

-- 0. Ensure pgvector extension
create extension if not exists vector;

-- 1. Apply v5.1 additive columns if missing on live DB
alter table public.user_settings
    add column if not exists dopamine_menu jsonb not null default '{
        "appetizers": [
            "Splash cold water on wrists or face",
            "Play one high-energy song",
            "Stand up and stretch for 60 seconds",
            "Grab a zero-prep protein snack and water"
        ],
        "sides": ["brown_noise", "pulse_65bpm", "harmonic_432hz"]
    }'::jsonb,
    add column if not exists state_broadcasts jsonb not null default '[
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

alter table public.vent_logs
    add column if not exists session_mode varchar(24) not null default 'open_vent'
        check (session_mode in ('open_vent', 'replay_vault')),
    add column if not exists closure_went_well text null,
    add column if not exists closure_next_time text null,
    add column if not exists locked_until timestamptz null;

alter table public.rsd_logs
    add column if not exists input_modality varchar(16) not null default 'text'
        check (input_modality in ('text', 'screenshot')),
    add column if not exists missing_data_hypotheses jsonb not null default '[]'::jsonb;

create index if not exists idx_vent_logs_replay_lock
    on public.vent_logs (user_id, locked_until)
    where session_mode = 'replay_vault' and locked_until is not null;

-- 1b. Ensure predictions outcome check constraints exist on pre-existing tables
do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'predictions_predicted_outcome_check'
          and conrelid = 'public.predictions'::regclass
    ) then
        alter table public.predictions
            add constraint predictions_predicted_outcome_check
            check (predicted_outcome in ('upset', 'worse', 'fine', 'unsure'));
    end if;

    if not exists (
        select 1 from pg_constraint
        where conname = 'predictions_actual_outcome_check'
          and conrelid = 'public.predictions'::regclass
    ) then
        alter table public.predictions
            add constraint predictions_actual_outcome_check
            check (actual_outcome is null or actual_outcome in ('upset', 'worse', 'fine', 'unsure'));
    end if;
end $$;

-- 2. Upgrade rsd_logs embedding index from ivfflat to HNSW
drop index if exists public.rsd_logs_embedding_idx;
create index if not exists rsd_logs_embedding_hnsw_idx
    on public.rsd_logs using hnsw (embedding vector_cosine_ops) with (m = 16, ef_construction = 64);

-- 3. Fix live rsd_logs RLS privacy leak: remove any permissive SELECT policies
--    so anonymous callers cannot read guest or user rows.
do $$
declare
    pol record;
begin
    for pol in
        select policyname
        from pg_policies
        where schemaname = 'public'
          and tablename = 'rsd_logs'
          and cmd in ('SELECT', 'ALL')
    loop
        execute format('drop policy if exists %I on public.rsd_logs', pol.policyname);
    end loop;
end $$;

alter table public.rsd_logs enable row level security;

create policy "Allow select own rsd_logs" on public.rsd_logs
    for select
    using (auth.uid() is not null and user_id = auth.uid());

-- Tighten update policies with explicit WITH CHECK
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

-- 4. Create v2.0 tables if missing, with strict owner-scoped RLS
create table if not exists public.task_nodes (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users(id) on delete cascade null,
    parent_goal_id uuid null,
    title text not null,
    status varchar(20) not null default 'PENDING',
    estimated_mins int not null check (estimated_mins > 0),
    cognitive_load smallint not null check (cognitive_load between 1 and 5),
    context_tag varchar(32) not null default 'deep_work',
    scheduled_start timestamptz null,
    deadline timestamptz null,
    hlc_timestamp varchar(64) not null,
    is_deleted boolean not null default false,
    updated_at timestamptz not null default now()
);

create table if not exists public.task_edges (
    user_id uuid references auth.users(id) on delete cascade null,
    from_node_id uuid not null references public.task_nodes(id) on delete cascade,
    to_node_id uuid not null references public.task_nodes(id) on delete cascade,
    hlc_timestamp varchar(64) not null,
    is_deleted boolean not null default false,
    primary key (from_node_id, to_node_id)
);

create table if not exists public.journal_memories (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users(id) on delete cascade null,
    transcript_segment text not null,
    extracted_intents jsonb not null default '[]'::jsonb,
    cognitive_state_score float null,
    embedding vector(768) null,
    created_at timestamptz not null default now()
);

create table if not exists public.semantic_cache (
    id uuid primary key default gen_random_uuid(),
    prompt text not null,
    embedding vector(768) not null,
    result_json jsonb not null,
    hit_count int not null default 0,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_task_nodes_user_schedule
    on public.task_nodes (user_id, status, scheduled_start) where is_deleted = false;
create index if not exists idx_task_nodes_hlc
    on public.task_nodes (hlc_timestamp);
create index if not exists idx_journal_memories_hnsw
    on public.journal_memories using hnsw (embedding vector_cosine_ops) with (m = 16, ef_construction = 64);
create index if not exists idx_semantic_cache_hnsw
    on public.semantic_cache using hnsw (embedding vector_cosine_ops) with (m = 16, ef_construction = 64);

alter table public.task_nodes enable row level security;
alter table public.task_edges enable row level security;
alter table public.journal_memories enable row level security;
alter table public.semantic_cache enable row level security;

drop policy if exists "Allow read own or guest task_nodes" on public.task_nodes;
drop policy if exists "Allow insert own or guest task_nodes" on public.task_nodes;
drop policy if exists "Allow update own or guest task_nodes" on public.task_nodes;
drop policy if exists "Allow select own task_nodes" on public.task_nodes;
drop policy if exists "Allow insert own task_nodes" on public.task_nodes;
drop policy if exists "Allow update own task_nodes" on public.task_nodes;
drop policy if exists "Allow delete own task_nodes" on public.task_nodes;
create policy "Allow select own task_nodes" on public.task_nodes
    for select using (auth.uid() is not null and user_id = auth.uid());
create policy "Allow insert own task_nodes" on public.task_nodes
    for insert with check (auth.uid() is not null and user_id = auth.uid());
create policy "Allow update own task_nodes" on public.task_nodes
    for update
    using (auth.uid() is not null and user_id = auth.uid())
    with check (auth.uid() is not null and user_id = auth.uid());
create policy "Allow delete own task_nodes" on public.task_nodes
    for delete using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow read own or guest task_edges" on public.task_edges;
drop policy if exists "Allow insert own or guest task_edges" on public.task_edges;
drop policy if exists "Allow update own or guest task_edges" on public.task_edges;
drop policy if exists "Allow select own task_edges" on public.task_edges;
drop policy if exists "Allow insert own task_edges" on public.task_edges;
drop policy if exists "Allow update own task_edges" on public.task_edges;
drop policy if exists "Allow delete own task_edges" on public.task_edges;
create policy "Allow select own task_edges" on public.task_edges
    for select using (auth.uid() is not null and user_id = auth.uid());
create policy "Allow insert own task_edges" on public.task_edges
    for insert with check (auth.uid() is not null and user_id = auth.uid());
create policy "Allow update own task_edges" on public.task_edges
    for update
    using (auth.uid() is not null and user_id = auth.uid())
    with check (auth.uid() is not null and user_id = auth.uid());
create policy "Allow delete own task_edges" on public.task_edges
    for delete using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow read own or guest journal_memories" on public.journal_memories;
drop policy if exists "Allow insert own or guest journal_memories" on public.journal_memories;
drop policy if exists "Allow select own journal_memories" on public.journal_memories;
drop policy if exists "Allow insert own journal_memories" on public.journal_memories;
drop policy if exists "Allow delete own journal_memories" on public.journal_memories;
create policy "Allow select own journal_memories" on public.journal_memories
    for select using (auth.uid() is not null and user_id = auth.uid());
create policy "Allow insert own journal_memories" on public.journal_memories
    for insert with check (auth.uid() is not null and user_id = auth.uid());
create policy "Allow delete own journal_memories" on public.journal_memories
    for delete using (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "Allow read semantic_cache" on public.semantic_cache;
drop policy if exists "Allow insert semantic_cache" on public.semantic_cache;
drop policy if exists "Service role manage semantic_cache" on public.semantic_cache;
create policy "Service role manage semantic_cache" on public.semantic_cache
    for all
    using (auth.role() = 'service_role')
    with check (auth.role() = 'service_role');

-- 5. Ownership-checked upsert_task_node_hlc RPC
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
