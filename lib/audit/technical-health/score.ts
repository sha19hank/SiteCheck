// ═══════════════════════════════════════════════════════════════════════════════
// Site Health Score Formula (v3.1 §6.4)
//
// Weights: error = 5, warning = 2, notice = 0
// Pass ratio per check = (pagesEvaluated - pagesAffected) / pagesEvaluated (or 0/1 for site checks)
// Unknown checks are EXCLUDED (never counted as fails).
// Returns null when < 50% of total weighted checks could be evaluated.
// ═══════════════════════════════════════════════════════════════════════════════

import { CHECK_RULE_VERSION } from "./types.ts";
import type { CheckLevel, Finding, SiteHealthScore } from "./types.ts";

export const LEVEL_WEIGHTS: Record<CheckLevel, number> = {
  error: 5,
  warning: 2,
  notice: 0,
};

export function calculateSiteHealthScore(
  findings: Finding[],
  minCoverageRatio = 0.5,
  ruleVersion = CHECK_RULE_VERSION
): SiteHealthScore {
  let totalWeight = 0;
  let evaluatedWeight = 0;
  let weightedPassSum = 0;

  for (const f of findings) {
    const weight = LEVEL_WEIGHTS[f.level] ?? 0;
    if (weight <= 0) continue;

    totalWeight += weight;

    if (f.status === "unknown") {
      continue;
    }

    evaluatedWeight += weight;

    let passRatio = 0;
    if (f.status === "pass") {
      passRatio = 1;
    } else if (f.scope === "page" && f.pagesEvaluated > 0) {
      const passing = Math.max(0, f.pagesEvaluated - f.pagesAffected);
      passRatio = Math.min(1, passing / f.pagesEvaluated);
    } else {
      // Site-level fail or warn counts as 0 for errors, 0.5 for soft warnings
      passRatio = f.status === "warn" ? 0.5 : 0;
    }

    weightedPassSum += weight * passRatio;
  }

  const coverageRatio = totalWeight > 0 ? evaluatedWeight / totalWeight : 0;

  if (totalWeight === 0 || coverageRatio < minCoverageRatio) {
    return {
      score: null,
      evaluatedWeight,
      totalWeight,
      coverageRatio: Number(coverageRatio.toFixed(3)),
      ruleVersion,
    };
  }

  const rawScore = (100 * weightedPassSum) / evaluatedWeight;
  return {
    score: Math.round(Math.max(0, Math.min(100, rawScore))),
    evaluatedWeight,
    totalWeight,
    coverageRatio: Number(coverageRatio.toFixed(3)),
    ruleVersion,
  };
}
