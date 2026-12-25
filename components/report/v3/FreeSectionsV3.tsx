"use client";
import { useState } from "react";
import Link from "next/link";
import { cn, formatDate } from "@/lib/utils";
import type { PartialReport } from "@/types";
import type { V3TechnicalHealth, V3PsiRich, V3UnderstandingSummary, V3ScanScope, V3ExperienceReport } from "./types";
import { mergeActionableFindings } from "@/lib/audit/experience-engine/scores";

function scoreTone(score: number | null | undefined): string {
  if (score === null || score === undefined) return "text-slate-400 border-slate-200 bg-slate-50";
  if (score >= 85) return "text-emerald-700 border-emerald-200 bg-emerald-50";
  if (score >= 60) return "text-amber-700 border-amber-200 bg-amber-50";
  return "text-rose-700 border-rose-200 bg-rose-50";
}

function levelBadge(level: string): string {
  if (level === "error") return "bg-rose-100 text-rose-700 border-rose-200";
  if (level === "warning") return "bg-amber-100 text-amber-700 border-amber-200";
  return "bg-slate-100 text-slate-600 border-slate-200";
}

export function HealthSnapshotSection({
  report,
  technicalHealth,
  psiRich,
  scanScope,
  experienceReport = null,
}: {
  report: PartialReport;
  technicalHealth: V3TechnicalHealth;
  psiRich: V3PsiRich | null;
  scanScope: V3ScanScope | null;
  experienceReport?: V3ExperienceReport | null;
}) {
  const health = technicalHealth.siteHealthScore;
  const counts = technicalHealth.counts;
  const mob = psiRich?.mobile;
  const pagesCrawled = scanScope?.pagesCrawled ?? 1;
  const pagesDiscovered = Math.max(pagesCrawled, scanScope?.pagesDiscovered ?? 1);
  const expOverall = Math.round(report.scores.overall);

  return (
    <section id="section-health-snapshot" className="scroll-mt-28 card p-6 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-slate-800">{report.domain}</span>
            <span>·</span>
            <span>{formatDate(report.createdAt)}</span>
            <span>·</span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
              {pagesCrawled} of {pagesDiscovered} discovered page{pagesDiscovered === 1 ? "" : "s"} scanned
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Website Health Snapshot
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {health.score === null
              ? "Fewer than 50% of applicable checks could be evaluated for this scan, so no overall health score is shown."
              : `Measured deterministically across ${Math.round(health.coverageRatio * 100)}% of applicable technical and passive exposure checks (rules v${technicalHealth.ruleVersion}).`}{" "}
            <Link href="/methodology" className="text-brand-700 hover:underline underline-offset-2 font-medium">
              How scoring works →
            </Link>
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className={cn("w-24 h-24 sm:w-28 sm:h-28 rounded-2xl border-2 flex flex-col items-center justify-center", scoreTone(health.score))}>
            <span className="text-3xl font-bold leading-none">
              {health.score === null ? "—" : health.score}
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider mt-1 opacity-80">
              Site Health
            </span>
          </div>
          <div className={cn("w-24 h-24 sm:w-28 sm:h-28 rounded-2xl border-2 flex flex-col items-center justify-center", scoreTone(expOverall))}>
            <span className="text-3xl font-bold leading-none">{expOverall}</span>
            <span className="text-[10px] font-semibold uppercase tracking-wider mt-1 opacity-80">
              Experience
            </span>
          </div>
        </div>
      </div>

      {/* Teaser issue counts (exact counts visible, details locked) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-600">Errors</p>
          <p className="text-2xl font-bold text-rose-700 mt-1">{counts.errors}</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-600">Warnings</p>
          <p className="text-2xl font-bold text-amber-700 mt-1">{counts.warnings}</p>
        </div>
        <div className="rounded-xl border border-purple-200 bg-purple-50/70 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-purple-700">Exposure Alerts</p>
          <p className="text-2xl font-bold text-purple-800 mt-1">{counts.exposureIssues}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Passed</p>
          <p className="text-2xl font-bold text-emerald-800 mt-1">{counts.passed}</p>
        </div>
      </div>

      {/* Headline Lighthouse scores (labelled honestly as Lighthouse's) */}
      <div className="pt-4 border-t border-slate-100">
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Lighthouse Mobile Scores (via PageSpeed Insights)
          </p>
          {!mob?.available && (
            <span className="text-xs text-slate-400">Not measured on this run</span>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Performance", value: mob?.performanceScore },
            { label: "Accessibility", value: mob?.accessibilityScore },
            { label: "SEO", value: mob?.seoScore },
            { label: "Best Practices", value: mob?.bestPracticesScore },
          ].map(item => (
            <div key={item.label} className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-xs text-slate-500">{item.label}</p>
              <p className="text-xl font-bold text-slate-900 mt-0.5">
                {typeof item.value === "number" ? `${item.value}` : "—"}
                {typeof item.value === "number" && <span className="text-xs text-slate-400 font-normal">/100</span>}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Experience dimension preview */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
        {(["trust", "clarity", "conversion", "overall"] as const).map(key => {
          const val = key === "overall" ? report.scores.overall : report.scores[key].score;
          return (
            <div key={key} className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 flex items-center justify-between">
              <span className="text-xs capitalize text-slate-600">{key === "overall" ? "Experience" : key}</span>
              <span className="text-sm font-bold text-slate-900">{Math.round(val)}</span>
            </div>
          );
        })}
      </div>

      {report.scrapeDiagnostics?.isJsShell && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
          <strong>Client-rendered app detected:</strong> Your main content only appears after JavaScript runs, so some search and social crawlers see a blank page. Headings and Experience checks use the rendered page.
        </div>
      )}
      {experienceReport?.rootCauses && experienceReport.rootCauses.length > 0 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/60 px-4 py-3 text-xs text-rose-900">
          <strong>Top Experience Gap:</strong> {experienceReport.rootCauses[0].title}
        </div>
      )}
    </section>
  );
}

const SITE_TYPE_OPTIONS = [
  "saas", "ecommerce", "agency", "creator", "blog",
  "local_business", "marketplace", "portfolio", "community", "nonprofit", "other",
];

export function Website60sSection({
  auditId,
  understanding,
}: {
  auditId: string;
  understanding: V3UnderstandingSummary | null;
}) {
  const [editing, setEditing] = useState(false);
  const [selectedType, setSelectedType] = useState(
    understanding?.userCorrectedType || understanding?.websiteType || "saas"
  );
  const [saving, setSaving] = useState(false);
  const [savedType, setSavedType] = useState<string | null>(understanding?.userCorrectedType || null);

  async function saveCorrection() {
    setSaving(true);
    try {
      const res = await fetch(`/api/audit/${auditId}/context`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ websiteType: selectedType }),
      });
      if (res.ok) {
        setSavedType(selectedType);
        setEditing(false);
      }
    } finally {
      setSaving(false);
    }
  }

  const displayType = savedType || understanding?.websiteType || "unknown";

  return (
    <section id="section-website-60s" className="scroll-mt-28 card p-6 sm:p-8 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-brand-600 mb-1">Free Analysis · 2 of 3</p>
          <h2 className="text-xl font-bold text-slate-900">Website in 60 Seconds</h2>
        </div>
        <button
          onClick={() => setEditing(e => !e)}
          className="text-xs font-medium text-brand-700 hover:text-brand-800 underline underline-offset-4 self-start sm:self-auto"
        >
          {editing ? "Cancel" : "Correct this guess"}
        </button>
      </div>

      {understanding && understanding.businessModel && (
        <p className="text-xs text-slate-500 -mt-2">
          Model: <strong className="text-slate-700">{understanding.businessModel}</strong>
        </p>
      )}

      {editing && (
        <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-4 flex flex-col sm:flex-row items-start sm:items-center gap-3">
          <label className="text-xs font-medium text-slate-700 shrink-0">Actual site type:</label>
          <select
            value={selectedType}
            onChange={e => setSelectedType(e.target.value)}
            className="text-sm rounded-lg border border-slate-300 bg-white px-3 py-1.5"
          >
            {SITE_TYPE_OPTIONS.map(t => (
              <option key={t} value={t}>{t.replace("_", " ")}</option>
            ))}
          </select>
          <button onClick={saveCorrection} disabled={saving} className="btn-primary text-xs h-8 px-4">
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      )}

      {!understanding ? (
        <p className="text-sm text-slate-500">Website understanding summary is not available for this scan.</p>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Detected Type</p>
            <p className="text-base font-bold text-slate-900 capitalize mt-1">
              {displayType.replace("_", " ")}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {savedType ? "Confirmed by you" : `Confidence: ${Math.round((understanding.confidence || 0) * 100)}%`}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Primary Purpose</p>
            <p className="text-sm font-semibold text-slate-900 mt-1">{understanding.primaryGoal}</p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Audience</p>
            <p className="text-sm font-semibold text-slate-900 mt-1">{understanding.targetAudience}</p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Primary Action</p>
            <p className="text-sm font-semibold text-slate-900 mt-1">
              {understanding.primaryCTA || "Not clearly detected"}
            </p>
          </div>
        </div>
      )}

      {understanding && understanding.journeySteps.length > 0 && (
        <div className="pt-2">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Detected Visitor Path</p>
          <div className="flex flex-wrap items-center gap-2">
            {understanding.journeySteps.map((step, i) => (
              <div key={`${step}-${i}`} className="flex items-center gap-2">
                <span className="text-xs font-medium bg-white border border-slate-200 text-slate-700 px-3 py-1 rounded-full">
                  {step}
                </span>
                {i < understanding.journeySteps.length - 1 && (
                  <span className="text-slate-300 text-xs">→</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function TopQuickWinsSection({
  technicalHealth,
  experienceReport = null,
  url = "",
  isPaid,
  onUnlock,
}: {
  technicalHealth: V3TechnicalHealth;
  experienceReport?: V3ExperienceReport | null;
  url?: string;
  isPaid: boolean;
  onUnlock: () => void;
}) {
  const unifiedActionable = isPaid
    ? mergeActionableFindings(
        technicalHealth.findings as never,
        experienceReport,
        url,
        technicalHealth.framework as never
      )
    : [];
  const previews = isPaid
    ? unifiedActionable
        .slice(0, 3)
        .map(f => ({
          id: f.id,
          level: f.level,
          category: f.category,
          title: f.title,
          proofSnippet: f.observation,
          fixDirection: f.fix.split(".")[0] + ".",
        }))
    : (technicalHealth.topQuickWins ?? []);

  return (
    <section id="section-top-quick-wins" className="scroll-mt-28 card p-6 sm:p-8 space-y-5">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-brand-600 mb-1">Free Analysis · 3 of 3</p>
        <h2 className="text-xl font-bold text-slate-900">Top 3 Quick Wins</h2>
        <p className="text-sm text-slate-500 mt-1">
          Your strongest immediate opportunities — unlock the full report for exact affected URLs, code fixes, and copy-paste prompts.
        </p>
      </div>

      {previews.length === 0 ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-800">
          No failing or warning checks were detected in the scanned scope.
        </div>
      ) : (
        <div className="space-y-3">
          {previews.map((win, idx) => (
            <div key={win.id || idx} className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900">{win.title}</h3>
                </div>
                <span className={cn("text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border shrink-0", levelBadge(win.level))}>
                  {win.level}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed pl-8">
                <strong className="text-slate-700">Proof:</strong> {win.proofSnippet}
              </p>
              <p className="text-xs text-brand-800 bg-brand-50/70 border border-brand-100 rounded-lg px-3 py-2 ml-8">
                <strong>Direction:</strong> {win.fixDirection}
              </p>
            </div>
          ))}
        </div>
      )}

      {!isPaid && (technicalHealth.counts.errors + technicalHealth.counts.warnings + technicalHealth.counts.notices) > 3 && (
        <button onClick={onUnlock} className="btn-secondary text-xs w-full sm:w-auto">
          See all {technicalHealth.counts.errors + technicalHealth.counts.warnings + technicalHealth.counts.notices} findings & copy-paste fix prompts →
        </button>
      )}
    </section>
  );
}
