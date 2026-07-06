// ═══════════════════════════════════════════════════════════════════════════════
// Technical Analyzer
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExtractedFeatures, TechnicalProfile, Evidence } from "../types";
import type { PerformanceFacts } from "../../structural-parser/types";
import { createEvidence, computeConfidence } from "../utils/evidence";

export function analyzeTechnical(features: ExtractedFeatures, performance: PerformanceFacts): TechnicalProfile {
  const evidence: Evidence[] = [];

  if (features.hasStructuredData) evidence.push(createEvidence("structured_data", "features", 1));
  if (features.title) evidence.push(createEvidence("title_present", "features", 1));
  if (features.metaDescription) evidence.push(createEvidence("description_present", "features", 1));

  // Metadata completeness
  let metadataCompleteness: "complete" | "partial" | "missing" = "missing";
  if (features.title && features.metaDescription && features.hasStructuredData) metadataCompleteness = "complete";
  else if (features.title || features.metaDescription) metadataCompleteness = "partial";

  // Performance tier from LCP
  const lcp = performance.lcp.value;
  let performanceTier: "fast" | "moderate" | "slow" = "moderate";
  if (lcp <= 2.5) performanceTier = "fast";
  else if (lcp > 4.0) performanceTier = "slow";

  evidence.push(createEvidence(`lcp_${lcp}s`, "pagespeed", performanceTier === "fast" ? 1 : 0.5));

  return {
    hasViewport: true, // Structural parser always checks this
    hasStructuredData: features.hasStructuredData,
    structuredDataTypes: features.structuredDataTypes,
    metadataCompleteness,
    performanceTier,
    confidence: computeConfidence(evidence, 4)
  };
}
