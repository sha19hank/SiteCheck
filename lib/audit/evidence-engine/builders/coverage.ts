// ═══════════════════════════════════════════════════════════════════════════════
// Coverage Builder
// ═══════════════════════════════════════════════════════════════════════════════

import type { Evidence, EvidenceCategory, CoverageResult } from "../types";

// Expected signals per category (for coverage calculation)
const EXPECTED_SIGNALS: Record<EvidenceCategory, string[]> = {
  Identity: ["domain.present", "platform.present"],
  Structure: ["hero.present", "layout."], // Prefix matching
  Navigation: ["primary.", "footer.", "link_count.metric"],
  Content: ["density.metric", "hierarchy.pattern", "depth.metric"],
  Conversion: ["primary_cta.", "forms."],
  Trust: ["testimonials.", "privacy_policy.", "contact_info."],
  Technical: ["viewport.present", "structured_data.", "metadata.", "performance."],
  Performance: ["performance."],
  Journey: ["pattern."],
  Components: [],
  Relationships: [], // Variable based on graph
  Coverage: [],
  Accessibility: [],
  SEO: []
};

export function buildCoverage(evidence: Evidence[]): Record<EvidenceCategory, CoverageResult> {
  const results = {} as Record<EvidenceCategory, CoverageResult>;
  const categories = Object.keys(EXPECTED_SIGNALS) as EvidenceCategory[];

  for (const category of categories) {
    const expected = EXPECTED_SIGNALS[category];
    if (expected.length === 0) {
      // For dynamic or reserved categories, coverage is N/A (100%)
      results[category] = {
        category,
        availableSignals: 0,
        expectedSignals: 0,
        coveragePercentage: 100,
        missingSignals: []
      };
      continue;
    }

    const categoryEvidence = evidence.filter(e => e.category === category);
    const missingSignals: string[] = [];
    let available = 0;

    for (const exp of expected) {
      // Check if any evidence ID starts with or matches the expected signal prefix
      const match = categoryEvidence.some(e => e.id.includes(exp) && e.type !== "Absence");
      if (match) {
        available++;
      } else {
        missingSignals.push(exp.replace(".", "")); // Clean up prefix dot
      }
    }

    const coveragePercentage = Math.round((available / expected.length) * 100);

    results[category] = {
      category,
      availableSignals: available,
      expectedSignals: expected.length,
      coveragePercentage,
      missingSignals
    };
  }

  return results;
}
