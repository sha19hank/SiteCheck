"use client";
import { useEffect, useState, useCallback, Suspense } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import ScoreRing          from "@/components/report/ScoreRing";
import ScoreBar           from "@/components/report/ScoreBar";
import QuickWinCard       from "@/components/report/QuickWinCard";
import SectionInsightCard from "@/components/report/SectionInsightCard";
import PaymentModal       from "@/components/report/PaymentModal";
import ComparisonBanner   from "@/components/report/ComparisonBanner";
import ScreenshotPanel    from "@/components/report/ScreenshotPanel";
import { cn, formatDate } from "@/lib/utils";
import type { PartialReport, ScreenshotData, ConsultantReport } from "@/types";
import DebugPanel from "@/components/report/DebugPanel";

// V2 Imports
import ReportLayout from "@/components/report/v2/ReportLayout";
import ReportHeader from "@/components/report/v2/ReportHeader";
import DynamicSectionRenderer from "@/components/report/v2/renderers/DynamicSectionRenderer";
import { injectVirtualSections } from "@/components/report/v2/utils/v2-adapter";
import PremiumUpgradeWall from "@/components/report/v2/PremiumUpgradeWall";
import { REPORT_STRUCTURE } from "@/components/report/v2/utils/reportStructure";
import ReportViewV3 from "@/components/report/v3/ReportViewV3";
import type {
  V3TechnicalHealth,
  V3PsiRich,
  V3CruxData,
  V3UnderstandingSummary,
  V3ScanScope,
  V3EvidenceSummary,
  V3PageRow,
  V3ExperienceReport,
  V3FixTrackerMap,
} from "@/components/report/v3/types";

function ReAuditButton({ url }: { url: string }) {
  const [busy, setBusy] = useState(false);

  async function runFresh() {
    setBusy(true);
    try {
      const res = await fetch("/api/audit?async=true", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, async: true, forceRefresh: true }),
      });
      const data = await res.json() as { jobId?: string; shareToken?: string; error?: string };
      if (!res.ok) throw new Error(data.error || "Unable to start fresh audit");
      if (data.jobId && data.shareToken) {
        window.location.href = `/scan?job=${encodeURIComponent(data.jobId)}&token=${encodeURIComponent(data.shareToken)}&url=${encodeURIComponent(url)}`;
      } else if (data.shareToken) {
        window.location.href = `/report/${encodeURIComponent(data.shareToken)}`;
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : "Re-audit failed");
      setBusy(false);
    }
  }

  return (
    <button onClick={runFresh} disabled={busy} className="btn-secondary text-xs h-8 px-3">
      {busy ? "Queuing..." : "Re-audit now"}
    </button>
  );
}

// ─── Share button ─────────────────────────────────────────────────────────────
function ShareButton({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  function copy() {
    const url = `${window.location.origin}/report/${token}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  }
  return (
    <button onClick={copy} className={cn(
      "btn-secondary gap-2 text-xs h-8 px-3 transition-colors duration-300",
      copied && "border-brand-300 text-brand-600 bg-brand-50"
    )}>
      {copied ? (
        <><svg viewBox="0 0 16 16" fill="currentColor" className="w-3.5 h-3.5"><path fillRule="evenodd" d="M13.78 4.22a.75.75 0 010 1.06l-7.25 7.25a.75.75 0 01-1.06 0L2.22 9.28a.75.75 0 011.06-1.06L6 10.94l6.72-6.72a.75.75 0 011.06 0z" clipRule="evenodd"/></svg>Copied!</>
      ) : (
        <><svg viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5"><path d="M15 8a3 3 0 10-2.977-2.63l-4.94 2.47a3 3 0 100 4.319l4.94 2.47a3 3 0 10.895-1.789l-4.94-2.47a3.027 3.027 0 000-.74l4.94-2.47C13.456 7.68 14.19 8 15 8z"/></svg>Share</>
      )}
    </button>
  );
}

function PDFButton({ auditId, isPaid }: { auditId: string; isPaid: boolean }) {
  const [status, setStatus] = useState<"idle" | "generating" | "downloading" | "complete">("idle");

  async function download() {
    setStatus("generating");
    try {
      const res = await fetch(`/api/pdf/${auditId}`);
      if (!res.ok) {
        let msg = "PDF Export failed.";
        try {
          const errData = await res.json();
          msg = `Error [${errData.stage || "UNKNOWN"}]: ${errData.reason || "Server error"}`;
        } catch(e) {}
        throw new Error(msg);
      }
      
      setStatus("downloading");
      const blob = await res.blob();
      const url  = URL.createObjectURL(blob);
      
      // Try to get filename from server
      const disposition = res.headers.get("Content-Disposition");
      let filename = isPaid ? `sitecheck-report.pdf` : `sitecheck-preview.pdf`;
      if (disposition && disposition.includes('filename="')) {
        filename = disposition.split('filename="')[1].split('"')[0];
      }
      
      const a    = document.createElement("a");
      a.href     = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      
      setStatus("complete");
      setTimeout(() => setStatus("idle"), 2000);
    } catch (err: any) {
      console.error("PDF download error:", err);
      alert(err.message);
      setStatus("idle");
    }
  }

  return (
    <button onClick={download} disabled={status !== "idle"} className="btn-ghost gap-1.5 text-xs h-8 px-3">
      {status === "generating" || status === "downloading" ? (
        <svg className="animate-spin w-3.5 h-3.5" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
        </svg>
      ) : status === "complete" ? (
        <svg viewBox="0 0 16 16" fill="currentColor" className="w-3.5 h-3.5 text-emerald-600">
          <path fillRule="evenodd" d="M13.78 4.22a.75.75 0 010 1.06l-7.25 7.25a.75.75 0 01-1.06 0L2.22 9.28a.75.75 0 011.06-1.06L6 10.94l6.72-6.72a.75.75 0 011.06 0z" clipRule="evenodd"/>
        </svg>
      ) : !isPaid ? (
        <svg viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5 text-slate-500">
          <path fillRule="evenodd" d="M10 2a5 5 0 00-5 5v2a2 2 0 00-2 2v5a2 2 0 002 2h10a2 2 0 002-2v-5a2 2 0 00-2-2H5V7a3 3 0 015.73-1.066A1 1 0 1012.47 5.1A5.002 5.002 0 0010 2z" clipRule="evenodd"/>
        </svg>
      ) : (
        <svg viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5">
          <path fillRule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clipRule="evenodd"/>
        </svg>
      )}
      {status === "generating" ? "Generating..." 
        : status === "downloading" ? "Downloading..." 
        : status === "complete" ? "Complete"
        : isPaid ? "Download PDF" : "Download Preview"}
    </button>
  );
}

// ─── Skeleton ──────────────────────────────────────────────────────────────────
function Skeleton() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-20 pb-16 space-y-5">
      <div className="card p-7 animate-pulse">
        <div className="flex gap-6">
          <div className="w-28 h-28 skeleton rounded-full shrink-0" />
          <div className="flex-1 space-y-3 pt-2">
            <div className="h-5 skeleton rounded-lg w-3/4" />
            <div className="h-4 skeleton rounded-lg w-full" />
            <div className="h-4 skeleton rounded-lg w-5/6" />
            <div className="h-4 skeleton rounded-lg w-4/5" />
            <div className="mt-5 grid grid-cols-2 gap-3">
              {[1,2,3,4].map(i => <div key={i} className="h-3 skeleton rounded-lg" />)}
            </div>
          </div>
        </div>
      </div>
      {[1,2,3].map(i => (
        <div key={i} className="card p-6 animate-pulse space-y-3">
          <div className="flex gap-3">
            <div className="w-7 h-7 skeleton rounded-full shrink-0" />
            <div className="h-5 skeleton rounded-lg w-2/3" />
          </div>
          <div className="h-4 skeleton rounded-lg" />
          <div className="h-4 skeleton rounded-lg w-4/5" />
        </div>
      ))}
    </div>
  );
}

// ─── Status banner ─────────────────────────────────────────────────────────────
function StatusBanner({ report }: { report: PartialReport }) {
  if (!report.auditConfidence && report.aiAvailable === undefined) return null; // Old report

  return (
    <div className="card p-4 bg-slate-50 border-slate-200 text-xs text-slate-600 flex flex-col sm:flex-row gap-4 justify-between animate-fade-up fill-both">
      <div className="flex gap-2 items-center">
        <span className="font-semibold text-slate-800">Audit Confidence:</span>
        <span className={cn(
          "px-2 py-0.5 rounded-full font-bold",
          report.auditConfidence === "HIGH" ? "bg-emerald-100 text-emerald-700" :
          report.auditConfidence === "MEDIUM" ? "bg-amber-100 text-amber-700" :
          "bg-rose-100 text-rose-700"
        )}>
          {report.auditConfidence || "UNKNOWN"}
        </span>
      </div>
      
      <div className="flex gap-4">
        <div className="flex flex-col gap-1">
          <span className="font-semibold text-slate-800">AI Engine</span>
          <span className="flex items-center gap-1">
            {report.aiAvailable ? (
               <><span className="w-2 h-2 rounded-full bg-emerald-500"></span> Online</>
            ) : (
               <><span className="w-2 h-2 rounded-full bg-rose-500"></span> Fallback Active</>
            )}
            {report.aiFailureReasonCode && <span className="text-slate-400">({report.aiFailureReasonCode})</span>}
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="font-semibold text-slate-800">Scraper</span>
          <span className="flex items-center gap-1">
            {report.scrapeDiagnostics?.scrapeSuccess ? (
               <><span className="w-2 h-2 rounded-full bg-emerald-500"></span> Success ({report.scrapeDiagnostics.scrapeQuality})</>
            ) : (
               <><span className="w-2 h-2 rounded-full bg-rose-500"></span> Failed</>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

// ─── V1 Legacy Render ────────────────────────────────────────────────────────
function ReportContentV1({ 
  report, auditId, shareToken, screenshots, showPayment, setShowPayment, 
  justUnlocked, handleUnlockSuccess, isPrintMode, debugData, token 
}: any) {
  const { scores, consultantSummary, overallNarrative, quickWins, sectionInsights, isPaid, domain, url, createdAt } = report;

  return (
    <>
      {showPayment && !isPrintMode && (
        <PaymentModal
          auditId={auditId}
          domain={domain}
          onSuccess={handleUnlockSuccess}
          onClose={() => setShowPayment(false)}
        />
      )}

      {justUnlocked && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 animate-slide-up fill-both">
          <div className="bg-emerald-600 text-white text-sm font-medium px-5 py-3 rounded-full shadow-lg flex items-center gap-2">
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/>
            </svg>
            Full report unlocked!
          </div>
        </div>
      )}

      <div className="min-h-screen pb-24 print:pb-0">
        {/* ── Sticky top bar ──────────────────────────────────────────────── */}
        <div className="sticky top-0 z-40 bg-white/80 backdrop-blur-xl border-b border-surface-200/60 shadow-[0_1px_0_0_rgba(0,0,0,0.04)] print:hidden">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-3">
            <Link href="/" className="shrink-0 flex items-center gap-2 mr-1">
              <div className="w-6 h-6 rounded-md bg-brand-gradient flex items-center justify-center">
                <svg viewBox="0 0 20 20" fill="none" className="w-3.5 h-3.5">
                  <circle cx="10" cy="10" r="7" stroke="white" strokeWidth="2"/>
                  <path d="M7 10l2 2 4-4" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
            </Link>

            <div className="flex-1 min-w-0">
              <p className="text-xs text-surface-500 truncate">{url || domain}</p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <ShareButton token={shareToken} />
              <PDFButton auditId={auditId} isPaid={isPaid} />
              {!isPaid && (
                <button onClick={() => setShowPayment(true)} className="btn-primary text-xs h-8 px-3">
                  Unlock full
                </button>
              )}
            </div>
          </div>
        </div>

        <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10 space-y-8 sm:space-y-10">

          {/* ── Comparison banner ─────────────────────────────────────────── */}
          {auditId && (
            <ComparisonBanner domain={domain} currentId={auditId} shareToken={shareToken} />
          )}

          <StatusBanner report={report} />

          {/* ── Hero score card ───────────────────────────────────────────── */}
          <div className="card p-6 sm:p-8 animate-fade-up fill-both">
            <div className="flex flex-col sm:flex-row gap-6 sm:gap-8">
              <div className="flex flex-col items-center shrink-0">
                <ScoreRing score={scores.overall} size={112} strokeWidth={9} animate />
                <p className="label-sm mt-2.5">Growth score</p>
              </div>
              <div className="flex-1 min-w-0">
                {overallNarrative && (
                  <h1 className="text-lg sm:text-xl font-semibold text-surface-900 leading-snug mb-3">
                    {overallNarrative}
                  </h1>
                )}
                <p className="text-sm text-surface-600 leading-relaxed">{consultantSummary}</p>
                <div className="flex flex-wrap items-center gap-3 mt-4 pt-4 border-t border-surface-100 text-xs text-surface-400">
                  <span className="font-medium text-surface-600">{domain}</span>
                  <span>·</span>
                  <span>{formatDate(createdAt)}</span>
                  {isPaid && (
                    <><span>·</span>
                    <span className="text-brand-600 font-medium flex items-center gap-1">
                      <svg viewBox="0 0 16 16" fill="currentColor" className="w-3 h-3">
                        <path fillRule="evenodd" d="M8 1a3.5 3.5 0 00-3.5 3.5V7A1.5 1.5 0 003 8.5v5A1.5 1.5 0 004.5 15h7a1.5 1.5 0 001.5-1.5v-5A1.5 1.5 0 0011.5 7V4.5A3.5 3.5 0 008 1zm2 6V4.5a2 2 0 10-4 0V7h4z" clipRule="evenodd"/>
                      </svg>
                      Full report
                    </span></>
                  )}
                </div>
              </div>
            </div>

            {/* Dimension bars */}
            <div className="mt-7 pt-6 border-t border-surface-100 grid sm:grid-cols-2 gap-4">
              {(["performance","trust","clarity","conversion"] as const).map((dim, i) => (
                <div key={dim} className={`animate-fade-up fill-both delay-${(i+1)*100}`}>
                  <ScoreBar dimension={dim} score={scores[dim]} />
                </div>
              ))}
            </div>
          </div>

          {/* ── Screenshot panel ──────────────────────────────────────────── */}
          {screenshots?.captureSuccess && (
            <div className="animate-fade-up fill-both delay-200">
              <ScreenshotPanel screenshots={screenshots} />
            </div>
          )}

          {/* ── Quick wins ────────────────────────────────────────────────── */}
          <div className="animate-fade-up fill-both delay-200">
            <div className="flex items-center gap-3 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center">
                  <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-amber-500">
                    <path fillRule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.38z" clipRule="evenodd"/>
                  </svg>
                </div>
                <h2 className="text-sm font-semibold text-surface-900">Top 3 quick wins</h2>
              </div>
              <span className="text-xs bg-amber-50 text-amber-700 border border-amber-200 px-2 py-1 rounded-full font-medium">
                Highest impact first
              </span>
            </div>
            <div className="space-y-3.5">
              {quickWins?.map((win: any, i: number) => (
                <div key={i} className={`animate-fade-up fill-both delay-${(i+1)*100}`}>
                  <QuickWinCard win={win} rank={i + 1} />
                </div>
              ))}
            </div>
          </div>

          {/* ── Detailed sections ─────────────────────────────────────────── */}
          <div className="animate-fade-up fill-both delay-300">
            <h2 className="text-sm font-semibold text-surface-900 mb-4">Detailed analysis</h2>
            <div className="space-y-3">
              <SectionInsightCard
                insight={sectionInsights?.performance}
                score={scores.performance}
                dimension="performance"
                forceExpanded={isPrintMode}
              />
              <SectionInsightCard
                insight={sectionInsights?.trust}
                score={scores.trust}
                dimension="trust"
                forceExpanded={isPrintMode}
              />
              <SectionInsightCard
                insight={sectionInsights?.clarity}
                score={scores.clarity}
                dimension="clarity"
                locked={!isPaid}
                onUnlock={() => setShowPayment(true)}
                forceExpanded={isPrintMode}
              />
              <SectionInsightCard
                insight={sectionInsights?.conversion}
                score={scores.conversion}
                dimension="conversion"
                locked={!isPaid}
                onUnlock={() => setShowPayment(true)}
                forceExpanded={isPrintMode}
              />
            </div>
          </div>

          {/* ── Unlock CTA ────────────────────────────────────────────────── */}
          {!isPaid && (
            <div className="animate-fade-up fill-both delay-400 card p-8 sm:p-10 border-brand-200 bg-gradient-to-br from-brand-50/50 via-white to-white text-center sm:text-left relative overflow-hidden mt-4 print:hidden">
              <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-48 h-48 text-brand-900">
                  <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
                </svg>
              </div>
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 relative z-10">
                <div className="w-14 h-14 rounded-2xl bg-brand-gradient flex items-center justify-center shrink-0 shadow-lg shadow-brand-500/20">
                  <svg viewBox="0 0 24 24" fill="none" stroke="white" className="w-7 h-7">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-xl font-bold text-surface-900 mb-2">Stop guessing. Start growing.</h3>
                  <p className="text-sm text-surface-600 mb-5 leading-relaxed max-w-lg mx-auto sm:mx-0">
                    Unlock your complete growth report to see the exact, prioritized changes needed to fix your conversion blockers and capture lost revenue.
                  </p>
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <button onClick={() => setShowPayment(true)} className="btn-primary px-8 h-12 w-full sm:w-auto shadow-xl shadow-brand-500/20">
                      Unlock full strategy — ₹{process.env.NEXT_PUBLIC_REPORT_PRICE_INR ?? "499"}
                    </button>
                    <p className="text-xs text-surface-400 font-medium">One-time investment • Lifetime access</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-4 pb-2 print:hidden">
            <Link href="/" className="btn-ghost text-xs">← Audit another website</Link>
            <p className="text-xs text-surface-300">
              Powered by <Link href="/" className="hover:text-surface-500 transition-colors">SiteCheck AI</Link>
            </p>
          </div>

          {/* Debug Panel Content */}
          {process.env.NODE_ENV === "development" && debugData && (
            <div className="print:hidden">
              <DebugPanel data={debugData} scores={scores} />
            </div>
          )}
        </main>
      </div>
    </>
  );
}

// ─── V2 Render ─────────────────────────────────────────────────────────────
function ReportContentV2({ 
  report, auditId, shareToken, showPayment, setShowPayment, justUnlocked, handleUnlockSuccess, isPrintMode, debugData 
}: any) {
  const isDeveloper = process.env.NODE_ENV === "development";
  const sectionsArray = report.consultantReport ? injectVirtualSections(report.consultantReport, report.isPaid || isDeveloper) : [];
  const sectionMap = new Map(sectionsArray.map((s: any) => [s.id, s]));

  return (
    <>
      {showPayment && !isPrintMode && (
        <PaymentModal
          auditId={auditId}
          domain={report.domain}
          onSuccess={handleUnlockSuccess}
          onClose={() => setShowPayment(false)}
        />
      )}

      {justUnlocked && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 animate-slide-up fill-both">
          <div className="bg-emerald-600 text-white text-sm font-medium px-5 py-3 rounded-full shadow-lg flex items-center gap-2">
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/>
            </svg>
            Full report unlocked!
          </div>
        </div>
      )}

      <div className="min-h-screen pb-24 print:pb-0 bg-slate-50/50">
        {/* Sticky top bar (same as V1) */}
        <div className="sticky top-0 z-40 bg-white/80 backdrop-blur-xl border-b border-surface-200/60 shadow-[0_1px_0_0_rgba(0,0,0,0.04)] print:hidden">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-3">
            <Link href="/" className="shrink-0 flex items-center gap-2 mr-1">
              <div className="w-6 h-6 rounded-md bg-brand-gradient flex items-center justify-center">
                <svg viewBox="0 0 20 20" fill="none" className="w-3.5 h-3.5">
                  <circle cx="10" cy="10" r="7" stroke="white" strokeWidth="2"/>
                  <path d="M7 10l2 2 4-4" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
            </Link>

            <div className="flex-1 min-w-0">
              <p className="text-xs text-surface-500 truncate">{report.url || report.domain}</p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <ShareButton token={shareToken} />
              <PDFButton auditId={auditId} isPaid={report.isPaid} />
              {!report.isPaid && (
                <button onClick={() => setShowPayment(true)} className="btn-primary text-xs h-8 px-3">
                  Unlock full
                </button>
              )}
            </div>
          </div>
        </div>

        <ReportLayout 
          sections={sectionsArray} 
          header={<ReportHeader report={report} />}
          isPaid={report.isPaid}
          isDeveloper={isDeveloper}
        >
          {REPORT_STRUCTURE.FREE.map((structureItem) => {
            const section = sectionMap.get(structureItem.id);
            const isFeaturedRecs = structureItem.id === "featured-recommendations";
            return (
              <div key={structureItem.id} className="contents">
                <DynamicSectionRenderer section={section} targetId={structureItem.id} targetTitle={structureItem.title} />
                
                {isFeaturedRecs && !report.isPaid && (
                  <>
                    {/* Free -> Premium Transition Divider */}
                    <div className="flex flex-col items-center justify-center py-20 text-center animate-fade-up print:hidden">
                      <div className="w-px h-16 bg-gradient-to-b from-transparent via-slate-300 to-transparent mb-6"></div>
                      <h3 className="text-sm font-bold tracking-widest text-slate-400 uppercase mb-2">End of Free Analysis</h3>
                      <p className="text-slate-500 max-w-md">The insights above highlight your biggest immediate opportunities. What follows is the complete consultant strategy to fix them.</p>
                      <div className="w-px h-16 bg-gradient-to-b from-transparent via-slate-300 to-transparent mt-6"></div>
                    </div>

                    <PremiumUpgradeWall 
                      onUnlock={() => setShowPayment(true)} 
                      price={process.env.NEXT_PUBLIC_REPORT_PRICE_INR} 
                    />
                    
                    {isDeveloper && (
                      <div className="flex justify-center mt-12 mb-8 print:hidden animate-fade-up">
                        <div className="bg-purple-100 text-purple-700 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest border border-purple-200 shadow-sm flex items-center gap-2">
                          <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>
                          Developer Preview Active
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}

          {(report.isPaid || isDeveloper) && REPORT_STRUCTURE.PREMIUM.map((structureItem) => {
            const section = sectionMap.get(structureItem.id);
            return (
              <div key={structureItem.id} className="contents">
                <DynamicSectionRenderer section={section} targetId={structureItem.id} targetTitle={structureItem.title} />
              </div>
            );
          })}

          <div className="flex items-center justify-between pt-4 pb-2 print:hidden mt-8">
            <Link href="/" className="btn-ghost text-xs">← Audit another website</Link>
            <p className="text-xs text-surface-300">
              Powered by <Link href="/" className="hover:text-surface-500 transition-colors">SiteCheck AI</Link>
            </p>
          </div>

          {process.env.NODE_ENV === "development" && debugData && (
            <div className="print:hidden mt-8">
              <DebugPanel data={debugData} scores={report.scores} />
            </div>
          )}
        </ReportLayout>
      </div>
    </>
  );
}

// ─── Main Controller ─────────────────────────────────────────────────────────
function ReportContent() {
  const params = useParams<{ token: string }>();
  const token  = params.token;

  const [report,       setReport]       = useState<PartialReport | null>(null);
  const [auditId,      setAuditId]      = useState("");
  const [shareToken,   setShareToken]   = useState(token);
  const [screenshots,  setScreenshots]  = useState<ScreenshotData | null>(null);
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState("");
  const [showPayment,  setShowPayment]  = useState(false);
  const [justUnlocked, setJustUnlocked] = useState(false);
  const [debugData,    setDebugData]    = useState<any>(null);
  const [isPrintMode,  setIsPrintMode]  = useState(false);
  const [technicalHealth, setTechnicalHealth] = useState<V3TechnicalHealth | null>(null);
  const [psiRich, setPsiRich] = useState<V3PsiRich | null>(null);
  const [cruxData, setCruxData] = useState<V3CruxData | null>(null);
  const [understandingSummary, setUnderstandingSummary] = useState<V3UnderstandingSummary | null>(null);
  const [scanScope, setScanScope] = useState<V3ScanScope | null>(null);
  const [evidenceSummary, setEvidenceSummary] = useState<V3EvidenceSummary | null>(null);
  const [experienceReport, setExperienceReport] = useState<V3ExperienceReport | null>(null);
  const [fixTracker, setFixTracker] = useState<V3FixTrackerMap>({});
  const [pages, setPages] = useState<V3PageRow[]>([]);
  const [devUnlocked, setDevUnlocked] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsPrintMode(new URLSearchParams(window.location.search).get("print") === "true");
    }
  }, []);

  const fetchReport = useCallback(() => {
    fetch(`/api/audit/${token}`)
      .then(r => r.json() as Promise<{
        report?: PartialReport;
        auditId?: string;
        shareToken?: string;
        screenshots?: ScreenshotData;
        technicalHealth?: V3TechnicalHealth | null;
        psiRich?: V3PsiRich | null;
        cruxData?: V3CruxData | null;
        understandingSummary?: V3UnderstandingSummary | null;
        scanScope?: V3ScanScope | null;
        evidenceSummary?: V3EvidenceSummary | null;
        experienceReport?: V3ExperienceReport | null;
        fixTracker?: V3FixTrackerMap | null;
        pages?: V3PageRow[];
        devUnlocked?: boolean;
        debugData?: any;
        error?: string;
      }>)
      .then(data => {
        if (!data.report) { setError(data.error ?? "Report not found"); return; }
        setReport(data.report);
        setAuditId(data.auditId ?? "");
        setShareToken(data.shareToken ?? token);
        if (data.screenshots) setScreenshots(data.screenshots);
        if (data.technicalHealth) setTechnicalHealth(data.technicalHealth);
        if (data.psiRich) setPsiRich(data.psiRich);
        if (data.cruxData) setCruxData(data.cruxData);
        if (data.understandingSummary) setUnderstandingSummary(data.understandingSummary);
        if (data.scanScope) setScanScope(data.scanScope);
        if (data.evidenceSummary) setEvidenceSummary(data.evidenceSummary);
        if (data.experienceReport) setExperienceReport(data.experienceReport);
        if (data.fixTracker) setFixTracker(data.fixTracker);
        if (Array.isArray(data.pages)) setPages(data.pages);
        if (typeof data.devUnlocked === "boolean") setDevUnlocked(data.devUnlocked);
        if (data.debugData) setDebugData(data.debugData);
      })
      .catch(() => setError("Failed to load report"))
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => { fetchReport(); }, [fetchReport]);

  function handleUnlockSuccess() {
    setShowPayment(false);
    setJustUnlocked(true);
    setLoading(true);
    setTimeout(() => fetchReport(), 800);
  }

  if (loading) return <Skeleton />;

  if (error) return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="text-center max-w-sm">
        <div className="w-14 h-14 rounded-2xl bg-surface-100 flex items-center justify-center mx-auto mb-5">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className="w-7 h-7 text-surface-400">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
          </svg>
        </div>
        <p className="text-base font-medium text-surface-700 mb-2">Report not found</p>
        <p className="text-sm text-surface-500 mb-6">{error}</p>
        <Link href="/" className="btn-primary">Run a new audit</Link>
      </div>
    </div>
  );

  if (!report) return null;

  const props = {
    report, auditId, shareToken, screenshots, showPayment, setShowPayment,
    justUnlocked, handleUnlockSuccess, isPrintMode, debugData, token: params.token
  };

  if (technicalHealth) {
    return (
      <ReportViewV3
        report={report}
        auditId={auditId}
        shareToken={shareToken}
        technicalHealth={technicalHealth}
        psiRich={psiRich}
        cruxData={cruxData}
        understandingSummary={understandingSummary}
        scanScope={scanScope}
        evidenceSummary={evidenceSummary}
        experienceReport={experienceReport}
        fixTracker={fixTracker}
        pages={pages}
        devUnlocked={devUnlocked}
        showPayment={showPayment}
        setShowPayment={setShowPayment}
        justUnlocked={justUnlocked}
        handleUnlockSuccess={handleUnlockSuccess}
        isPrintMode={isPrintMode}
        debugData={debugData}
        topBarActions={
          <>
            <ReAuditButton url={report.url || `https://${report.domain}`} />
            <ShareButton token={shareToken} />
            <PDFButton auditId={shareToken || auditId} isPaid={report.isPaid} />
            {!report.isPaid && (
              <button onClick={() => setShowPayment(true)} className="btn-primary text-xs h-8 px-3">
                Unlock full
              </button>
            )}
          </>
        }
      />
    );
  }

  const hasV2 = report.consultantReport?.reportSections && report.consultantReport.reportSections.length > 0;

  if (hasV2) {
    return <ReportContentV2 {...props} />;
  } else {
    console.warn("Legacy report detected. Rendering V1 compatibility mode.");
    return <ReportContentV1 {...props} />;
  }
}

export default function ReportPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">
      <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
    </div>}>
      <ReportContent />
    </Suspense>
  );
}
