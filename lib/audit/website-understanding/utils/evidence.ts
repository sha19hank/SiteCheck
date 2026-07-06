// ═══════════════════════════════════════════════════════════════════════════════
// Evidence Utilities
// ═══════════════════════════════════════════════════════════════════════════════

import type { Evidence, ConfidenceResult } from "../types";

export function createEvidence(signal: string, source: string, weight: number = 1): Evidence {
  return { signal, source, weight };
}

export function computeConfidence(evidence: Evidence[], maxScore: number): ConfidenceResult {
  const total = evidence.reduce((sum, e) => sum + e.weight, 0);
  const score = Math.min(total / maxScore, 1);
  const tier = score >= 0.75 ? "HIGH" : score >= 0.45 ? "MEDIUM" : "LOW";
  return { score: Math.round(score * 100) / 100, tier, evidence };
}
