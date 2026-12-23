"use client";
import { useState } from "react";
import Link from "next/link";
import Navbar from "@/components/layout/Navbar";
import { cn } from "@/lib/utils";
import { PLAN_CATALOGUE } from "@/lib/auth/plans";

const SUB_PLANS = [
  PLAN_CATALOGUE.starter,
  PLAN_CATALOGUE.pro,
  PLAN_CATALOGUE.agency,
];

export default function PricingPage() {
  const [interval, setInterval] = useState<"monthly" | "annual">("monthly");
  const [currency, setCurrency] = useState<"INR" | "USD">("INR");

  function formatPrice(plan: (typeof SUB_PLANS)[number]): string {
    if (currency === "INR") {
      const amount = interval === "annual"
        ? (plan.priceInrAnnual ?? plan.priceInrMonthly * 10)
        : plan.priceInrMonthly;
      return `₹${amount.toLocaleString("en-IN")}`;
    }
    const amount = interval === "annual" ? plan.priceUsdMonthly * 10 : plan.priceUsdMonthly;
    return `$${amount}`;
  }

  return (
    <div className="min-h-screen bg-slate-50/40">
      <Navbar />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-28 pb-24">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600 mb-3">Pricing</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight mb-3">
            Multi-page audits built for indie SaaS & vibe-coders
          </h1>
          <p className="text-sm sm:text-base text-slate-600">
            Start free with <strong>1 guest audit + 3 signup audits</strong>. Upgrade for multi-page crawling, passive exposure checks, copy-paste fix prompts, PDF/CSV downloads, and monitoring.
          </p>
        </div>

        {/* Toggles */}
        <div className="flex flex-wrap items-center justify-center gap-4 mb-10">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold">
            <button
              onClick={() => setInterval("monthly")}
              className={cn("px-4 py-1.5 rounded-lg transition-colors", interval === "monthly" ? "bg-slate-900 text-white" : "text-slate-600")}
            >
              Monthly
            </button>
            <button
              onClick={() => setInterval("annual")}
              className={cn("px-4 py-1.5 rounded-lg transition-colors", interval === "annual" ? "bg-slate-900 text-white" : "text-slate-600")}
            >
              Annual (2 months free)
            </button>
          </div>
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold">
            <button
              onClick={() => setCurrency("INR")}
              className={cn("px-3 py-1.5 rounded-lg", currency === "INR" ? "bg-brand-600 text-white" : "text-slate-600")}
            >
              INR (₹)
            </button>
            <button
              onClick={() => setCurrency("USD")}
              className={cn("px-3 py-1.5 rounded-lg", currency === "USD" ? "bg-brand-600 text-white" : "text-slate-600")}
            >
              USD ($)
            </button>
          </div>
        </div>

        {/* 3 Subscription Tiers */}
        <div className="grid md:grid-cols-3 gap-6">
          {SUB_PLANS.map(plan => {
            const isPopular = plan.id === "pro";
            return (
              <div
                key={plan.id}
                className={cn(
                  "card p-7 flex flex-col relative bg-white",
                  isPopular && "border-brand-400 ring-1 ring-brand-200 shadow-lg"
                )}
              >
                {isPopular && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-brand-600 text-white text-[11px] font-bold px-3 py-0.5 rounded-full">
                    Most Popular
                  </span>
                )}
                <h2 className="text-lg font-bold text-slate-900">{plan.name}</h2>
                <div className="mt-3 mb-1 flex items-baseline gap-1">
                  <span className="text-4xl font-bold text-slate-900">{formatPrice(plan)}</span>
                  <span className="text-xs text-slate-500">/{interval === "annual" ? "year" : "month"}</span>
                </div>
                {interval === "annual" && plan.annualAsOneTimePass && currency === "INR" && (
                  <p className="text-[11px] text-slate-500 mb-4">Sold as a one-time yearly pass (no auto-debit).</p>
                )}

                <ul className="mt-5 mb-8 space-y-2.5 text-sm text-slate-700 flex-1">
                  <li>✓ {plan.auditsLimit} audits / month</li>
                  <li>✓ Up to {plan.pagesPerCrawl} pages per crawl</li>
                  <li>✓ {plan.monthlyPageAllowance.toLocaleString()} pages / month allowance</li>
                  <li>✓ Full 11-section report & Fix Prompts</li>
                  <li>✓ Passive security & exposure checks</li>
                  <li>✓ Crawl comparison & Verify Fix</li>
                  <li>
                    ✓ Scheduled re-crawl ({plan.scheduledRecrawls.frequency}, {plan.scheduledRecrawls.maxSites} site{plan.scheduledRecrawls.maxSites === 1 ? "" : "s"})
                  </li>
                  <li>✓ PDF & CSV downloads{plan.whiteLabel ? " (unlimited, white-label)" : ""}</li>
                </ul>

                <Link
                  href="/login?next=/dashboard"
                  className={cn(isPopular ? "btn-primary" : "btn-secondary", "w-full justify-center text-sm")}
                >
                  Get {plan.name}
                </Link>
              </div>
            );
          })}
        </div>

        {/* Free & Single Report footnotes */}
        <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="font-semibold text-slate-900">Not ready for a subscription?</p>
            <p className="text-xs mt-1">
              Run <strong>1 free guest audit</strong> (no card, no signup) and get <strong>3 more free audits</strong> when you verify your email. Failed scans never consume a credit.
            </p>
          </div>
          <Link href="/" className="btn-secondary text-xs shrink-0">Run free audit →</Link>
        </div>

        <p className="text-center text-xs text-slate-400 mt-8">
          Cancel anytime · Already-unlocked reports stay readable after cancellation ·{" "}
          <Link href="/refund" className="underline hover:text-slate-600">Refund Policy</Link> ·{" "}
          <Link href="/terms" className="underline hover:text-slate-600">Terms</Link> ·{" "}
          <Link href="/privacy" className="underline hover:text-slate-600">Privacy</Link>
        </p>
      </main>
    </div>
  );
}
