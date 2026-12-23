# Core Product Vision (v3.1)

See [MASTER_PLAN_V3.md](./MASTER_PLAN_V3.md) for the full canonical plan.

## What SiteCheck IS
SiteCheck is an **evidence-backed, multi-page website audit and improvement platform**.

It combines **two lenses** into one prioritized report:
1. **Technical & Public Exposure Health** — fast, crawlable, accessible, SEO-sound, secure headers/TLS, and free of accidental public exposure mistakes (e.g., redacted secret patterns in client JS bundles, public `.js.map` source maps, missing security headers). Works for every site type.
2. **Experience** — purpose-aware evaluation of clarity, navigation, trust progression, CTA flow, and conversion friction.

## First Target Segment
**Indie SaaS founders and vibe-coders** — builders who ship quickly (often with React/Next.js/AI-assisted code) and benefit immediately from catching generic UX, client-rendered shells, broken flows, performance bottlenecks, and accidental public data/key exposure.

## What SiteCheck Is NOT
- Not a thin LLM wrapper (`scrape → prompt LLM → display`).
- Not a backlink/keyword ranking database (no paid data APIs).
- Not a penetration test or active security scanner (exposure checks are strictly passive & read-only).
- Not a generic business consultant inventing context or fake revenue estimates.

## Core Principles
1. **Deterministic core, zero LLM calls** in the audit pipeline.
2. **Evidence before judgement** — separate observations, derivations, unknowns, and confirmed absences.
3. **Never fabricate data** — failed measurements stay `unknown`/`unavailable`, never fake defaults.
4. **Coverage ≠ Confidence** — low crawl coverage never yields a confident absence claim.
5. **Traceability** — finding → rule ID/version → evidence → source page.
6. **Honest passive security checks** — redact secret matches immediately; never store raw keys.
7. **Server-side entitlements** — locked data never leaves the server.
8. **Zero-budget discipline** — no paid service before revenue.
