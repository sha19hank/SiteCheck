# SiteCheck: Master Product and Engineering Plan, v3.1 (Repo-Aligned)

**Updated:** 23 December 2026  
**Supersedes:** v1.0, v2.0, and v3.0 (original draft)  
**Status:** Canonical working plan inside the repository — aligned with actual codebase audit (Sprint P0.1) and founder decisions.

## Zero-Budget Rule
Nothing in this plan may require payment before SiteCheck earns money. No paid APIs, no paid hosting, no LLM calls. Gateway fees are allowed only because they come out of a sale.

---

## 1. Locked Founder Decisions (23 Dec 2026)

| Decision | Final Answer |
|---|---|
| **First target customer** | **Indie SaaS founders & vibe-coders** (AI-coded sites often ship generic UX, JS shells, and accidental public exposure bugs) |
| **Passive security / vibe-coder checks** | **Include passive, read-only public exposure checks** (secret patterns in client HTML/JS bundles, source maps, security headers, mixed content, cookie flags, CORS misconfig). **Never** perform active exploitation, fuzzing, or unauthorized access attempts. Always label as *basic passive configuration & public exposure checks*, never a penetration test or security audit. |
| **Scan scope & launch gate** | **Multi-page** crawler. We will **build the full multi-page finished product before going live** (no public deployment yet). |
| **Free access quota** | **1 anonymous audit + 3 signup audits (lifetime cap = 4 total)** — changed from v3's 7 signup audits. One page, 3 free sections. |
| **Subscription tiers & PDF** | Follow v3 tiers (**Starter / Pro / Agency**, scrapping old `report_unlock`/`pro` scheme). **PDF download included on ALL subscription tiers** (Starter, Pro, Agency; white-label on Agency). |
| **Single report (₹299 / $5)** | Optional one-time unlock option kept in schema; PDF default TBD (focus is subscription value with multi-page). |
| **After cancellation** | Previously unlocked reports stay readable (summaries & fixes), but user cannot run new paid audits. |
| **LLM policy** | **ALL LLM calls removed** (zero Gemini, zero Claude). 100% deterministic core and template copy. |
| **Scraper strategy** | **HTTP-first (Cheerio) + headless browser (Playwright/Puppeteer) only for JS-shell pages.** |
| **Legacy `consultant-engine`** | Legacy engine stays only as thin compatibility shim for V2 UI until replaced by the new Check Registry + Experience/Recommendation engines. **Zero Gemini calls, zero fabricated revenue estimates.** |
| **Hosting & worker** | **Local development first** (laptop worker). Oracle Cloud Always Free Arm server added later when needed for deployment; Netlify Free (or portable Node host) for web app. |
| **Validation** | Test against **real famous websites across distinct categories** and measure classification & check accuracy against labelled fixtures. |
| **Workspace layout** | Work strictly inside `sitecheck/` (git root). Do not touch outer `sitecheck-v1/` wrapper. |

---

## 2. Actual Repository Baseline (Verified in P0.1)

Things that **differed** from v3.0 assumptions:
1. **Scraper** (`lib/audit/scraper.ts`) already used `puppeteer-core` + `@sparticuz/chromium-min` (not Cheerio-only). Now transitioning to HTTP-first + JS-shell fallback.
2. **LLM SDK** was **Google Gemini (`@google/genai`, `gemini-2.5-flash`)**, NOT Anthropic Claude Haiku. Found in 4 files:
   - `lib/audit/ai-report.ts`
   - `lib/audit/growth-engine/index.ts`
   - `lib/audit/consultant-engine/index.ts`
   - `lib/audit/website-understanding/index.legacy.ts`
   - Copy in `app/privacy/page.tsx`, `app/page.tsx`, and `docs/06_DEPLOYMENT.md` incorrectly said "Claude AI".
3. **PageSpeed** (`lib/audit/pagespeed.ts`) fetched **mobile performance only** and returned fabricated fallback numbers on error.
4. **Hardcoded passes** existed in `scorer.ts` (`trust_ssl`), `website-understanding/analyzers/technical.ts` (`hasViewport: true`), and `evidence-engine/builders/technical.ts` (`viewport.present`).
5. **Evidence Graph** (`lib/audit/evidence-engine/`) was built but **not saved to Supabase** and **not consumed** by `consultant-engine`.
6. **PDF**: `lib/pdf/generator.ts` (`@react-pdf/renderer`) already exists alongside Puppeteer-based `app/api/pdf/[id]/route.ts`.
7. **Critical security holes fixed in P0.2**: SSRF regex bypass, unpaid paywall leakage in `POST/GET /api/audit`, unauthenticated PDF route with host-header SSRF, Razorpay `PUT` order-to-audit mismatch + missing `timingSafeEqual` + wrong webhook secret env var, and Supabase RLS policies missing `TO service_role` + user ability to self-upgrade `user_profiles.plan`.

---

## 3. Two Lenses, One Report

| Lens | Question | Nature |
|---|---|---|
| **Technical & Exposure Health** | Is the site fast, crawlable, accessible, SEO-sound, well-formed, and free of obvious public exposure mistakes? | Measured facts, deterministic rules. Works for **all** site types. |
| **Experience** | Does the site help its intended visitor understand, trust, and act? | Purpose-aware interpretation (SaaS / vibe-coder landing pages first). |

### Check Registry (~60+ checks, versioned)
Each check: `id, category, level (error | warning | notice), scope (page | site), evidence needed, threshold, why it matters, how to fix, how to verify`.

Categories:
- **Crawlability** (4xx/5xx, redirect loops/chains, robots.txt, sitemap, canonicals, noindex, depth > 3)
- **Internal linking** (broken internal/external links, empty anchor text, single inbound link, redirect links)
- **On-page SEO** (title, duplicates, meta description, H1/headings, alt text, structured data, Open Graph, canonical, lang, viewport)
- **Content** (thin page, near-duplicate pages, readability)
- **HTTPS, security basics & passive vibe-coder exposure checks**
  - HTTPS, cert expiry, mixed content, HSTS, CSP, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`
  - **Passive client-side secret/config leak scan** (regex detection of exposed private keys/tokens like `sk_live_`, `sk-ant-`, `ghp_`, `AKIA`, `SUPABASE_SERVICE_ROLE` / `service_role` JWTs, private PEM headers — **redact values immediately, NEVER store secrets!**)
  - Public source map exposure (`.js.map` referenced/served)
  - Permissive CORS headers on public HTML/API metadata
  - Cookie flags (`Secure`, `HttpOnly`, `SameSite`)
- **Performance** (PSI mobile + desktop on home + up to 4 key pages; CrUX real-user LCP/INP/CLS; TTFB, HTML size, compression, caching)
- **International** (conflicting hreflang)
- **Email trust** (SPF, DMARC)
- **AI search** (robots.txt AI crawler rules, `llms.txt` informational)

**Site Health Score formula:**
- Per check: `pass ratio = passing pages ÷ evaluated pages` (site check = 0 or 1).
- `score = 100 × Σ(weight × pass ratio) ÷ Σ(weight)` — weights: error=5, warning=2, notice=0.
- Unknown checks are excluded (never counted as fails). No score shown when <50% of weighted checks are evaluated.

---

## 4. Target Pipeline

```text
Web App (Next.js 15): sign-in, quota + SSRF check, enqueue job, render filtered report
        ↓ job row in Postgres (Supabase)
Worker (local laptop now → Oracle Cloud Arm later): claim job
  → Crawler (HTTP-first Cheerio, Playwright only for JS shells; robots.txt, rate limit, SSRF guard on EVERY hop)
  → Site collectors (robots, sitemap, TLS, headers, DNS, passive JS exposure scan)
  → PageSpeed Insights + CrUX on key pages (home + up to 4 key pages)
  → Structural Parser → Website Understanding → Evidence Engine
  → Check Evaluators (page checks + site-wide checks + Experience later)
  → Findings → Recommendations → Report Composer → Postgres
        ↓
Web App: server-side entitlement filter → UI / share link
Worker / @react-pdf/renderer: PDF & CSV export, scheduled re-crawls, alert emails
```

---

## 5. Free & Paid Plans (INR / USD)

| Feature | Free (Anon) | Free (Signed Up) | Starter | Pro | Agency |
|---|---|---|---|---|---|
| Price (India) | ₹0 | ₹0 | ₹499/mo (₹4,990/yr) | ₹1,499/mo (₹14,990/yr) | ₹3,499/mo (₹34,990/yr pass) |
| Price (Global) | $0 | $0 | $9/mo | $24/mo | $49/mo |
| Audits | **1 total** | **+3 lifetime (4 total)** | 10/month | 50/month | 300/month |
| Pages per crawl | 1 | 1 | 25 | 100 | 500 |
| Page allowance | 1 | 3 | 250/month | 2,000/month | 10,000/month |
| Report sections | 3 free | 3 free | Full | Full | Full |
| Compare crawls / verify fix | — | — | Yes | Yes | Yes |
| Scheduled re-crawl + alerts | — | — | Monthly (1 site) | Weekly (5 sites) | Weekly (20 sites) |
| **PDF download** | — | — | **Yes** | **Yes** | **Yes (white-label)** |
| CSV & share links | — | — | CSV/Share? TBD | Yes | Yes (unlimited downloads) |

---

## 6. Report Structure

**Free (3 sections):**
1. **Website Health Snapshot** — verdict, headline scores (Perf, A11y, SEO, Best Practices, Basic Security/Exposure, Trust, Clarity, Conversion, Overall), issue counts, scan coverage & limitations.
2. **Website in 60 Seconds** — inferred type, purpose, audience, main action, journey (with "Correct this guess" control).
3. **Top Opportunities** — 3 strongest findings with evidence and one-line fix direction.

**Paid:**
4. Score Breakdown
5. **Site Health** (all technical & passive exposure checks across crawled pages, affected URLs, fix & verify steps)
6. Evidence Ledger
7. Root Cause Analysis
8. Opportunity Prioritisation
9. Strategic Recommendations
10. Implementation Roadmap
11. Technical Appendix

---

## 7. Roadmap & Sprint Status

| Phase | Sprint | Scope | Status |
|---|---|---|---|
| **0** | P0.1 | Repository audit (read-only) | **DONE** |
| **0** | P0.2 | URL/SSRF guard, disable ALL LLM calls, fix fake fallbacks/hardcoded passes, close paywall/PDF/webhook/RLS holes, JS-shell detection, Vitest + fixtures | **IN PROGRESS** |
| **1** | P1.1 | Postgres job queue + local background worker (heartbeat, retries, progress) | Pending |
| **1** | P1.2 | Check registry (~60 rules incl. passive vibe-coder exposure checks), PSI mobile+desktop + CrUX, TLS/headers/DNS collectors, Finding contract, Site Health Score | Pending |
| **1** | P1.3 | Restructure report to 3 free sections + Site Health, server-side entitlement filter, honest empty states, HTTP-first + Playwright JS-shell fallback | Pending |
| **2** | P2.1 | Multi-page crawler (HTTP-first, Playwright fallback for JS shells, robots.txt, URL normalization, loop/trap caps, compact `audit_pages` storage) | Pending |
| **2** | P2.2 | Site-wide checks (duplicates, broken links, orphans, depth, redirect chains, canonicals, sitemap) | Pending |
| **2** | P2.3 | Comparison, verify-fix, scheduled re-crawls, alert emails | Pending |
| **2** | P2.4 | Full PDF export (`@react-pdf/renderer` for zero-cost/portable export) + CSV + white-label | Pending |
| **3** | P3.1 | Accounts, 1+3 lifetime quota ledger, Turnstile, disposable email blocking, parallel-safe credit reservation | Pending |
| **3** | P3.2 | Razorpay subscriptions (`Starter/Pro/Agency`) + idempotent webhooks + legal/pricing pages | Pending |
| **3** | P3.3 | Accuracy benchmark against real famous websites (SaaS, e-commerce, portfolio, blog, agency, local, JS-heavy) + launch readiness | Pending |
| **4** | P4.x | Deployment (Netlify Free / Oracle Cloud Always Free Arm worker) + user validation gate (30 site owners audited, 5 paid) | Pending |
| **5** | P5.x | Experience Intelligence (SaaS / vibe-coder landing pages first) + Knowledge profiles | Pending |
| **6** | P6.x | Consultant-grade deterministic Recommendations & Report Composer (retire legacy `consultant-engine`) | Pending |

*(Note: Multi-page crawling moved ahead of public paid launch per founder decision: "we will go live when the whole multipage thing is built.")*

---

## 8. Engineering Rules
- **Pure deterministic core.** Zero paid LLM calls.
- **No fabricated data.** Unknown stays `unknown`/`null`, never fake defaults or hardcoded passes.
- **Coverage ≠ Confidence.** Low coverage never produces a confident absence claim.
- **Server-side entitlements only.** Locked data never leaves the server for non-entitled requests.
- **SSRF protection on every hop.** Validate initial URL, every redirect, and subrequests/discovered links.
- **Never store raw secrets** discovered by passive exposure checks — only redacted signatures and locations.
- **Verify beyond `tsc --noEmit`**: Vitest unit/contract tests + fixture regression + browser checks.
