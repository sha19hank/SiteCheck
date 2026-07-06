// ═══════════════════════════════════════════════════════════════════════════════
// Purpose Classifier
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExtractedFeatures, PurposeClassificationResult } from "../types";
import { purposeRules } from "../rules/purpose.rules";

export function classifyPurpose(features: ExtractedFeatures): PurposeClassificationResult {
  const candidates: { purpose: string; confidence: number; matched: string[]; missing: string[] }[] = [];

  for (const [purpose, rules] of Object.entries(purposeRules)) {
    let totalConfidence = 0;
    const allMatched: string[] = [];
    const allMissing: string[] = [];

    for (const rule of rules) {
      const result = rule.evaluate(features);
      totalConfidence += result.confidence;
      allMatched.push(...result.matchedSignals);
      allMissing.push(...result.missingSignals);
    }

    candidates.push({
      purpose,
      confidence: Math.min(Math.round(totalConfidence * 100) / 100, 1),
      matched: allMatched,
      missing: allMissing
    });
  }

  candidates.sort((a, b) => b.confidence - a.confidence);

  const primary = candidates[0] || { purpose: "Unknown", confidence: 0, matched: [], missing: ["no_matching_rules"] };

  return {
    primary: primary.purpose,
    confidence: primary.confidence,
    matchedSignals: primary.matched,
    missingSignals: primary.missing,
    alternatives: candidates.slice(1).filter(c => c.confidence > 0).map(c => ({
      purpose: c.purpose,
      confidence: c.confidence
    }))
  };
}
