# System Architecture (v3.1)

This document reflects the **actual** repository architecture as of Sprint P1.2.

## High-Level Data Flow

```text
Web App (Next.js 15)
  POST /api/audit (rate limit + assertSafeUrl SSRF check)
    ├─ sync mode (legacy compat until P1.3 UI switches to polling)
    └─ async=true → creates queued `audits` row + `jobs` row → returns 202
        ↓
Worker (worker/index.ts — laptop now, Oracle Cloud Arm later)
  WorkerLoop claims job atomically via `claim_next_job()` RPC
    → heartbeat lease + exponential backoff retry + crash recovery
    → Collectors:
        • HTTP-first safeFetch + Cheerio (headless Puppeteer only if JS shell)
        • Headers & TLS certificate check
        • DNS email trust (SPF / DMARC)
        • robots.txt (incl. AI crawlers), sitemap.xml, llms.txt
        • Passive public exposure scan (redacted secret patterns, .js.map, mixed content)
        • Google PageSpeed Insights (mobile + desktop, 4 categories) + CrUX
    → Deterministic Core:
        • Structural Parser (2A) → StructuralFacts
        • Website Understanding (2B) → WebsiteUnderstandingV2
        • Evidence Engine (2C) → EvidenceGraph
        • Technical Health Evaluator (P1.2) → Check Registry + Findings + Fix Prompts + Site Health Score
    → Persist compact results to Postgres (`audits`, `evidence_graph`, `findings`, `site_health_score`)
        ↓
Web App Read Path
  GET /api/jobs/[id]     → live progress polling
  GET /api/audit/[id]    → server-side entitlement filter (lib/security/entitlements.ts)
  GET /api/pdf/[id]      → 403 when unpaid; safe origin only
```

## Key Security Modules
- `lib/security/url-guard.ts` — blocks non-HTTP(S), non-standard ports, credentials, local/internal hostnames, private/reserved IPv4 & IPv6, numeric/hex IP tricks, DNS rebinding, and validates every redirect hop with timeout + 2 MB size cap.
- `lib/security/entitlements.ts` — server-side stripping of locked sections/insights + constant-time `safeCompareSignatures`.
- `lib/security/rate-limit.ts` — per-IP flood guard (backed by Postgres ledger in P3.1).
- `supabase/migrations/008_fix_rls_security.sql` — locks `audits`, `payments`, `email_leads`, `user_profiles`, and `webhook_events` to `service_role`.
- `supabase/migrations/009_jobs_queue.sql` — `jobs` table + race-free RPCs (`claim_next_job`, `complete_job`, `fail_job`).

## Zero-LLM Policy
No runtime file in `app/` or `lib/` calls any LLM API. `lib/audit/ai-report.ts`, `growth-engine`, and `consultant-engine` operate deterministically as temporary compatibility shims until replaced by the new Experience & Fix Playbook engines.
