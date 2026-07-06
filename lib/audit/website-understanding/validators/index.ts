// ═══════════════════════════════════════════════════════════════════════════════
// Website Understanding Validator
//
// Validates the final WebsiteUnderstandingV2 object and populates diagnostics.
// ═══════════════════════════════════════════════════════════════════════════════

import type { WebsiteUnderstandingV2, UnderstandingDiagnostics } from "../types";

export function validateUnderstanding(understanding: WebsiteUnderstandingV2): WebsiteUnderstandingV2 {
  const diagnostics: UnderstandingDiagnostics = {
    warnings: [],
    limitations: [],
    unknowns: [],
    missingEvidence: [],
    assumptions: [],
    lowConfidenceAreas: [],
    conflictingSignals: []
  };

  // Check classification confidence
  if (understanding.classification.primary.confidence < 0.3) {
    diagnostics.lowConfidenceAreas.push("Site type classification has very low confidence");
    diagnostics.unknowns.push(`Site type classified as "${understanding.classification.primary.type}" with only ${understanding.classification.primary.confidence} confidence`);
  }

  // Check for conflicting signals
  if (understanding.classification.alternatives.length > 0) {
    const topAlt = understanding.classification.alternatives[0];
    if (topAlt.confidence > understanding.classification.primary.confidence * 0.8) {
      diagnostics.conflictingSignals.push(
        `Primary type "${understanding.classification.primary.type}" (${understanding.classification.primary.confidence}) is close to alternative "${topAlt.type}" (${topAlt.confidence})`
      );
    }
  }

  // Check profile confidence areas
  const profiles = [
    { name: "Identity", conf: understanding.siteIdentity.confidence },
    { name: "Structure", conf: understanding.structure.confidence },
    { name: "Content", conf: understanding.content.confidence },
    { name: "Navigation", conf: understanding.navigation.confidence },
    { name: "Conversion", conf: understanding.conversion.confidence },
    { name: "Trust", conf: understanding.trust.confidence },
    { name: "Technical", conf: understanding.technical.confidence },
    { name: "User Journey", conf: understanding.userJourney.confidence },
  ];

  for (const profile of profiles) {
    if (profile.conf.tier === "LOW") {
      diagnostics.lowConfidenceAreas.push(`${profile.name} analysis has low confidence (${profile.conf.score})`);
    }
  }

  // Missing evidence checks
  if (understanding.trust.trustSignalCount === 0) {
    diagnostics.missingEvidence.push("No trust signals detected");
  }
  if (understanding.conversion.primaryCTA === null) {
    diagnostics.missingEvidence.push("No primary CTA detected");
  }
  if (understanding.relationships.nodes.length < 3) {
    diagnostics.warnings.push("Relationship graph has very few nodes — website may be too minimal for full understanding");
  }

  // Assumptions
  diagnostics.assumptions.push("Single-page crawl — understanding is based on homepage only");
  diagnostics.assumptions.push("Language assumed to be English (detection not yet implemented)");

  // Limitations
  diagnostics.limitations.push("Video content not detectable with current scraper");
  diagnostics.limitations.push("FAQ sections not detectable with current scraper");
  diagnostics.limitations.push("Newsletter forms not distinguishable from contact forms");
  diagnostics.limitations.push("Accessibility metrics not yet integrated");

  // Clamp confidence to valid range
  if (understanding.confidence < 0) understanding.confidence = 0;
  if (understanding.confidence > 1) understanding.confidence = 1;

  understanding.diagnostics = diagnostics;
  return understanding;
}
