// ═══════════════════════════════════════════════════════════════════════════════
// Trust Analyzer
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExtractedFeatures, TrustProfile, Evidence } from "../types";
import { createEvidence, computeConfidence } from "../utils/evidence";

export function analyzeTrust(features: ExtractedFeatures): TrustProfile {
  const evidence: Evidence[] = [];
  let trustSignalCount = 0;

  if (features.hasTestimonials) { trustSignalCount++; evidence.push(createEvidence("testimonials", "features", 1)); }
  if (features.hasTrustBadges) { trustSignalCount++; evidence.push(createEvidence("trust_badges", "features", 1)); }
  if (features.hasPrivacyPolicy) { trustSignalCount++; evidence.push(createEvidence("privacy_policy", "features", 1)); }
  if (features.hasAboutPage) { trustSignalCount++; evidence.push(createEvidence("about_page", "features", 1)); }
  if (features.hasPhone || features.hasEmail || features.hasAddress) { trustSignalCount++; evidence.push(createEvidence("contact_info", "features", 1)); }
  if (features.hasSocialLinks) { trustSignalCount++; evidence.push(createEvidence("social_links", "features", 0.5)); }

  const hasSocialProof = features.hasTestimonials || features.hasTrustBadges;
  const hasContactInfo = features.hasPhone || features.hasEmail || features.hasAddress || features.hasContactForm;

  return {
    hasTestimonials: features.hasTestimonials,
    hasTrustBadges: features.hasTrustBadges,
    hasPrivacyPolicy: features.hasPrivacyPolicy,
    hasAboutPage: features.hasAboutPage,
    hasContactInfo,
    hasSocialProof,
    hasAddress: features.hasAddress,
    hasPhone: features.hasPhone,
    hasEmail: features.hasEmail,
    trustSignalCount,
    confidence: computeConfidence(evidence, 5)
  };
}
