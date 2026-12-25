// ═══════════════════════════════════════════════════════════════════════════════
// Server-Side Entitlement Filtering & Signature Utilities
//
// Locked premium data must NEVER be serialized to unpaid clients.
// All API responses pass through these helpers before returning JSON.
// ═══════════════════════════════════════════════════════════════════════════════

import crypto from "node:crypto";
import type { ConsultantReport, SectionInsight } from "@/types";

export const FREE_SECTION_IDS = new Set([
  "audit-snapshot",
  "executive-summary",
  "60-second-assessment",
  "opportunities-section",
  "featured-recommendations",
]);

/**
 * Strictly development-only report unlock helper.
 * Always returns false in production builds/runtime regardless of env vars.
 */
export function isDevUnlockEnabled(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    (process.env.DEV_UNLOCK_REPORTS === "true" ||
      process.env.NEXT_PUBLIC_DEV_UNLOCK_ALL === "true")
  );
}

/** Short anti-double-click cooldown for identical actor + URL (never cross-user). */
export const FRESH_AUDIT_COOLDOWN_MS = 2 * 60 * 1000;

export interface AuditAccessInput {
  auditUserId: string | null;
  auditAnonTokenHash?: string | null;
  isPublic: boolean;
  requestedByUuid: boolean;
  callerUserId: string | null;
  callerAnonTokenHash?: string | null;
  hasMatchingShareToken: boolean;
}

/**
 * Strict audit read/export access policy:
 *  - Owner (`user_id === callerUserId`) can always access their own audit.
 *  - Unowned guest audit requires the exact matching signed `sc_anon` browser cookie
 *    (never readable from another browser even if someone obtains the URL).
 *  - Public share link (`is_public === true`) works ONLY when an owner explicitly
 *    opted into sharing AND caller uses the exact secret `share_token`.
 *  - Guessing another user's raw UUID never grants access.
 *  - In local development with `isDevUnlockEnabled()`, allow dev inspection.
 */
export function canAccessAudit(input: AuditAccessInput): boolean {
  if (input.auditUserId && input.callerUserId && input.auditUserId === input.callerUserId) {
    return true;
  }
  if (
    !input.auditUserId &&
    input.auditAnonTokenHash &&
    input.callerAnonTokenHash &&
    input.auditAnonTokenHash === input.callerAnonTokenHash
  ) {
    return true;
  }
  if (input.auditUserId && input.isPublic && !input.requestedByUuid && input.hasMatchingShareToken) {
    return true;
  }
  if (isDevUnlockEnabled()) {
    return true;
  }
  return false;
}

/**
 * Constant-time string comparison for HMAC signatures.
 */
export function safeCompareSignatures(expected: string, actual: string): boolean {
  if (!expected || !actual) return false;
  const bufA = Buffer.from(expected, "utf8");
  const bufB = Buffer.from(actual, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Normalizes AI section insights (array or map) and hides locked dimensions
 * when the audit is not paid.
 */
export function filterSectionInsights(
  rawInsights: SectionInsight[] | Record<string, SectionInsight | null> | null | undefined,
  isPaid: boolean
): {
  performance: SectionInsight | null;
  trust: SectionInsight | null;
  clarity: SectionInsight | null;
  conversion: SectionInsight | null;
} {
  const pick = (dim: "performance" | "trust" | "clarity" | "conversion"): SectionInsight | null => {
    if (!rawInsights) return null;
    if (Array.isArray(rawInsights)) {
      return rawInsights.find(s => s?.dimension === dim) ?? null;
    }
    return rawInsights[dim] ?? null;
  };

  return {
    performance: pick("performance"),
    trust: pick("trust"),
    clarity: isPaid ? pick("clarity") : null,
    conversion: isPaid ? pick("conversion") : null,
  };
}

/**
 * Strips all premium fields and sections from a ConsultantReport when unpaid.
 */
export function filterConsultantReport(
  report: ConsultantReport | null | undefined,
  isPaid: boolean
): ConsultantReport | null {
  if (!report) return null;
  if (isPaid) return report;

  const freeSections = (report.reportSections ?? []).filter(section =>
    FREE_SECTION_IDS.has(section.id)
  );

  return {
    ...report,
    reportSections: freeSections,
    // Keep only top 3 preview opportunities for free users
    growthOpportunities: (report.growthOpportunities ?? []).slice(0, 3),
    // Strip locked consultant strategy payloads
    evidenceLedger: [],
    priorityMatrix: {
      immediateWins: [],
      strategicProjects: [],
      optionalImprovements: [],
      deprioritize: [],
    },
    thirtyDayActionPlan: [],
    ninetyDayRoadmap: [],
    evaluatedGaps: undefined,
    reasoningTraces: undefined,
    notRecommendedItems: undefined,
  };
}

export interface FreeQuickWinPreview {
  id: string;
  category: string;
  level: "error" | "warning" | "notice";
  status: "fail" | "warn";
  title: string;
  proofSnippet: string;
  fixDirection: string;
  ruleId: string;
}

/**
 * Server-side entitlement filter for TechnicalHealthReport (P1.3).
 *
 * When unpaid:
 *  - Exposes ONLY headline counts, category counts, SiteHealthScore, and
 *    3 teaser quick wins (one-line fix direction only).
 *  - Strips ALL full findings, affected URL lists, secret-exposure previews,
 *    fix code guidance, and copy-paste fixPrompts.
 */
export function filterTechnicalHealth(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  report: Record<string, any> | null | undefined,
  isPaid: boolean,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  experienceReport?: Record<string, any> | null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Record<string, any> | null {
  if (!report) return null;
  if (isPaid) return report;

  const techFindings = Array.isArray(report.findings) ? report.findings : [];
  const techIds = new Set(techFindings.map((f: { ruleId?: string }) => f.ruleId));
  const expActionable = Array.isArray(experienceReport?.findings)
    ? experienceReport.findings
        .filter((ef: { status?: string; ruleId?: string }) => (ef.status === "fail" || ef.status === "warn") && !techIds.has(ef.ruleId))
        .map((ef: Record<string, unknown>) => ({
          id: `finding.${String(ef.ruleId || "")}`,
          ruleId: String(ef.ruleId || ""),
          domain: "experience",
          category: String(ef.pillar || "experience"),
          level: (ef.level as "error" | "warning" | "notice") || "warning",
          status: (ef.status as "fail" | "warn") || "warn",
          title: String(ef.title || ""),
          observation: String(ef.observation || ""),
          fix: String(ef.fix || ""),
        }))
    : [];

  const levelRank: Record<string, number> = { error: 3, warning: 2, notice: 1 };
  const statusRank: Record<string, number> = { fail: 2, warn: 1 };
  const expBoost = (f: { domain?: string; ruleId?: string }) =>
    f.domain === "experience" && (f.ruleId === "exp.privacy_legitimacy" || f.ruleId === "exp.social_proof") ? 0.5 : 0;

  const actionable = [...techFindings, ...expActionable]
    .filter((f: { status?: string }) => f.status === "fail" || f.status === "warn")
    .slice()
    .sort((a: { level?: string; status?: string; domain?: string; ruleId?: string }, b: { level?: string; status?: string; domain?: string; ruleId?: string }) => {
      const ld = (levelRank[b.level || "notice"] ?? 0) - (levelRank[a.level || "notice"] ?? 0);
      if (ld !== 0) return ld;
      const sd = (statusRank[b.status || "warn"] ?? 0) - (statusRank[a.status || "warn"] ?? 0);
      if (sd !== 0) return sd;
      return expBoost(b) - expBoost(a);
    });

  const topQuickWins: FreeQuickWinPreview[] = actionable.slice(0, 3).map((f: Record<string, unknown>) => {
    const rawObs = String(f.observation || "");
    // Never leak redacted secret previews or specific JS bundle URLs in free preview
    const safeProof = f.ruleId === "sec.exposed_secrets"
      ? "Potential secret signature detected in public client code (unlock to see redacted details)."
      : rawObs.slice(0, 160);
    const rawFix = String(f.fix || "");
    const firstSentence = rawFix.split(".")[0]?.trim() || rawFix;
    return {
      id: String(f.id || f.ruleId || ""),
      category: String(f.category || "on_page"),
      level: (f.level as "error" | "warning" | "notice") || "warning",
      status: (f.status as "fail" | "warn") || "warn",
      title: String(f.title || ""),
      proofSnippet: safeProof,
      fixDirection: firstSentence ? `${firstSentence}.` : "",
      ruleId: String(f.ruleId || ""),
    };
  });

  return {
    ruleVersion: report.ruleVersion,
    generatedAt: report.generatedAt,
    siteHealthScore: report.siteHealthScore,
    counts: report.counts,
    byCategory: report.byCategory,
    framework: report.framework ?? undefined,
    topQuickWins,
    // Locked for free users — never serialized over the wire
    findings: [],
  };
}

/**
 * Strips detailed PSI opportunities/error lists for unpaid users while keeping
 * headline Lighthouse category scores visible in the free snapshot.
 */
export function filterPsiRich(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  psiRich: Record<string, any> | null | undefined,
  isPaid: boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Record<string, any> | null {
  if (!psiRich) return null;
  if (isPaid) return psiRich;

  const stripStrategy = (s: Record<string, unknown> | undefined) => {
    if (!s) return null;
    return {
      available: s.available,
      strategy: s.strategy,
      performanceScore: s.performanceScore,
      accessibilityScore: s.accessibilityScore,
      seoScore: s.seoScore,
      bestPracticesScore: s.bestPracticesScore,
      lcpSeconds: s.lcpSeconds,
      cls: s.cls,
      tbtMs: s.tbtMs,
      topOpportunities: [],
    };
  };

  return {
    mobile: stripStrategy(psiRich.mobile),
    desktop: stripStrategy(psiRich.desktop),
  };
}
