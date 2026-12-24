"use client";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { PartialReport } from "@/types";
import type { CrawlDiffResult } from "@/lib/audit/monitoring/diff";
import type {
  V3TechnicalHealth,
  V3PsiRich,
  V3CruxData,
  V3EvidenceSummary,
  V3Finding,
  V3PageRow,
  V3ExperienceReport,
  V3FixTrackerMap,
} from "./types";
import {
  getEffectiveFixStatus,
  summarizeFixTracker,
  type FixStatus,
  type UserSettableFixStatus,
} from "@/lib/audit/fix-tracker";

function fixBadgeStyle(status: FixStatus): string {
  if (status === "verified") return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (status === "fixed") return "bg-sky-50 text-sky-700 border-sky-200";
  if (status === "in_progress") return "bg-amber-50 text-amber-800 border-amber-200";
  return "bg-slate-100 text-slate-600 border-slate-200";
}

function fixStatusLabel(status: FixStatus): string {
  if (status === "verified") return "Verified";
  if (status === "fixed") return "Fixed";
  if (status === "in_progress") return "In Progress";
  return "New";
}

function statusPill(status: V3Finding["status"]): string {
  if (status === "pass") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (status === "fail") return "bg-rose-50 text-rose-700 border-rose-200";
  if (status === "warn") return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-slate-100 text-slate-500 border-slate-200";
}

function CopyPromptButton({ prompt }: { prompt: string }) {
  const [copied, setCopied] = useState(false);
  function copy() {
    navigator.clipboard.writeText(prompt).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }
  return (
    <button
      onClick={copy}
      className={cn(
        "text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors",
        copied
          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
          : "bg-slate-900 text-white border-slate-900 hover:bg-slate-800"
      )}
    >
      {copied ? "Copied prompt!" : "Copy Fix Prompt"}
    </button>
  );
}

export function PaidSectionsV3({
  report,
  auditId,
  technicalHealth,
  psiRich,
  cruxData,
  evidenceSummary,
  experienceReport = null,
  fixTracker: initialFixTracker = null,
  pages = [],
}: {
  report: PartialReport;
  auditId?: string;
  technicalHealth: V3TechnicalHealth;
  psiRich: V3PsiRich | null;
  cruxData: V3CruxData | null;
  evidenceSummary: V3EvidenceSummary | null;
  experienceReport?: V3ExperienceReport | null;
  fixTracker?: V3FixTrackerMap | null;
  pages?: V3PageRow[];
}) {
  const [statusFilter, setStatusFilter] = useState<"all" | "fail" | "warn" | "pass" | "unknown">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [section6Tab, setSection6Tab] = useState<"checks" | "pages">("checks");
  const [diff, setDiff] = useState<CrawlDiffResult | null>(null);
  const [verifyStatus, setVerifyStatus] = useState<Record<string, string>>({});
  const [tracker, setTracker] = useState<V3FixTrackerMap>(() => initialFixTracker ?? {});
  const [savingRule, setSavingRule] = useState<Record<string, boolean>>({});
  const [trackerError, setTrackerError] = useState<string | null>(null);

  useEffect(() => {
    setTracker(initialFixTracker ?? {});
  }, [initialFixTracker]);

  async function updateFixStatus(ruleId: string, nextStatus: UserSettableFixStatus) {
    if (!auditId) return;
    const prev = tracker;
    setTrackerError(null);
    setSavingRule(p => ({ ...p, [ruleId]: true }));
    setTracker(p => ({
      ...p,
      [ruleId]: { ruleId, status: nextStatus, updatedAt: new Date().toISOString() },
    }));
    try {
      const res = await fetch(`/api/audit/${auditId}/fixes`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ruleId, status: nextStatus }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || "Could not save status");
      }
      const data = (await res.json()) as { fixTracker?: V3FixTrackerMap };
      if (data.fixTracker) setTracker(data.fixTracker);
    } catch (err) {
      setTracker(prev);
      setTrackerError(err instanceof Error ? err.message : "Could not save status");
    } finally {
      setSavingRule(p => ({ ...p, [ruleId]: false }));
    }
  }

  useEffect(() => {
    if (!report.domain) return;
    fetch(`/api/compare?domain=${encodeURIComponent(report.domain)}`)
      .then(r => r.json() as Promise<{ technicalDiff?: CrawlDiffResult | null }>)
      .then(data => {
        if (data.technicalDiff) setDiff(data.technicalDiff);
      })
      .catch(() => { /* non-fatal */ });
  }, [report.domain]);

  async function triggerVerifyFix(f: V3Finding) {
    if (!auditId) return;
    setVerifyStatus(prev => ({ ...prev, [f.ruleId]: "queueing" }));
    try {
      const res = await fetch(`/api/audit/${auditId}/verify-fix`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ruleId: f.ruleId, affectedUrls: f.affectedUrls }),
      });
      setVerifyStatus(prev => ({
        ...prev,
        [f.ruleId]: res.ok ? "queued" : "error",
      }));
    } catch {
      setVerifyStatus(prev => ({ ...prev, [f.ruleId]: "error" }));
    }
  }

  const findings = technicalHealth.findings ?? [];
  const securityFindings = findings.filter(f => f.category === "security_exposure" || f.category === "email_trust");
  const categories = Array.from(new Set(findings.map(f => f.category))).sort();

  const filteredFindings = findings.filter(f => {
    if (statusFilter !== "all" && f.status !== statusFilter) return false;
    if (categoryFilter !== "all" && f.category !== categoryFilter) return false;
    return true;
  });

  const levelRank: Record<string, number> = { error: 3, warning: 2, notice: 1 };
  const playbookItems = findings
    .filter(f => f.status === "fail" || f.status === "warn")
    .slice()
    .sort((a, b) => (levelRank[b.level] ?? 0) - (levelRank[a.level] ?? 0));

  const todayItems = playbookItems.filter(f => f.level === "error");
  const weekItems = playbookItems.filter(f => f.level === "warning");
  const laterItems = playbookItems.filter(f => f.level === "notice");
  const verifiedRuleIds = new Set((diff?.resolved ?? []).map(r => r.ruleId));
  const trackerSummary = summarizeFixTracker(
    playbookItems.map(i => i.ruleId),
    tracker,
    verifiedRuleIds
  );

  return (
    <div className="space-y-8">
      {/* 4. What Changed & Progress */}
      <section id="section-progress-diff" className="scroll-mt-28 card p-6 sm:p-8 space-y-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">Paid · Section 4</p>
          <h2 className="text-xl font-bold text-slate-900">What Changed & Progress</h2>
        </div>
        {!diff ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-sm text-slate-600 leading-relaxed">
            <strong className="text-slate-800">Baseline crawl recorded.</strong> Re-audit this site after applying fixes to compare Site Health Score, see Resolved / New / Regressed issues, and verify fixes.
          </div>
        ) : (
          <div className="space-y-4">
            {diff.ruleVersionChanged && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
                Rule version changed (v{diff.previousRuleVersion} → v{diff.currentRuleVersion}). Score delta is not directly comparable.
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                <p className="text-[10px] font-semibold uppercase text-emerald-700">Resolved</p>
                <p className="text-xl font-bold text-emerald-800">{diff.summary.resolvedCount}</p>
              </div>
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
                <p className="text-[10px] font-semibold uppercase text-rose-700">New</p>
                <p className="text-xl font-bold text-rose-800">{diff.summary.newCount}</p>
              </div>
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
                <p className="text-[10px] font-semibold uppercase text-amber-700">Regressed</p>
                <p className="text-xl font-bold text-amber-800">{diff.summary.regressedCount}</p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-600">Persistent</p>
                <p className="text-xl font-bold text-slate-800">{diff.summary.persistentCount}</p>
              </div>
              <div className="rounded-xl bg-purple-50 border border-purple-200 p-3">
                <p className="text-[10px] font-semibold uppercase text-purple-700">Unverified</p>
                <p className="text-xl font-bold text-purple-800">{diff.summary.unverifiedCount}</p>
              </div>
            </div>
            {diff.summary.unverifiedCount > 0 && (
              <p className="text-[11px] text-purple-700">
                Unverified checks could not be measured on the latest scan (timeout or unavailable) — they are never counted as fixed.
              </p>
            )}
          </div>
        )}
      </section>

      {/* 5. Security & Public Exposure Check */}
      <section id="section-security-exposure" className="scroll-mt-28 card p-6 sm:p-8 space-y-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-purple-600">Paid · Section 5</p>
          <h2 className="text-xl font-bold text-slate-900">Security & Public Exposure Check</h2>
          <p className="text-xs text-slate-500 mt-1">
            Basic passive, read-only configuration and public exposure checks (HTML/JS bundles, headers, TLS, SPF/DMARC). Raw secret values are always redacted. This is not a penetration test.
          </p>
        </div>
        <div className="space-y-3">
          {securityFindings.map(f => (
            <div key={f.id} className="rounded-xl border border-slate-200 p-4 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">{f.title}</span>
                <span className={cn("text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border", statusPill(f.status))}>
                  {f.status}
                </span>
              </div>
              <p className="text-xs text-slate-600">{f.observation}</p>
              {(f.status === "fail" || f.status === "warn") && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <span className="text-[11px] text-slate-500">{f.fix}</span>
                  <div className="flex items-center gap-2">
                    {auditId && (
                      <button
                        onClick={() => triggerVerifyFix(f)}
                        disabled={verifyStatus[f.ruleId] === "queueing" || verifyStatus[f.ruleId] === "queued"}
                        className="text-[11px] font-medium px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        {verifyStatus[f.ruleId] === "queued"
                          ? "Verify queued"
                          : verifyStatus[f.ruleId] === "error"
                          ? "Retry verify"
                          : "Verify Fix"}
                      </button>
                    )}
                    <CopyPromptButton prompt={f.fixPrompt} />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 6. Site Health & Multi-Page Audit */}
      <section id="section-site-health" className="scroll-mt-28 card p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">Paid · Section 6</p>
            <h2 className="text-xl font-bold text-slate-900">Site Health & Multi-Page Audit</h2>
            <p className="text-xs text-slate-500 mt-1">
              {findings.length} versioned checks (v{technicalHealth.ruleVersion})
              {pages.length > 0 ? ` · ${pages.length} crawled page(s)` : ""}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pages.length > 0 && (
              <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                <button
                  onClick={() => setSection6Tab("checks")}
                  className={cn("px-2.5 py-1 rounded-md font-medium", section6Tab === "checks" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}
                >
                  Checks ({findings.length})
                </button>
                <button
                  onClick={() => setSection6Tab("pages")}
                  className={cn("px-2.5 py-1 rounded-md font-medium", section6Tab === "pages" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}
                >
                  Pages ({pages.length})
                </button>
              </div>
            )}
            {section6Tab === "checks" && (
              <>
                <select
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}
                  className="text-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                >
                  <option value="all">All statuses</option>
                  <option value="fail">Fail</option>
                  <option value="warn">Warn</option>
                  <option value="pass">Pass</option>
                  <option value="unknown">Not measured</option>
                </select>
                <select
                  value={categoryFilter}
                  onChange={e => setCategoryFilter(e.target.value)}
                  className="text-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                >
                  <option value="all">All categories</option>
                  {categories.map(c => (
                    <option key={c} value={c}>{c.replace("_", " ")}</option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>

        {section6Tab === "checks" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 uppercase tracking-wider text-[10px]">
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Check</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Measured</th>
                  <th className="py-2">Pages</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredFindings.map(f => (
                  <tr key={f.id}>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span className={cn("text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border", statusPill(f.status))}>
                        {f.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <p className="font-medium text-slate-900">{f.title}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{f.observation}</p>
                    </td>
                    <td className="py-2.5 pr-3 capitalize text-slate-600 whitespace-nowrap">{f.category.replace("_", " ")}</td>
                    <td className="py-2.5 pr-3 text-slate-600 whitespace-nowrap">{f.measuredValue === null ? "—" : String(f.measuredValue)}</td>
                    <td className="py-2.5 text-slate-600 whitespace-nowrap">{f.pagesAffected}/{f.pagesEvaluated || 1}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 uppercase tracking-wider text-[10px]">
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">URL & Title</th>
                  <th className="py-2 pr-3">Depth</th>
                  <th className="py-2 pr-3">In</th>
                  <th className="py-2 pr-3">Words</th>
                  <th className="py-2">TTFB</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pages.map(p => (
                  <tr key={p.url}>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span className={cn(
                        "text-[10px] font-bold px-2 py-0.5 rounded-full border",
                        p.status !== null && p.status >= 200 && p.status < 300
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                      )}>
                        {p.status ?? "ERR"}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 max-w-xs">
                      <p className="font-medium text-slate-900 truncate">{p.url}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {p.title || "No title"}
                        {p.isOrphan && <span className="ml-2 text-amber-700 font-semibold">· Orphan</span>}
                        {p.renderedWithBrowser && <span className="ml-2 text-purple-700 font-semibold">· JS</span>}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">{p.depth}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{p.inboundCount}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{p.wordCount}</td>
                    <td className="py-2.5 text-slate-600 whitespace-nowrap">{p.ttfbMs !== null ? `${p.ttfbMs}ms` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 7. Core Web Vitals & Speed Lab */}
      <section id="section-speed-lab" className="scroll-mt-28 card p-6 sm:p-8 space-y-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">Paid · Section 7</p>
          <h2 className="text-xl font-bold text-slate-900">Core Web Vitals & Speed Lab</h2>
          <p className="text-xs text-slate-500 mt-1">Raw Lighthouse metrics (PageSpeed Insights) shown unchanged, plus CrUX real-user data where available.</p>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          {(["mobile", "desktop"] as const).map(strategy => {
            const s = psiRich?.[strategy];
            return (
              <div key={strategy} className="rounded-xl border border-slate-200 p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 capitalize">Lighthouse — {strategy}</h3>
                {!s?.available ? (
                  <p className="text-xs text-slate-500">Not measured on this scan.</p>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      {[
                        ["Perf", s.performanceScore],
                        ["A11y", s.accessibilityScore],
                        ["SEO", s.seoScore],
                        ["Best Pr.", s.bestPracticesScore],
                        ["LCP", s.lcpSeconds !== null && s.lcpSeconds !== undefined ? `${s.lcpSeconds}s` : "—"],
                        ["CLS", s.cls ?? "—"],
                        ["TBT", s.tbtMs !== null && s.tbtMs !== undefined ? `${Math.round(s.tbtMs)}ms` : "—"],
                        ["FCP", s.fcpSeconds !== null && s.fcpSeconds !== undefined ? `${s.fcpSeconds}s` : "—"],
                        ["Weight", s.totalByteWeightKb ? `${Math.round(s.totalByteWeightKb)} KB` : "—"],
                      ].map(([label, val]) => (
                        <div key={String(label)} className="bg-slate-50 rounded-lg p-2">
                          <p className="text-[10px] text-slate-400 uppercase">{label}</p>
                          <p className="font-bold text-slate-900">{val ?? "—"}</p>
                        </div>
                      ))}
                    </div>
                    {Array.isArray(s.topOpportunities) && s.topOpportunities.length > 0 ? (
                      <div className="pt-2 border-t border-slate-100 space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Top Opportunities ({Math.min(5, s.topOpportunities.length)})
                        </p>
                        <ul className="space-y-1">
                          {s.topOpportunities.slice(0, 5).map(opp => (
                            <li
                              key={opp.id}
                              className="flex items-start justify-between gap-2 text-[11px] bg-amber-50/50 border border-amber-100 rounded-md px-2.5 py-1.5"
                            >
                              <span className="text-slate-800">{opp.title}</span>
                              {opp.displayValue && (
                                <span className="text-amber-800 font-semibold whitespace-nowrap shrink-0">
                                  {opp.displayValue}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-100">
                        No major Lighthouse opportunities flagged.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600">
          <strong className="text-slate-800">CrUX Real-User Data (Field):</strong>{" "}
          {cruxData?.available
            ? `LCP p75: ${cruxData.lcpMs.p75 ?? "—"}ms (${cruxData.lcpMs.category ?? "—"}) · INP p75: ${cruxData.inpMs.p75 ?? "—"}ms (${cruxData.inpMs.category ?? "—"}) · CLS p75: ${cruxData.cls.p75 ?? "—"} (${cruxData.cls.category ?? "—"})`
            : `Not available (${cruxData?.error || "insufficient real-user traffic"}).`}
        </div>
      </section>

      {/* 8. Experience & Conversion Diagnosis */}
      <section id="section-experience-diagnosis" className="scroll-mt-28 card p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">Paid · Section 8</p>
            <h2 className="text-xl font-bold text-slate-900">Experience & Conversion Diagnosis</h2>
          </div>
          {experienceReport && (
            <span className="text-[11px] font-semibold px-3 py-1 rounded-full bg-brand-50 text-brand-700 border border-brand-200 self-start">
              Profile: {experienceReport.profile.label}
            </span>
          )}
        </div>

        {experienceReport ? (
          <div className="space-y-5">
            {experienceReport.coverageNote && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
                {experienceReport.coverageNote}
              </div>
            )}

            {/* Counts */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3">
                <p className="text-emerald-700 font-semibold uppercase text-[10px]">Passed</p>
                <p className="text-lg font-bold text-emerald-800">{experienceReport.counts.passed}</p>
              </div>
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-3">
                <p className="text-amber-700 font-semibold uppercase text-[10px]">Warnings</p>
                <p className="text-lg font-bold text-amber-800">{experienceReport.counts.warn}</p>
              </div>
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-3">
                <p className="text-rose-700 font-semibold uppercase text-[10px]">Fails</p>
                <p className="text-lg font-bold text-rose-800">{experienceReport.counts.fail}</p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                <p className="text-slate-500 font-semibold uppercase text-[10px]">Root Causes</p>
                <p className="text-lg font-bold text-slate-800">{experienceReport.rootCauses.length}</p>
              </div>
            </div>

            {/* Evidence-backed Root Causes */}
            {experienceReport.rootCauses.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Systemic Root Causes</h3>
                {experienceReport.rootCauses.map(rc => (
                  <div key={rc.id} className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900">{rc.title}</h4>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-white border border-rose-200 text-rose-700">
                        {rc.confidence} confidence
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{rc.description}</p>
                    <p className="text-[11px] text-slate-400 font-mono">
                      Pillars: {rc.affectedPillars.join(", ")} · Signals: {rc.supportingRuleIds.join(", ")}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* 14 Site-Type-Aware UX Checks */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                UX Checks ({experienceReport.findings.length})
              </h3>
              <div className="space-y-2">
                {experienceReport.findings.map(ef => (
                  <div key={ef.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={cn("text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border", statusPill(ef.status))}>
                          {ef.status}
                        </span>
                        <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">{ef.pillar}</span>
                        <h4 className="text-sm font-semibold text-slate-900">{ef.title}</h4>
                      </div>
                      {(ef.status === "fail" || ef.status === "warn") && (
                        <CopyPromptButton prompt={ef.fixPrompt} />
                      )}
                    </div>
                    <p className="text-xs text-slate-600">{ef.observation}</p>
                    {(ef.status === "fail" || ef.status === "warn") && (
                      <p className="text-[11px] text-brand-800 bg-brand-50/70 border border-brand-100 rounded-lg px-2.5 py-1.5">
                        <strong>Fix:</strong> {ef.fix}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-600">
            Re-audit this site to generate site-type-aware UX checks and evidence-backed root causes.
          </p>
        )}
      </section>

      {/* 9. Prioritized Fix Playbook & Copy-Paste Fix Prompts */}
      <section id="section-fix-playbook" className="scroll-mt-28 card p-6 sm:p-8 space-y-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-brand-600">Paid · Section 9 · Hero Deliverable</p>
          <h2 className="text-xl font-bold text-slate-900">Prioritized Fix Playbook & Copy-Paste Prompts</h2>
          <p className="text-xs text-slate-500 mt-1">Paste any prompt straight into Cursor, Codex, or send to your developer — zero fluff.</p>
        </div>

        {playbookItems.length === 0 ? (
          <p className="text-sm text-emerald-700">All evaluated checks passed!</p>
        ) : (
          <div className="space-y-4">
            {playbookItems.map((f, idx) => (
              <div key={f.id} id={`playbook-${f.ruleId}`} className="rounded-xl border border-slate-200 p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">#{idx + 1} · {f.level} · {f.ruleId}</span>
                    <h3 className="text-sm font-bold text-slate-900 mt-0.5">{f.title}</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {auditId && (
                      <button
                        onClick={() => triggerVerifyFix(f)}
                        disabled={verifyStatus[f.ruleId] === "queueing" || verifyStatus[f.ruleId] === "queued"}
                        className="text-[11px] font-medium px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        {verifyStatus[f.ruleId] === "queued"
                          ? "Verify queued"
                          : verifyStatus[f.ruleId] === "error"
                          ? "Retry verify"
                          : "Verify Fix"}
                      </button>
                    )}
                    <CopyPromptButton prompt={f.fixPrompt} />
                  </div>
                </div>
                <p className="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                  <strong className="text-slate-900">Observed:</strong> {f.observation}
                </p>
                <p className="text-xs text-slate-600"><strong className="text-slate-800">Why:</strong> {f.whyItMatters}</p>
                <p className="text-xs text-slate-600"><strong className="text-slate-800">How:</strong> {f.fix}</p>
                <p className="text-[11px] text-slate-500"><strong>Verify:</strong> {f.howToVerify}</p>
                {f.affectedUrls.length > 0 && (
                  <div className="pt-1.5 border-t border-slate-100 space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Affected URLs ({Math.min(10, f.affectedUrls.length)} of {f.affectedUrls.length})
                    </p>
                    <ul className="space-y-0.5 font-mono text-[11px] text-slate-600">
                      {f.affectedUrls.slice(0, 10).map(u => (
                        <li key={u} className="truncate">{u}</li>
                      ))}
                      {f.affectedUrls.length > 10 && (
                        <li className="text-slate-400 font-sans">...and {f.affectedUrls.length - 10} more URL(s)</li>
                      )}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 10. Implementation Roadmap & Fix Tracker (references ONLY — zero duplication!) */}
      <section id="section-implementation-roadmap" className="scroll-mt-28 card p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">Paid · Section 10</p>
            <h2 className="text-xl font-bold text-slate-900">Implementation Roadmap & Fix Tracker</h2>
            <p className="text-xs text-slate-500 mt-1">
              References the same playbook items sequenced by priority. Track progress here — items move to Verified automatically when a re-crawl confirms they pass.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
            <span className="px-2.5 py-1 rounded-full border bg-slate-100 text-slate-600 border-slate-200">
              New: {trackerSummary.new}
            </span>
            <span className="px-2.5 py-1 rounded-full border bg-amber-50 text-amber-800 border-amber-200">
              In Progress: {trackerSummary.in_progress}
            </span>
            <span className="px-2.5 py-1 rounded-full border bg-sky-50 text-sky-700 border-sky-200">
              Fixed: {trackerSummary.fixed}
            </span>
            <span className="px-2.5 py-1 rounded-full border bg-emerald-100 text-emerald-800 border-emerald-200">
              Verified: {trackerSummary.verified}
            </span>
          </div>
        </div>

        {trackerError && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {trackerError}
          </p>
        )}

        <div className="grid md:grid-cols-3 gap-4">
          {[
            { label: "Fix Today (Errors)", items: todayItems, tone: "border-rose-200 bg-rose-50/40" },
            { label: "This Week (Warnings)", items: weekItems, tone: "border-amber-200 bg-amber-50/40" },
            { label: "Next Sprint (Notices)", items: laterItems, tone: "border-slate-200 bg-slate-50/60" },
          ].map(bucket => (
            <div key={bucket.label} className={cn("rounded-xl border p-4 space-y-2.5", bucket.tone)}>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">{bucket.label} ({bucket.items.length})</h3>
              {bucket.items.length === 0 ? (
                <p className="text-xs text-slate-400">None in this bucket.</p>
              ) : (
                <ul className="space-y-2">
                  {bucket.items.map(item => {
                    const effective = getEffectiveFixStatus(item.ruleId, tracker, verifiedRuleIds);
                    const isVerified = effective === "verified";
                    return (
                      <li key={item.id} className="rounded-lg bg-white/80 border border-slate-200/80 p-2.5 space-y-1.5">
                        <a href={`#playbook-${item.ruleId}`} className="block text-xs font-medium text-slate-800 hover:text-brand-700 underline underline-offset-2">
                          {item.title}
                        </a>
                        <div className="flex items-center justify-between gap-2">
                          <span className={cn("text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border", fixBadgeStyle(effective))}>
                            {fixStatusLabel(effective)}
                          </span>
                          {auditId && !isVerified && (
                            <select
                              aria-label={`Fix status for ${item.title}`}
                              disabled={Boolean(savingRule[item.ruleId])}
                              value={effective}
                              onChange={e => updateFixStatus(item.ruleId, e.target.value as UserSettableFixStatus)}
                              className="text-[11px] rounded-md border border-slate-300 bg-white px-2 py-0.5 text-slate-700 disabled:opacity-50"
                            >
                              <option value="new">New</option>
                              <option value="in_progress">In Progress</option>
                              <option value="fixed">Fixed</option>
                            </select>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 11. Technical Appendix, Score Math & Evidence */}
      <section id="section-technical-appendix" className="scroll-mt-28 card p-6 sm:p-8 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">Paid · Section 11</p>
            <h2 className="text-xl font-bold text-slate-900">Technical Appendix, Score Math & Evidence</h2>
          </div>
          {auditId && (
            <div className="flex flex-wrap gap-2 print:hidden">
              <a
                href={`/api/export/csv/${auditId}?type=findings`}
                className="btn-secondary text-xs h-8 px-3"
              >
                Export Findings CSV
              </a>
              <a
                href={`/api/export/csv/${auditId}?type=pages`}
                className="btn-secondary text-xs h-8 px-3"
              >
                Export Pages CSV
              </a>
            </div>
          )}
        </div>

        <div className="grid sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
            <p className="text-slate-400 uppercase text-[10px]">Rule Version</p>
            <p className="font-bold text-slate-900 mt-0.5">{technicalHealth.ruleVersion}</p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
            <p className="text-slate-400 uppercase text-[10px]">Weighted Coverage</p>
            <p className="font-bold text-slate-900 mt-0.5">
              {technicalHealth.siteHealthScore.evaluatedWeight} / {technicalHealth.siteHealthScore.totalWeight} pts ({Math.round(technicalHealth.siteHealthScore.coverageRatio * 100)}%)
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
            <p className="text-slate-400 uppercase text-[10px]">Formula Weights (per check)</p>
            <p className="font-bold text-slate-900 mt-0.5">Error = 5 pts · Warning = 2 pts · Notice = 0 pts</p>
          </div>
        </div>

        {evidenceSummary && (
          <div className="pt-2 space-y-2">
            <p className="text-xs font-semibold text-slate-700">
              Evidence Graph ({evidenceSummary.totalEvidence} objective observations)
            </p>
            <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 text-[11px]">
              {evidenceSummary.sample.map(ev => (
                <div key={ev.id} className="px-3 py-2 flex items-center justify-between gap-3">
                  <span className="text-slate-700">{ev.title}</span>
                  <span className="text-slate-400 font-mono shrink-0">{ev.category}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
