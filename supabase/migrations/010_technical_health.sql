-- ─────────────────────────────────────────────────────────────────────────────
-- SiteCheck — 010 Technical Health Findings & Collectors Storage (Sprint P1.2)
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.audits
  add column if not exists technical_health jsonb,
  add column if not exists psi_rich jsonb,
  add column if not exists crux_data jsonb;

-- Compact normalized findings table for multi-page querying, diffs & verify-fix
create table if not exists public.findings (
  id              uuid primary key default gen_random_uuid(),
  audit_id        uuid not null references public.audits(id) on delete cascade,
  rule_id         text not null,
  rule_version    text not null,
  domain          text not null check (domain in ('technical', 'experience')),
  category        text not null,
  scope           text not null check (scope in ('page', 'site')),
  status          text not null check (status in ('pass', 'warn', 'fail', 'unknown')),
  level           text not null check (level in ('error', 'warning', 'notice')),
  title           text not null,
  observation     text not null,
  measured_value  jsonb,
  affected_urls   jsonb not null default '[]'::jsonb,
  pages_evaluated integer not null default 0,
  pages_affected  integer not null default 0,
  created_at      timestamptz not null default now()
);

create index if not exists findings_audit_id_idx on public.findings (audit_id);
create index if not exists findings_rule_id_idx on public.findings (audit_id, rule_id);

alter table public.findings enable row level security;

drop policy if exists "Service role can manage findings" on public.findings;
create policy "Service role can manage findings"
  on public.findings
  for all
  to service_role
  using (true)
  with check (true);
