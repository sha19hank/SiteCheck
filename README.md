# SiteCheck

SiteCheck is an **evidence-backed, multi-page website audit and improvement platform** built for **indie SaaS founders and vibe-coders**.

It examines a website through **two lenses** — **Technical & Public Exposure Health** (measured facts) and **Experience** (purpose-aware UX interpretation) — and delivers one prioritized, traceable improvement plan with copy-paste fixes and coding-agent prompts.

> **Zero-LLM, Zero-Budget Core:** Every core engine runs deterministically in TypeScript with zero paid LLM API calls.

## Canonical Plan & Documentation

Start here: **[MASTER_PLAN_V3.md](./docs/MASTER_PLAN_V3.md)** (v3.1 — single source of truth).

| Doc | Purpose |
|---|---|
| [MASTER_PLAN_V3.md](./docs/MASTER_PLAN_V3.md) | Canonical product, business, report, and sprint plan (v3.1) |
| [01_CORE_PRODUCT_VISION.md](./docs/01_CORE_PRODUCT_VISION.md) | Two lenses, target users, core principles |
| [02_SYSTEM_ARCHITECTURE.md](./docs/02_SYSTEM_ARCHITECTURE.md) | Actual pipeline, job queue, worker, and security layers |
| [04_ENGINEERING_GUIDE.md](./docs/04_ENGINEERING_GUIDE.md) | Engineering rules, conventions, testing, and extension guide |
| [05_ROADMAP.md](./docs/05_ROADMAP.md) | Pointer to the canonical roadmap in `MASTER_PLAN_V3.md` |
| [06_DEPLOYMENT.md](./docs/06_DEPLOYMENT.md) | Local dev setup & future zero-budget deployment checklist |
| [07_STRUCTURAL_PARSER.md](./docs/07_STRUCTURAL_PARSER.md) | Sprint 2A — Structural Parser |
| [08_WEBSITE_UNDERSTANDING_ENGINE.md](./docs/08_WEBSITE_UNDERSTANDING_ENGINE.md) | Sprint 2B — Deterministic Website Understanding |
| [09_EVIDENCE_ENGINE.md](./docs/09_EVIDENCE_ENGINE.md) | Sprint 2C — Evidence Engine |

## Architecture Summary

- **Web App:** Next.js 15 App Router (server-side entitlement filtering, SSRF guards, rate limits)
- **Database & Auth:** Supabase PostgreSQL (RLS hardened in `008_fix_rls_security.sql`)
- **Background Worker:** Standalone Node worker (`worker/index.ts`) claiming jobs atomically from Postgres (`009_jobs_queue.sql`)
- **Collection:** HTTP-first (`safeFetch` + Cheerio) with headless browser fallback only for JS shells, plus PageSpeed Insights, CrUX, headers/TLS, DNS, robots/sitemap, and passive public exposure checks
- **Payments:** Razorpay (webhooks hardened with `timingSafeEqual` + idempotency table)
- **Email:** Resend

## Local Development

```bash
cd sitecheck
npm install
cp .env.example .env.local   # fill Supabase & optional PSI keys (no LLM key required)
npm test                     # runs unit tests with Node 22 built-in test runner
npx tsc --noEmit             # TypeScript verification
npm run dev                  # Next.js dev server
npm run worker               # standalone background job worker
```

Apply Supabase migrations `001` through `009` in order before testing live queue/persistence flows.
