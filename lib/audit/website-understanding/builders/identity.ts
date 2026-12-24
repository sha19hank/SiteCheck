// ═══════════════════════════════════════════════════════════════════════════════
// Site Identity Builder
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExtractedFeatures, SiteIdentity, ClassificationResult, Evidence } from "../types";
import type { StructuralFacts } from "../../structural-parser/types";
import { createEvidence, computeConfidence } from "../utils/evidence";

export function buildIdentity(facts: StructuralFacts, features: ExtractedFeatures, classification: ClassificationResult): SiteIdentity {
  const evidence: Evidence[] = [];
  const domain = facts.site.domain.value;

  // Brand name: derive from title (supports |, -, –, —, ·, ~, :) or domain
  let brandName = domain;
  if (features.title) {
    const titleParts = features.title.split(/\s*[-|–—·~:]\s*/);
    const first = titleParts[0]?.trim();
    if (first && first.length >= 2 && first.length < 32) {
      brandName = first;
      evidence.push(createEvidence(`brand_from_title: ${brandName}`, "title", 1));
    }
  }

  // Brand signals
  const brandSignals: string[] = [];
  if (features.title) brandSignals.push("Title present");
  if (features.metaDescription) brandSignals.push("Meta description present");
  if (features.hasNavigation) brandSignals.push("Navigation present");
  if (features.hasFooter) brandSignals.push("Footer present");
  if (features.hasSocialLinks) brandSignals.push("Social links present");

  // Detected platform
  let detectedPlatform = "N/A";
  const structuredTypes = features.structuredDataTypes.map(t => t.toLowerCase());
  if (structuredTypes.includes("softwareapplication")) detectedPlatform = "Software Platform";
  else if (structuredTypes.includes("product")) detectedPlatform = "Product Platform";
  else if (structuredTypes.includes("organization")) detectedPlatform = "Organization";
  else if (structuredTypes.includes("localbusiness")) detectedPlatform = "Local Business";

  // Homepage type
  let homepageType = "General";
  if (features.ctaCount > 0 && features.hasPricing) homepageType = "Product Landing";
  else if (features.ctaCount > 0 && features.hasContactForm) homepageType = "Lead Capture";
  else if (features.contentDensity === "high") homepageType = "Content Hub";
  else if (features.imageDensity === "high") homepageType = "Visual Showcase";

  evidence.push(createEvidence(`domain: ${domain}`, "structural_facts", 1));
  if (brandSignals.length > 3) evidence.push(createEvidence("strong_brand_presence", "features", 1));

  return {
    domain,
    brandName,
    websiteName: brandName,
    language: "en", // Not yet detectable from structural facts
    detectedPlatform,
    homepageType,
    brandSignals,
    confidence: computeConfidence(evidence, 3)
  };
}
