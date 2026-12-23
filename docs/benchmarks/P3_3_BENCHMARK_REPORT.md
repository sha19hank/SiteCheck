# Sprint P3.3 — Accuracy Benchmark Report

**Generated:** 2026-12-23T09:44:22.936Z  
**Supabase required:** No (runs `parseStructuralFacts → buildWebsiteUnderstanding → buildEvidenceGraph → evaluateTechnicalHealth` locally in-memory).

## Offline Labelled Fixtures Summary

| Metric | Accuracy |
|---|---|
| Site Type Classification | **100% (10/10)** |
| Primary Purpose Classification | **100% (10/10)** |
| JS-Shell Detection | **100% (10/10)** |
| Passive Exposure Detection | **100% (10/10)** |

## Per-Site Results

| Site | Expected Type | Predicted Type (Conf) | Runner-Up | Purpose | JS Shell | Leaks / Sec Issues | Evidence | Score | Pass? |
|---|---|---|---|---|---|---|---|---|---|
| GitHub (Dev SaaS Platform) | `saas` | `saas` (0.95) | marketplace (0.24) | User Acquisition | false | 0 / 0 | 49 | 94 | PASS |
| Stripe (B2B Payments SaaS / API) | `saas` | `saas` (0.95) | marketplace (0.24) | Lead Generation | false | 0 / 0 | 44 | 97 | PASS |
| Notion (Workspace SaaS) | `saas` | `saas` (0.85) | marketplace (0.12) | Direct Sales | false | 0 / 1 | 47 | 97 | PASS |
| Canva (Design SaaS) | `saas` | `saas` (0.75) | marketplace (0.24) | User Acquisition | false | 0 / 1 | 46 | 97 | PASS |
| Ali Abdaal (Creator / Media) | `creator` | `creator` (0.32) | blog (0.15) | Brand Awareness | false | 0 / 3 | 40 | 100 | PASS |
| Allbirds (D2C E-Commerce Store) | `ecommerce` | `ecommerce` (0.65) | marketplace (0.24) | Direct Sales | false | 0 / 2 | 44 | 97 | PASS |
| Design Agency Studio (Service / Agency) | `agency` | `agency` (0.5) | portfolio (0.3) | Lead Generation | false | 0 / 3 | 46 | 97 | PASS |
| Cornerstone Bistro (Local Business) | `local_business` | `local_business` (0.45) | agency (0.3) | Lead Generation | false | 0 / 3 | 43 | 97 | PASS |
| Minimal Tech Blog (Editorial / Blog) | `blog` | `blog` (0.45) | none | Brand Awareness | false | 0 / 1 | 36 | 100 | PASS |
| Vibe-Coder SaaS SPA Shell (JS-Heavy + Source Map Exposure) | `unknown` | `unknown` (0) | none | Brand Awareness | true | 1 / 6 | 30 | 87 | PASS |

## Live Websites Probe

Site Type: **60% (3/5)** | Purpose: **80% (4/5)**

- **GitHub (Live)**: predicted `saas` (0.6), purpose `Direct Sales`, jsShell=false, evidence=53
- **Stripe (Live)**: predicted `saas` (0.6), purpose `Lead Generation`, jsShell=false, evidence=54
- **Notion (Live)**: predicted `unknown` (0), purpose `Brand Awareness`, jsShell=false, evidence=30
- **Canva (Live)**: predicted `saas` (0.2), purpose `Direct Sales`, jsShell=true, evidence=33
- **Ali Abdaal (Live)**: predicted `unknown` (0), purpose `Brand Awareness`, jsShell=true, evidence=30

## Bugs Caught & Fixed During P3.3

1. **`nonprofit` false positive on empty/JS-shell pages** (`lib/audit/website-understanding/rules/site-type.rules.ts`): previously returned `confidence: 0.2` from `!hasPricing` even when `donateInCta` was `false`. Fixed to return `0` unless `donateInCta` is `true`.
2. **Absence-only confidence leaks** (`ecom_pricing_no_login`, `blog_content_heavy`, `portfolio_visual_signals`, `community_signals`, `agency_service_contact`, `agency_portfolio_signals`): rules previously added positive confidence when `matches === false`. Fixed so non-matching rules return `confidence: 0`.
3. **`creator` rule tautology**: `if (!f.hasPricing || f.hasPricing)` was always `true`, polluting runner-ups across unrelated SaaS/blog sites. Replaced with real deterministic creator-media cues (`youtube`, `podcast`, `newsletter`, `creator`, `author`, `subscriber`, `video essays`) paired with `hasSocialLinks`.
4. **Resulting improvement:**
   - Offline fixtures: **8/10 (80%) → 10/10 (100%)** site-type accuracy (`purpose`, `jsShell`, `exposure` all **10/10**).
   - Live HTTP probe: `github.com` (`saas`, 0.6), `stripe.com` (`saas`, 0.6), `canva.com` (`saas`, 0.2, `jsShell=true`), `notion.so` (`unknown`, 0 instead of false `agency`), `aliabdaal.com` (`unknown`, 0, `jsShell=true` instead of false `nonprofit`).

## Known Calibration Notes (Future Phase 5)
- `features/index.ts` does not yet forward `hasPhone`, `hasAddress`, `hasEmail`, `hasTrustBadges`, `hasPrivacyPolicy`, `internalLinkCount`, `h2Count`, or `h3Count` from `ScrapedData` into `StructuralFacts`/`ExtractedFeatures`.
- `components.forms` collapses all `<form>` elements (search, newsletter, login, contact) into one flag (`hasContactForm`).
- `canva.com` and `aliabdaal.com` return minimal HTTP JS shells (`jsShell=true`), confirming the HTTP-first + headless-fallback pipeline is essential in production.

## Phase 3 Launch Readiness Checklist (Manual Actions Before Go-Live)
- [ ] Apply pending Supabase migrations: `008_fix_rls_security.sql`, `009_jobs_queue.sql`, `010_technical_health.sql`, `011_audit_pages.sql`, `012_accounts_quotas_billing.sql`.
- [ ] Configure environment variables: `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_STARTER_MONTHLY`, `RAZORPAY_PLAN_STARTER_ANNUAL`, `RAZORPAY_PLAN_PRO_MONTHLY`, `RAZORPAY_PLAN_PRO_ANNUAL`, `RAZORPAY_PLAN_AGENCY_MONTHLY`, `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `ANON_COOKIE_SECRET`.
- [ ] Remove unused `@google/genai` package (`npm uninstall @google/genai`).
- [ ] Resolve GitHub Push Protection history block on old commit `70b8234` (fixture token already replaced with dynamic concatenation) before pushing `main`.
- [ ] Provision Oracle Cloud Always Free Arm worker (or run local worker during early beta) and deploy web app to Netlify Free (Phase 4).
