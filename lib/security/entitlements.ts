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
