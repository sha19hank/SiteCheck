// ═══════════════════════════════════════════════════════════════════════════════
// Structure Analyzer
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExtractedFeatures, StructureProfile, Evidence } from "../types";
import { createEvidence, computeConfidence } from "../utils/evidence";

export function analyzeStructure(features: ExtractedFeatures): StructureProfile {
  const evidence: Evidence[] = [];
  const sectionsDetected: string[] = [];

  if (features.ctaCount > 0) { sectionsDetected.push("Hero/CTA"); evidence.push(createEvidence("cta_detected", "features", 1)); }
  if (features.hasNavigation) { sectionsDetected.push("Navigation"); evidence.push(createEvidence("navigation_detected", "features", 1)); }
  if (features.hasFooter) { sectionsDetected.push("Footer"); evidence.push(createEvidence("footer_detected", "features", 1)); }
  if (features.hasTestimonials) { sectionsDetected.push("Testimonials"); evidence.push(createEvidence("testimonials_detected", "features", 1)); }
  if (features.hasPricing) { sectionsDetected.push("Pricing"); evidence.push(createEvidence("pricing_detected", "features", 1)); }
  if (features.hasContactForm) { sectionsDetected.push("Contact Form"); evidence.push(createEvidence("contact_form_detected", "features", 1)); }
  if (features.imageCount > 5) { sectionsDetected.push("Image Gallery"); evidence.push(createEvidence("image_gallery", "features", 0.5)); }

  const heroPresent = features.ctaCount > 0 && features.headingCount > 0;

  let pageLayout = "minimal";
  if (sectionsDetected.length >= 5) pageLayout = "comprehensive";
  else if (sectionsDetected.length >= 3) pageLayout = "standard";

  return {
    heroPresent,
    sectionsDetected,
    pageLayout,
    contentSections: sectionsDetected.length,
    confidence: computeConfidence(evidence, 5)
  };
}
