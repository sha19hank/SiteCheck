// ═══════════════════════════════════════════════════════════════════════════════
// Conversion Analyzer
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExtractedFeatures, ConversionProfile, Evidence } from "../types";
import { createEvidence, computeConfidence } from "../utils/evidence";

export function analyzeConversion(features: ExtractedFeatures): ConversionProfile {
  const evidence: Evidence[] = [];

  const primaryCTA = features.ctaTexts.length > 0 ? features.ctaTexts[0] : null;
  const secondaryCTAs = features.ctaTexts.slice(1, 4);

  if (primaryCTA) evidence.push(createEvidence(`primary_cta: ${primaryCTA}`, "features", 1));
  if (features.formCount > 0) evidence.push(createEvidence(`form_count_${features.formCount}`, "features", 1));
  if (features.hasPricing) evidence.push(createEvidence("pricing_flow", "features", 1));
  if (features.signupDetected) evidence.push(createEvidence("signup_flow", "features", 1));
  if (features.loginDetected) evidence.push(createEvidence("login_flow", "features", 0.5));

  return {
    primaryCTA,
    secondaryCTAs,
    formCount: features.formCount,
    hasNewsletter: features.formCount > 0 && !features.hasContactForm,
    hasPricingFlow: features.hasPricing,
    hasContactFlow: features.hasContactForm,
    hasLoginFlow: features.loginDetected,
    hasSignupFlow: features.signupDetected,
    hasDemoFlow: features.demoDetected,
    hasTrialFlow: features.trialDetected,
    hasCartFlow: features.cartDetected,
    hasBookingFlow: features.bookingDetected,
    confidence: computeConfidence(evidence, 4)
  };
}
