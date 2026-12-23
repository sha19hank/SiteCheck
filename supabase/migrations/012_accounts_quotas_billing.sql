-- ─────────────────────────────────────────────────────────────────────────────
-- SiteCheck — 012 Accounts, 1+3 Lifetime Quota Ledger & Subscriptions (P3.1/P3.2)
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Upgrade user_profiles.plan to v3.1 tiers (keep report_unlock for legacy)
alter table public.user_profiles
  drop constraint if exists user_profiles_plan_check;

alter table public.user_profiles
  add constraint user_profiles_plan_check
    check (plan in ('free', 'starter', 'pro', 'agency', 'report_unlock'));

alter table public.user_profiles
  add column if not exists lifetime_free_used integer not null default 0,
  add column if not exists email_verified_at timestamptz;

-- 2. Track anonymous visitor token hash on audits for signup claiming
alter table public.audits
  add column if not exists anon_token_hash text;

create index if not exists audits_anon_token_idx on public.audits (anon_token_hash)
  where anon_token_hash is not null;

-- 3. Report access grants (explicit entitlement record)
create table if not exists public.report_access (
  user_id     uuid not null references public.user_profiles(id) on delete cascade,
  audit_id    uuid not null references public.audits(id) on delete cascade,
  source      text not null check (source in ('free', 'single', 'plan')),
  created_at  timestamptz not null default now(),
  primary key (user_id, audit_id)
);

alter table public.report_access enable row level security;

drop policy if exists "Service role can manage report_access" on public.report_access;
create policy "Service role can manage report_access"
  on public.report_access for all to service_role using (true) with check (true);

drop policy if exists "Users can view own report_access" on public.report_access;
create policy "Users can view own report_access"
  on public.report_access for select using (auth.uid() = user_id);

-- 4. Subscriptions (Starter / Pro / Agency)
create table if not exists public.subscriptions (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null references public.user_profiles(id) on delete cascade,
  plan                     text not null check (plan in ('starter', 'pro', 'agency')),
  interval                 text not null check (interval in ('monthly', 'annual')),
  status                   text not null check (status in ('created', 'authenticated', 'active', 'pending', 'halted', 'cancelled', 'completed', 'expired')),
  gateway                  text not null default 'razorpay',
  gateway_subscription_id  text unique,
  gateway_customer_id      text,
  current_period_start     timestamptz,
  current_period_end       timestamptz,
  cancel_at_period_end     boolean not null default false,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create index if not exists subscriptions_user_idx on public.subscriptions (user_id, status);

alter table public.subscriptions enable row level security;

drop policy if exists "Service role can manage subscriptions" on public.subscriptions;
create policy "Service role can manage subscriptions"
  on public.subscriptions for all to service_role using (true) with check (true);

drop policy if exists "Users can view own subscriptions" on public.subscriptions;
create policy "Users can view own subscriptions"
  on public.subscriptions for select using (auth.uid() = user_id);

-- 5. Expand payments table for multi-currency & subscription linkage
alter table public.payments
  drop constraint if exists payments_plan_check,
  drop constraint if exists payments_status_check;

alter table public.payments
  add column if not exists currency text not null default 'INR',
  add column if not exists subscription_id uuid references public.subscriptions(id) on delete set null;

alter table public.payments
  add constraint payments_plan_check
    check (plan in ('free', 'single', 'starter', 'pro', 'agency', 'report_unlock', 'pro_legacy')),
  add constraint payments_status_check
    check (status in ('pending', 'paid', 'failed', 'refunded'));

-- 6. Usage Ledger (parallel-safe credit reserve / commit / release)
create table if not exists public.usage_ledger (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid references public.user_profiles(id) on delete cascade,
  anon_token_hash text,
  audit_id        uuid references public.audits(id) on delete set null,
  audits_delta    integer not null default -1,
  pages_delta     integer not null default 0,
  status          text not null default 'reserved'
                    check (status in ('reserved', 'committed', 'released')),
  reason          text not null,
  period_key      text not null, -- 'lifetime' for free tier, 'YYYY-MM' for subscriptions
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists usage_ledger_user_period_idx
  on public.usage_ledger (user_id, period_key, status);
create index if not exists usage_ledger_anon_idx
  on public.usage_ledger (anon_token_hash, status)
  where anon_token_hash is not null;

alter table public.usage_ledger enable row level security;

drop policy if exists "Service role can manage usage_ledger" on public.usage_ledger;
create policy "Service role can manage usage_ledger"
  on public.usage_ledger for all to service_role using (true) with check (true);

drop policy if exists "Users can view own usage_ledger" on public.usage_ledger;
create policy "Users can view own usage_ledger"
  on public.usage_ledger for select using (auth.uid() = user_id);

-- 7. Atomic credit reservation RPC (prevents parallel double-spend)
create or replace function public.reserve_audit_credit(
  p_user_id uuid,
  p_anon_token_hash text,
  p_audit_id uuid,
  p_limit integer,
  p_period_key text,
  p_reason text default 'audit_scan'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lock_key bigint;
  v_used integer;
  v_ledger_id uuid;
begin
  -- Serialize concurrent requests for the same actor
  v_lock_key := hashtext(coalesce(p_user_id::text, p_anon_token_hash, 'anon'));
  perform pg_advisory_xact_lock(v_lock_key);

  if p_user_id is not null then
    select count(*) into v_used
      from public.usage_ledger
     where user_id = p_user_id
       and period_key = p_period_key
       and status in ('reserved', 'committed')
       and audits_delta < 0;
  else
    select count(*) into v_used
      from public.usage_ledger
     where anon_token_hash = p_anon_token_hash
       and status in ('reserved', 'committed')
       and audits_delta < 0;
  end if;

  if v_used >= p_limit then
    return null; -- Quota exhausted
  end if;

  insert into public.usage_ledger (
    user_id, anon_token_hash, audit_id, audits_delta, status, reason, period_key
  ) values (
    p_user_id, p_anon_token_hash, p_audit_id, -1, 'reserved', p_reason, p_period_key
  )
  returning id into v_ledger_id;

  return v_ledger_id;
end;
$$;

-- 8. Release / commit helpers
create or replace function public.release_audit_credit(p_ledger_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.usage_ledger
     set status = 'released',
         updated_at = now()
   where id = p_ledger_id
     and status = 'reserved';
$$;

create or replace function public.commit_audit_credit(p_ledger_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.usage_ledger
     set status = 'committed',
         updated_at = now()
   where id = p_ledger_id
     and status = 'reserved';
$$;

-- 9. Attach anonymous report(s) to account at signup (preserves 1 anon + 3 signup)
create or replace function public.claim_anonymous_audits(
  p_user_id uuid,
  p_anon_token_hash text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claimed integer;
begin
  update public.audits
     set user_id = p_user_id
   where anon_token_hash = p_anon_token_hash
     and user_id is null;
  get diagnostics v_claimed = row_count;

  -- Keep anonymous audit ledger separate so user still receives full 3 signup audits!
  return v_claimed;
end;
$$;
