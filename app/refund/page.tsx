import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/layout/Navbar";

export const metadata: Metadata = { title: "Refund & Cancellation Policy" };

export default function RefundPage() {
  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-2xl mx-auto px-4 sm:px-6 pt-28 pb-20">
        <h1 className="text-2xl font-semibold text-surface-900 mb-2">Refund &amp; Cancellation Policy</h1>
        <p className="text-surface-500 text-sm mb-8">Last updated: 23 December 2026</p>

        <div className="space-y-6 text-sm text-surface-600 leading-relaxed">
          <section>
            <h2 className="text-base font-semibold text-surface-900 mb-2">Cancelling a Subscription</h2>
            <p>You may cancel your Starter, Pro, or Agency subscription at any time. Your paid access remains active through the end of your current billing period and then returns to the free tier without further charges.</p>
          </section>
          <section>
            <h2 className="text-base font-semibold text-surface-900 mb-2">Access After Cancellation</h2>
            <p>Reports that were already unlocked while your plan was active remain readable (summaries, findings, and fixes). You will not be able to run new paid or multi-page audits after cancellation.</p>
          </section>
          <section>
            <h2 className="text-base font-semibold text-surface-900 mb-2">Failed or Incomplete Scans</h2>
            <p>If a scan fails due to a worker or system error, the reserved audit credit is automatically released and not counted against your quota.</p>
          </section>
          <section>
            <h2 className="text-base font-semibold text-surface-900 mb-2">Refunds</h2>
            <p>If you are unsatisfied with a first-time purchase or experience a billing issue, email <a href="mailto:support@sitecheck.ai" className="text-brand-600 hover:underline">support@sitecheck.ai</a> within 7 days of the charge with your account email and payment ID for a refund review.</p>
          </section>
        </div>

        <div className="mt-10 pt-6 border-t border-surface-200 flex gap-4">
          <Link href="/pricing" className="text-sm text-brand-600 hover:text-brand-700">← View pricing</Link>
          <Link href="/" className="text-sm text-slate-500 hover:text-slate-700">Back to home</Link>
        </div>
      </main>
    </div>
  );
}
