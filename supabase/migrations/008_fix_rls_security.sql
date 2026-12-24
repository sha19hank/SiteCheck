-- ─────────────────────────────────────────────────────────────────────────────
-- SiteCheck — 008 Security & RLS Hardening (P0.2)
--
-- Fixes critical RLS bugs from 001_initial_schema.sql where policies omitted
-- `TO service_role`, accidentally granting anon/authenticated full write access
-- to audits, payments, and email_leads.
-- Also prevents authenticated users from updating their own plan/quota fields,
-- and adds webhook_events idempotency tracking.
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── 1. Lock down `audits` policies ──────────────────────────────────────────
drop policy if exists "Public audits are readable by all" on public.audits;
drop policy if exists "Service role can insert" on public.audits;
drop policy if exists "Service role can update" on public.audits;

-- Only service_role (server API routes) can insert/update/read full rows.
-- Public share links are served via /api/audit/[id] which strips locked data.
create policy "Service role can manage audits"
  on public.audits
  for all
  to service_role
  using (true)
  with check (true);

-- Authenticated users can still read their OWN audits (dashboard summary).
-- (Existing policy "Users can read own audits" remains.)

-- ─── 2. Lock down `payments` policies ────────────────────────────────────────
drop policy if exists "Service role can manage payments" on public.payments;

create policy "Service role can manage payments"
  on public.payments
  for all
  to service_role
  using (true)
  with check (true);

-- Prevent duplicate provider payment/order IDs
create unique index if not exists payments_provider_id_uidx
  on public.payments(provider, provider_id);

-- ─── 3. Lock down `email_leads` policies ─────────────────────────────────────
drop policy if exists "Service role can manage leads" on public.email_leads;

create policy "Service role can manage leads"
  on public.email_leads
  for all
  to service_role
  using (true)
  with check (true);

-- ─── 4. Prevent users from self-upgrading `user_profiles.plan` ───────────────
drop policy if exists "Users can update own profile" on public.user_profiles;

create policy "Service role can manage profiles"
  on public.user_profiles
  for all
  to service_role
  using (true)
  with check (true);

-- ─── 5. Webhook idempotency table ────────────────────────────────────────────
create table if not exists public.webhook_events (
  event_id    text primary key,
  event_type  text not null,
  received_at timestamptz not null default now()
);

alter table public.webhook_events enable row level security;

drop policy if exists "Service role can manage webhook_events" on public.webhook_events;
create policy "Service role can manage webhook_events"
  on public.webhook_events
  for all
  to service_role
  using (true)
  with check (true);

-- ─── 6. Fix UNRESTRICTED `recent_audits` view (enforce caller RLS) ───────────
alter view if exists public.recent_audits set (security_invoker = true);
