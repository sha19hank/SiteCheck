-- ─────────────────────────────────────────────────────────────────────────────
-- SiteCheck — 011 Sites & Compact Multi-Page Storage (Sprint P2.1)
--
-- Stores compact per-page structural facts (~1–3 KB/page, NO raw HTML) so
-- Supabase Free (500 MB) holds tens of thousands of crawled page records.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.sites (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid references public.user_profiles(id) on delete cascade,
  domain            text not null,
  seed_url          text not null,
  schedule          text not null default 'none'
                      check (schedule in ('none', 'monthly', 'weekly')),
  last_audited_at   timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists sites_user_domain_idx on public.sites (user_id, domain);

alter table public.sites enable row level security;

drop policy if exists "Service role can manage sites" on public.sites;
create policy "Service role can manage sites"
  on public.sites
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists "Users can view own sites" on public.sites;
create policy "Users can view own sites"
  on public.sites
  for select
  using (auth.uid() = user_id);

alter table public.audits
  add column if not exists site_id uuid references public.sites(id) on delete set null;

-- Compact per-page records (no raw HTML, no screenshots)
create table if not exists public.audit_pages (
  id                    uuid primary key default gen_random_uuid(),
  audit_id              uuid not null references public.audits(id) on delete cascade,
  url                   text not null,
  final_url             text not null,
  status                integer,
  depth                 integer not null default 0,
  source                text not null default 'link'
                          check (source in ('seed', 'nav', 'sitemap', 'link')),
  rendered_with_browser boolean not null default false,
  is_js_shell           boolean not null default false,
  redirect_count        integer not null default 0,
  ttfb_ms               integer,
  html_size_bytes       integer not null default 0,
  content_fingerprint   text,
  facts                 jsonb not null default '{}'::jsonb,
  error                 text,
  created_at            timestamptz not null default now()
);

create index if not exists audit_pages_audit_id_idx on public.audit_pages (audit_id);
create index if not exists audit_pages_audit_status_idx on public.audit_pages (audit_id, status);
create unique index if not exists audit_pages_audit_url_uidx on public.audit_pages (audit_id, url);

alter table public.audit_pages enable row level security;

drop policy if exists "Service role can manage audit_pages" on public.audit_pages;
create policy "Service role can manage audit_pages"
  on public.audit_pages
  for all
  to service_role
  using (true)
  with check (true);
