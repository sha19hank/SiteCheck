// ═══════════════════════════════════════════════════════════════════════════════
// Site Type Classifier
//
// Executes site-type rules against extracted features and produces a
// ClassificationResult with primary type, confidence, and alternatives.
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExtractedFeatures, ClassificationResult, ClassificationCandidate } from "../types";
import type { WebsiteType } from "@/types";
import { siteTypeRules } from "../rules/site-type.rules";

export function classifySiteType(features: ExtractedFeatures): ClassificationResult {
  const candidates: ClassificationCandidate[] = [];

  for (const [typeKey, rules] of Object.entries(siteTypeRules)) {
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
      type: typeKey as WebsiteType,
      confidence: Math.min(Math.round(totalConfidence * 100) / 100, 1),
      matchedSignals: allMatched,
      missingSignals: allMissing
    });
  }

  // Sort by confidence descending
  candidates.sort((a, b) => b.confidence - a.confidence);

  // Abstain cleanly when evidence is weak (< 0.4) instead of forcing a wrong guess
  const primary = candidates[0]?.confidence >= 0.4
    ? candidates[0]
    : { type: "unknown" as WebsiteType, confidence: 0, matchedSignals: [], missingSignals: ["low_confidence_abstain"] };

  const alternatives = candidates
    .filter(c => c !== primary && c.confidence > 0)
    .slice(0, 3);

  return { primary, alternatives };
}
