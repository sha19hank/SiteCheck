// ═══════════════════════════════════════════════════════════════════════════════
// Conversion Analyzer
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExtractedFeatures, ConversionProfile, Evidence } from "../types";
import { createEvidence, computeConfidence } from "../utils/evidence";

const STRONG_ACTION_RE = /\b(get started|start now|start free|sign up|signup|try free|try now|book now|book ticket|buy ticket|browse events|explore events|host an event|contact sales|book a demo|request a demo|shop now|add to cart|create account|join free)\b/i;
const WEAK_UTILITY_RE = /\b(send message|submit|request an invite|close|cancel|dismiss|accept|cookie|learn more|read more|see more|view all|back|next|prev|ok)\b/i;

export function selectPrimaryCta(ctaTexts: string[]): string | null {
  if (ctaTexts.length === 0) return null;
  let best = ctaTexts[0];
  let bestScore = -999;

  for (let i = 0; i < ctaTexts.length; i++) {
    const raw = ctaTexts[i].trim();
    if (!raw || raw.length > 36) continue;
    let score = Math.max(0, 6 - i); // modest DOM-order tie-breaker (hero usually earlier)
    if (STRONG_ACTION_RE.test(raw)) score += 20;
    if (WEAK_UTILITY_RE.test(raw)) score -= 18;
    if (raw.length <= 20) score += 2;
    if (score > bestScore) {
      bestScore = score;
      best = raw;
    }
  }
  return best;
}

export function analyzeConversion(features: ExtractedFeatures): ConversionProfile {
  const evidence: Evidence[] = [];

  const primaryCTA = selectPrimaryCta(features.ctaTexts);
  const secondaryCTAs = features.ctaTexts.filter(t => t !== primaryCTA).slice(0, 3);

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
