"use client";
import { useState } from "react";
import Link from "next/link";
import { REPORT_STRUCTURE_V3 } from "../v2/utils/reportStructure";
import PremiumUpgradeWall from "../v2/PremiumUpgradeWall";
import PaymentModal from "../PaymentModal";
import DebugPanel from "../DebugPanel";
import { HealthSnapshotSection, Website60sSection, TopQuickWinsSection } from "./FreeSectionsV3";
import { PaidSectionsV3 } from "./PaidSectionsV3";
import type { PartialReport } from "@/types";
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
} from "./types";

interface ReportViewV3Props {
  report: PartialReport;
  auditId: string;
  shareToken: string;
  technicalHealth: V3TechnicalHealth;
  psiRich: V3PsiRich | null;
  cruxData: V3CruxData | null;
  understandingSummary: V3UnderstandingSummary | null;
  scanScope: V3ScanScope | null;
  evidenceSummary: V3EvidenceSummary | null;
  experienceReport?: V3ExperienceReport | null;
  fixTracker?: V3FixTrackerMap | null;
  pages?: V3PageRow[];
  devUnlocked?: boolean;
  showPayment: boolean;
  setShowPayment: (v: boolean) => void;
  justUnlocked: boolean;
  handleUnlockSuccess: () => void;
  isPrintMode: boolean;
  debugData: unknown;
  topBarActions: React.ReactNode;
}

export default function ReportViewV3(props: ReportViewV3Props) {
  const {
    report,
    auditId,
    technicalHealth,
    psiRich,
    cruxData,
    understandingSummary,
    scanScope,
    evidenceSummary,
    experienceReport = null,
    fixTracker = {},
    pages = [],
    devUnlocked = false,
    showPayment,
    setShowPayment,
    justUnlocked,
    handleUnlockSuccess,
    isPrintMode,
    debugData,
    topBarActions,
  } = props;

  const isPaid = Boolean(report.isPaid);
  const canViewPaid = isPaid && technicalHealth.findings.length > 0;
  const [showDebug, setShowDebug] = useState(false);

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
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50">
          <div className="bg-emerald-600 text-white text-sm font-medium px-5 py-3 rounded-full shadow-lg">
            Full report unlocked!
          </div>
        </div>
      )}

      <div className="min-h-screen pb-24 bg-slate-50/50 print:bg-white print:pb-0">
        {/* Sticky top bar */}
        <div className="sticky top-0 z-40 bg-white/85 backdrop-blur-xl border-b border-slate-200/70 print:hidden">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-3">
            <Link href="/" className="shrink-0 flex items-center gap-2 mr-1">
              <div className="w-6 h-6 rounded-md bg-brand-gradient flex items-center justify-center">
                <svg viewBox="0 0 20 20" fill="none" className="w-3.5 h-3.5">
                  <circle cx="10" cy="10" r="7" stroke="white" strokeWidth="2" />
                  <path d="M7 10l2 2 4-4" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
            </Link>
            <div className="flex-1 min-w-0 flex items-center gap-2">
              <p className="text-xs text-slate-500 truncate">{report.url || report.domain}</p>
              {devUnlocked && (
                <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  Dev Unlocked
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">{topBarActions}</div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 flex flex-col md:flex-row items-start gap-8 lg:gap-12">
          {/* Sidebar */}
          <aside className="hidden md:block w-56 shrink-0 sticky top-24 space-y-6 print:hidden">
            <div>
              <h4 className="text-[11px] font-semibold tracking-widest text-slate-400 uppercase pl-3 mb-2">
                Free (3 Sections)
              </h4>
              <nav className="flex flex-col border-l border-slate-200">
                {REPORT_STRUCTURE_V3.FREE.map(item => (
                  <a
                    key={item.id}
                    href={`#section-${item.id}`}
                    className="pl-4 py-1.5 text-sm text-slate-600 hover:text-slate-900 border-l-2 border-transparent hover:border-brand-500 -ml-px"
                  >
                    {item.title}
                  </a>
                ))}
              </nav>
            </div>

            <div>
              <h4 className="text-[11px] font-semibold tracking-widest text-slate-400 uppercase pl-3 mb-2">
                Full Audit (8 Sections)
              </h4>
              <nav className="flex flex-col border-l border-slate-200">
                {REPORT_STRUCTURE_V3.PAID.map(item => (
                  <a
                    key={item.id}
                    href={canViewPaid ? `#section-${item.id}` : "#upgrade-wall"}
                    className={`pl-4 py-1.5 text-sm border-l-2 border-transparent -ml-px flex items-center justify-between ${
                      canViewPaid ? "text-slate-600 hover:text-slate-900 hover:border-brand-500" : "text-slate-400"
                    }`}
                  >
                    <span className="truncate">{item.title}</span>
                    {!canViewPaid && <span className="text-[10px] opacity-60">Locked</span>}
                  </a>
                ))}
              </nav>
            </div>
          </aside>

          {/* Main content */}
          <main className="flex-1 min-w-0 w-full space-y-8">
            <HealthSnapshotSection
              report={report}
              technicalHealth={technicalHealth}
              psiRich={psiRich}
              scanScope={scanScope}
              experienceReport={experienceReport}
            />
            <Website60sSection auditId={auditId} understanding={understandingSummary} />
            <TopQuickWinsSection
              technicalHealth={technicalHealth}
              experienceReport={experienceReport}
              url={report.url || `https://${report.domain}`}
              isPaid={canViewPaid}
              onUnlock={() => setShowPayment(true)}
            />

            {!canViewPaid && (
              <div id="upgrade-wall" className="scroll-mt-24">
                <div className="flex flex-col items-center justify-center py-10 text-center print:hidden">
                  <h3 className="text-xs font-bold tracking-widest text-slate-400 uppercase mb-2">
                    End of Free Analysis
                  </h3>
                  <p className="text-sm text-slate-500 max-w-lg">
                    Unlock {technicalHealth.counts.errors} error{technicalHealth.counts.errors === 1 ? "" : "s"}, {technicalHealth.counts.warnings} warning{technicalHealth.counts.warnings === 1 ? "" : "s"}, and {technicalHealth.counts.exposureIssues} exposure check{technicalHealth.counts.exposureIssues === 1 ? "" : "s"} with copy-paste fix prompts.
                  </p>
                </div>
                <PremiumUpgradeWall
                  variant="v3"
                  onUnlock={() => setShowPayment(true)}
                  price={process.env.NEXT_PUBLIC_REPORT_PRICE_INR}
                />
              </div>
            )}

            {canViewPaid && (
              <PaidSectionsV3
                report={report}
                auditId={auditId}
                technicalHealth={technicalHealth}
                psiRich={psiRich}
                cruxData={cruxData}
                evidenceSummary={evidenceSummary}
                experienceReport={experienceReport}
                fixTracker={fixTracker}
                pages={pages}
              />
            )}

            <div className="flex items-center justify-between pt-4 pb-2 print:hidden">
              <Link href="/" className="btn-ghost text-xs">← Audit another website</Link>
              <p className="text-xs text-slate-400">SiteCheck · Deterministic Web Audit</p>
            </div>

            {process.env.NODE_ENV === "development" && Boolean(debugData) && (
              <div className="print:hidden pt-2">
                <button
                  onClick={() => setShowDebug(v => !v)}
                  className="text-xs font-mono text-slate-500 hover:text-slate-800 border border-slate-200 bg-white rounded-lg px-3 py-1.5"
                >
                  {showDebug ? "Hide" : "Show"} Developer Debug Panel
                </button>
                {showDebug && <DebugPanel data={debugData as never} scores={report.scores} />}
              </div>
            )}
          </main>
        </div>
      </div>
    </>
  );
}
