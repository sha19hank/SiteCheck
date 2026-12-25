import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "How SiteCheck Scores Your Website | Methodology",
  description:
    "Learn how SiteCheck measures Technical Health, Passive Exposure, and Experience scores — deterministically, transparently, and without guessing.",
};

export default function MethodologyPage() {
  return (
    <div className="min-h-screen bg-slate-50/50 py-14 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-10">
        <div className="space-y-3">
          <Link href="/" className="text-xs font-medium text-brand-700 hover:underline underline-offset-4">
            ← Back to SiteCheck
          </Link>
          <p className="text-xs font-bold uppercase tracking-widest text-brand-600">
            Scoring Methodology
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            How Your SiteCheck Score Works
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            SiteCheck uses deterministic checks — not guesswork or AI opinions — so you get repeatable results every time you ship a fix and re-audit.
          </p>
        </div>

        <section className="card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Two Independent Lenses</h2>
          <div className="grid sm:grid-cols-2 gap-4 text-sm text-slate-600 leading-relaxed">
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
              <p className="font-bold text-slate-900">1. Site Health (Technical & Exposure)</p>
              <p>
                Measures whether your site is fast, crawlable, accessible, properly configured for search and link previews, and free of common passive public exposure mistakes.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
              <p className="font-bold text-slate-900">2. Experience (Clarity, Trust & Conversion)</p>
              <p>
                Evaluates whether first-time visitors can immediately understand what you offer, verify legitimacy (privacy, contact, proof), navigate comfortably, and take the main action — tailored to your type of website.
              </p>
            </div>
          </div>
          <p className="text-xs text-slate-500">
            Keeping these two lenses separate prevents a fast empty page from hiding missing trust signals, and prevents marketing copy suggestions from distorting technical reliability.
          </p>
        </section>

        <section className="card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">What Moves Your Score</h2>
          <ul className="space-y-2.5 text-sm text-slate-600 leading-relaxed list-disc pl-5">
            <li>
              <strong className="text-slate-900">Real blockers weigh most:</strong> Issues that break crawling, hide your content from search or social crawlers, expose private credentials, or hurt core loading reliability carry significantly higher impact than polish suggestions.
            </li>
            <li>
              <strong className="text-slate-900">Site-wide consistency matters:</strong> For multi-page checks, your result reflects the share of evaluated pages passing — fixing 8 out of 10 affected pages moves your score steadily upward.
            </li>
            <li>
              <strong className="text-slate-900">Pillar scores match visible checks:</strong> Your Trust, Clarity, Conversion, and overall Experience scores are computed directly from the exact Experience checks shown in your report — so every passing fix moves the number predictably.
            </li>
            <li>
              <strong className="text-slate-900">Raw Lighthouse metrics stay untouched:</strong> Google PageSpeed Insights scores and Chrome real-user (CrUX) field data are displayed exactly as returned, never rewritten.
            </li>
          </ul>
        </section>

        <section className="card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Fairness: &ldquo;Not Applicable&rdquo; Is Never Penalized</h2>
          <div className="space-y-2.5 text-sm text-slate-600 leading-relaxed">
            <p>
              Checks that cannot run or do not apply to your setup are marked <strong className="text-slate-800">Not measured / Not applicable</strong> and excluded from your score — they never count as fake passes or unfair failures. Examples include:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Email DNS checks (SPF / DMARC) on shared hosting subdomains where you do not control root DNS.</li>
              <li>Image alt-text checks on pages with no images, or JSON-LD validation when no structured data blocks exist.</li>
              <li>Inbound link depth warnings when a crawl stops at your plan&apos;s page cap before seeing the whole site.</li>
            </ul>
            <p>
              If fewer than half of the applicable checks can be evaluated (for example, if a firewall blocks the crawl), SiteCheck hides the overall score instead of guessing.
            </p>
          </div>
        </section>

        <section className="card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-bold text-slate-900">JavaScript Rendering & Passive Security Boundaries</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            For client-rendered apps (such as React/Vite SPAs), SiteCheck renders your page in a real browser to inspect your actual headings, copy, and user journey — while flagging once when your raw initial HTML is empty so you know what non-JS search and social crawlers see.
          </p>
          <p className="text-sm text-slate-600 leading-relaxed">
            Security checks are strictly <strong className="text-slate-900">passive and read-only</strong> (public HTML, same-site JavaScript bundles, headers, TLS, and DNS). Any matched secret signature is redacted immediately before storage or display. SiteCheck never performs active exploitation or penetration testing.
          </p>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <Link href="/" className="btn-primary text-sm h-10 px-5">
            Run a free audit
          </Link>
          <p className="text-xs text-slate-400">
            Re-auditing after fixes automatically marks resolved issues as Verified.
          </p>
        </div>
      </div>
    </div>
  );
}
