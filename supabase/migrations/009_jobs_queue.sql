-- ─────────────────────────────────────────────────────────────────────────────
-- SiteCheck — 009 Postgres Job Queue & Worker Support (Sprint P1.1)
--
-- Enables background multi-page & single-page audits outside web request
-- timeouts, with atomic claiming (FOR UPDATE SKIP LOCKED), heartbeat leases,
-- stale-job recovery, retries with backoff, and live progress reporting.
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── 1. Extend `audits` with lifecycle & multi-page columns ──────────────────
alter table public.audits
  add column if not exists status text not null default 'completed'
    check (status in ('queued', 'running', 'completed', 'failed', 'cancelled')),
  add column if not exists page_limit integer not null default 1,
  add column if not exists pages_discovered integer not null default 1,
  add column if not exists pages_crawled integer not null default 1,
  add column if not exists evidence_graph jsonb,
  add column if not exists site_health_score numeric,
  add column if not exists engine_version text,
  add column if not exists rule_version text;

-- Allow queued placeholder rows before scores/payloads are computed
alter table public.audits
  alter column score_overall drop not null,
  alter column score_performance drop not null,
  alter column score_trust drop not null,
  alter column score_clarity drop not null,
  alter column score_conversion drop not null,
  alter column scores drop not null,
  alter column scraped_data drop not null,
  alter column pagespeed_data drop not null,
  alter column ai_report drop not null;

-- ─── 2. Jobs table ───────────────────────────────────────────────────────────
create table if not exists public.jobs (
  id                uuid primary key default gen_random_uuid(),
  audit_id          uuid references public.audits(id) on delete cascade,
  kind              text not null default 'audit'
                      check (kind in ('audit', 'recrawl', 'verify_fix')),
  payload           jsonb not null default '{}'::jsonb,
  state             text not null default 'queued'
                      check (state in ('queued', 'running', 'completed', 'failed', 'cancelled')),
  attempts          integer not null default 0,
  max_attempts      integer not null default 3,
  worker_id         text,
  heartbeat_at      timestamptz,
  progress_stage    text not null default 'queued',
  progress_message  text not null default 'Queued for analysis',
  progress_current  integer not null default 0,
  progress_total    integer not null default 1,
  last_error        text,
  run_after         timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists jobs_claim_idx
  on public.jobs (state, run_after, created_at);
create index if not exists jobs_audit_id_idx
  on public.jobs (audit_id);
create index if not exists jobs_stale_running_idx
  on public.jobs (state, heartbeat_at)
  where state = 'running';

alter table public.jobs enable row level security;

drop policy if exists "Service role can manage jobs" on public.jobs;
create policy "Service role can manage jobs"
  on public.jobs
  for all
  to service_role
  using (true)
  with check (true);

-- ─── 3. Atomic claim RPC (race-free + stale-worker recovery) ─────────────────
create or replace function public.claim_next_job(
  p_worker_id text,
  p_stale_seconds integer default 120
)
returns setof public.jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.jobs;
begin
  -- First, mark permanently exhausted stale jobs as failed.
  update public.jobs
     set state = 'failed',
         last_error = coalesce(last_error, 'Worker heartbeat expired after max attempts'),
         worker_id = null,
         updated_at = now()
   where state = 'running'
     and heartbeat_at < now() - make_interval(secs => p_stale_seconds)
     and attempts >= max_attempts;

  -- Atomically claim either the oldest due queued job OR a stale running job
  -- that still has remaining attempts.
  select *
    into v_job
    from public.jobs
   where (
           state = 'queued'
           and run_after <= now()
           and attempts < max_attempts
         )
      or (
           state = 'running'
           and heartbeat_at < now() - make_interval(secs => p_stale_seconds)
           and attempts < max_attempts
         )
   order by created_at asc
   for update skip locked
   limit 1;

  if not found then
    return;
  end if;

  update public.jobs
     set state = 'running',
         attempts = v_job.attempts + 1,
         worker_id = p_worker_id,
         heartbeat_at = now(),
         progress_stage = 'validating',
         progress_message = 'Starting audit worker',
         updated_at = now()
   where id = v_job.id
  returning * into v_job;

  return next v_job;
end;
$$;

-- ─── 4. Complete job RPC ─────────────────────────────────────────────────────
create or replace function public.complete_job(
  p_job_id uuid,
  p_worker_id text
)
returns void
language sql
security definer
set search_path = public
as $$
  update public.jobs
     set state = 'completed',
         progress_stage = 'done',
         progress_message = 'Audit complete',
         progress_current = progress_total,
         worker_id = p_worker_id,
         heartbeat_at = now(),
         updated_at = now()
   where id = p_job_id
     and worker_id = p_worker_id;
$$;

-- ─── 5. Fail / retry job RPC ─────────────────────────────────────────────────
create or replace function public.fail_job(
  p_job_id uuid,
  p_worker_id text,
  p_error text,
  p_retry_delay_seconds integer default 30
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.jobs;
  v_new_state text;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return 'not_found';
  end if;

  if v_job.worker_id is not null and v_job.worker_id <> p_worker_id then
    return 'lost_lease';
  end if;

  if v_job.attempts < v_job.max_attempts then
    v_new_state := 'queued';
    update public.jobs
       set state = 'queued',
           worker_id = null,
           last_error = left(coalesce(p_error, 'Unknown error'), 500),
           run_after = now() + make_interval(secs => greatest(0, p_retry_delay_seconds)),
           progress_stage = 'queued',
           progress_message = 'Retrying after transient failure',
           updated_at = now()
     where id = p_job_id;
  else
    v_new_state := 'failed';
    update public.jobs
       set state = 'failed',
           worker_id = null,
           last_error = left(coalesce(p_error, 'Unknown error'), 500),
           progress_stage = 'failed',
           progress_message = 'Audit failed',
           updated_at = now()
     where id = p_job_id;
  end if;

  return v_new_state;
end;
$$;
