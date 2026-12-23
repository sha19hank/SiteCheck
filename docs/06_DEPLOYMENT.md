# Local Setup & Future Zero-Budget Deployment (v3.1)

> Current status: **Local development only (not yet deployed).**

## 1. Local Environment
1. `cd sitecheck && npm install`
2. Copy `.env.example` to `.env.local` and set:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `PAGESPEED_API_KEY` *(free Google Cloud key; optional for CrUX + higher PSI quota)*
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`, **`RAZORPAY_WEBHOOK_SECRET`** *(required before live payments)*
   - `RESEND_API_KEY`, `FROM_EMAIL` *(optional during local dev)*
   - `NEXT_PUBLIC_APP_URL` *(e.g., `http://127.0.0.1:3000` locally)*
   - **No LLM API key required** (zero LLM calls).
3. Run Supabase migrations in order: `001` through `009` (especially **`008_fix_rls_security.sql`** and **`009_jobs_queue.sql`**).
4. Start web app: `npm run dev`
5. Start background worker (in a second terminal): `npm run worker`

## 2. Target Zero-Budget Deployment (Later — Phase 4)
See [MASTER_PLAN_V3.md](./MASTER_PLAN_V3.md) for current limits & upgrade triggers.
- **Web App:** Netlify Free (or portable Node host — avoid Vercel Hobby for commercial use).
- **Worker / Crawler / Browser:** Oracle Cloud Always Free Arm instance (2 OCPU, 12 GB RAM), falling back to laptop worker during beta.
- **Database & Auth:** Supabase Free (500 MB DB, compact storage + retention policy + nightly backup to worker disk).
- **Payments:** Razorpay (`Starter / Pro / Agency` subscriptions + webhooks with `RAZORPAY_WEBHOOK_SECRET`).
- **Bot Protection:** Cloudflare Turnstile (free).
