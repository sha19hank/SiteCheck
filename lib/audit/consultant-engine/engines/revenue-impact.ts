import { BusinessContext, EvaluatedGap, RevenueImpact, IntelligenceEngineResult } from "@/types";

/**
 * Fabricated revenue estimation is disabled per v3.1 policy.
 * SiteCheck never invents traffic, LTV, or revenue-lift figures without real analytics data.
 */
export function estimateRevenueImpact(
  gaps: EvaluatedGap[],
  _context: BusinessContext
): IntelligenceEngineResult<Map<string, RevenueImpact>> {
  const startTime = performance.now();
  const impacts = new Map<string, RevenueImpact>();

  return {
    data: impacts,
    confidence: 0,
    evidence: [
      "Revenue impact estimation disabled: real traffic and conversion analytics are not connected.",
    ],
    engineMetadata: {
      engineName: "RevenueImpactEngine",
      version: "2.0.0-disabled",
      executionTimeMs: Math.round(performance.now() - startTime),
      confidence: 0,
      evidenceProcessed: gaps.length,
    },
    debugMetadata: {
      disabled: true,
      calculatedImpacts: 0,
    },
  };
}
