// ═══════════════════════════════════════════════════════════════════════════════
// User Journey Builder
//
// Evaluates all journey patterns and selects the best-matching one.
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExtractedFeatures, UserJourneyProfile } from "../types";
import { journeyPatterns } from "../rules/journey.rules";
import { createEvidence, computeConfidence } from "../utils/evidence";

export function buildJourney(features: ExtractedFeatures): UserJourneyProfile {
  let bestMatch = journeyPatterns[0].evaluate(features);
  let bestPattern = journeyPatterns[0];

  for (const pattern of journeyPatterns) {
    const result = pattern.evaluate(features);
    if (result.matches && result.confidence > bestMatch.confidence) {
      bestMatch = result;
      bestPattern = pattern;
    }
  }

  // If nothing matched well, build a generic journey
  if (!bestMatch.matches || bestMatch.confidence === 0) {
    const genericSteps = [
      { id: "landing", type: "page", label: "Landing Page", order: 0 }
    ];
    if (features.ctaCount > 0) genericSteps.push({ id: "cta", type: "cta", label: "Call to Action", order: 1 });

    return {
      steps: genericSteps,
      journeyType: "Generic Browse",
      entryPoint: "Homepage",
      primaryConversionPoint: features.ctaTexts[0] || null,
      journeyLength: genericSteps.length,
      confidence: computeConfidence(
        [createEvidence("generic_fallback", "journey_builder", 0.3)], 1
      )
    };
  }

  return {
    steps: bestMatch.steps,
    journeyType: bestMatch.journeyType,
    entryPoint: "Homepage",
    primaryConversionPoint: features.ctaTexts[0] || null,
    journeyLength: bestMatch.steps.length,
    confidence: computeConfidence(
      [createEvidence(`matched_pattern: ${bestPattern.id}`, "journey_rules", bestMatch.confidence)], 1
    )
  };
}
