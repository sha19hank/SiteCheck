// ═══════════════════════════════════════════════════════════════════════════════
// Navigation Analyzer
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExtractedFeatures, NavigationProfile, Evidence } from "../types";
import { createEvidence, computeConfidence } from "../utils/evidence";

export function analyzeNavigation(features: ExtractedFeatures): NavigationProfile {
  const evidence: Evidence[] = [];

  if (features.hasNavigation) evidence.push(createEvidence("primary_nav_present", "features", 1));
  if (features.hasFooter) evidence.push(createEvidence("footer_nav_present", "features", 1));
  if (features.navLinkCount > 0) evidence.push(createEvidence(`nav_links_${features.navLinkCount}`, "features", 1));

  // Navigation depth: estimate from nav link count
  const navigationDepth = features.navLinkCount <= 4 ? 1 : features.navLinkCount <= 8 ? 2 : 3;

  return {
    primaryNavPresent: features.hasNavigation,
    primaryNavLinks: features.navLinks,
    footerNavPresent: features.hasFooter,
    navigationDepth,
    internalLinkCount: features.internalLinkCount,
    confidence: computeConfidence(evidence, 3)
  };
}
