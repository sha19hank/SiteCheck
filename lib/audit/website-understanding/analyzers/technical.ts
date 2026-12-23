// ═══════════════════════════════════════════════════════════════════════════════
// Technical Analyzer
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExtractedFeatures, TechnicalProfile, Evidence } from "../types";
import type { PerformanceFacts } from "../../structural-parser/types";
import { createEvidence, computeConfidence } from "../utils/evidence";

export function analyzeTechnical(
  features: ExtractedFeatures,
  performance: PerformanceFacts,
  hasViewport?: boolean
): TechnicalProfile {
  const evidence: Evidence[] = [];

  if (typeof hasViewport === "boolean") {
    evidence.push(createEvidence(hasViewport ? "viewport_present" : "viewport_missing", "features", hasViewport ? 1 : 0.8));
  }
  if (features.hasStructuredData) evidence.push(createEvidence("structured_data", "features", 1));
  if (features.title) evidence.push(createEvidence("title_present", "features", 1));
  if (features.metaDescription) evidence.push(createEvidence("description_present", "features", 1));

  // Metadata completeness
  let metadataCompleteness: "complete" | "partial" | "missing" = "missing";
  if (features.title && features.metaDescription && features.hasStructuredData) metadataCompleteness = "complete";
  else if (features.title || features.metaDescription) metadataCompleteness = "partial";

  // Performance tier from LCP (avoid claiming "fast" when measurement is 0 / unavailable)
  const lcp = performance.lcp.value;
  let performanceTier: "fast" | "moderate" | "slow" = "moderate";
  if (lcp > 0 && lcp <= 2.5) performanceTier = "fast";
  else if (lcp > 4.0) performanceTier = "slow";

  if (lcp > 0) {
    evidence.push(createEvidence(`lcp_${lcp}s`, "pagespeed", performanceTier === "fast" ? 1 : 0.5));
  }

  return {
    hasViewport: Boolean(hasViewport),
    hasStructuredData: features.hasStructuredData,
    structuredDataTypes: features.structuredDataTypes,
    metadataCompleteness,
    performanceTier,
    confidence: computeConfidence(evidence, 4)
  };
}
