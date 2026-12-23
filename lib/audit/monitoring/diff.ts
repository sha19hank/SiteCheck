// ═══════════════════════════════════════════════════════════════════════════════
// Crawl Comparison & Diff Engine (Sprint P2.3)
//
// Compares two TechnicalHealthReports honestly:
//  - A check that turned `unknown` (failed load / timeout) is NEVER marked "fixed"!
//  - Different ruleVersions are flagged explicitly as not directly comparable.
//  - Lab score deltas inside ±2 points are treated as run-to-run variance.
// ═══════════════════════════════════════════════════════════════════════════════

import type { Finding, TechnicalHealthReport } from "../technical-health/types.ts";

export type DiffBucketItem = {
  ruleId: string;
  title: string;
  level: Finding["level"];
  category: string;
  previousStatus: Finding["status"];
  currentStatus: Finding["status"];
  previousPagesAffected: number;
  currentPagesAffected: number;
  previousUrls: string[];
  currentUrls: string[];
};

export interface CrawlDiffResult {
  comparable: boolean;
  ruleVersionChanged: boolean;
  previousRuleVersion: string;
  currentRuleVersion: string;
  previousScore: number | null;
  currentScore: number | null;
  scoreDelta: number | null;
  scoreTrend: "improved" | "regressed" | "unchanged" | "unavailable";
  resolved: DiffBucketItem[];
  newIssues: DiffBucketItem[];
  regressed: DiffBucketItem[];
  persistent: DiffBucketItem[];
  /** Checks that were failing/warning before but are now `unknown` (NOT fixed!). */
  unverified: DiffBucketItem[];
  summary: {
    resolvedCount: number;
    newCount: number;
    regressedCount: number;
    persistentCount: number;
    unverifiedCount: number;
  };
}

function isIssue(status: Finding["status"]): boolean {
  return status === "fail" || status === "warn";
}

function toItem(prev: Finding, curr: Finding): DiffBucketItem {
  return {
    ruleId: curr.ruleId,
    title: curr.title,
    level: curr.level,
    category: curr.category,
    previousStatus: prev.status,
    currentStatus: curr.status,
    previousPagesAffected: prev.pagesAffected,
    currentPagesAffected: curr.pagesAffected,
    previousUrls: prev.affectedUrls,
    currentUrls: curr.affectedUrls,
  };
}

export function diffTechnicalHealth(
  previous: TechnicalHealthReport,
  current: TechnicalHealthReport,
  scoreTolerance = 2
): CrawlDiffResult {
  const prevByRule = new Map(previous.findings.map(f => [f.ruleId, f]));
  const currByRule = new Map(current.findings.map(f => [f.ruleId, f]));

  const resolved: DiffBucketItem[] = [];
  const newIssues: DiffBucketItem[] = [];
  const regressed: DiffBucketItem[] = [];
  const persistent: DiffBucketItem[] = [];
  const unverified: DiffBucketItem[] = [];

  for (const [ruleId, curr] of currByRule.entries()) {
    const prev = prevByRule.get(ruleId);
    if (!prev) {
      if (isIssue(curr.status)) {
        newIssues.push({
          ruleId: curr.ruleId,
          title: curr.title,
          level: curr.level,
          category: curr.category,
          previousStatus: "unknown",
          currentStatus: curr.status,
          previousPagesAffected: 0,
          currentPagesAffected: curr.pagesAffected,
          previousUrls: [],
          currentUrls: curr.affectedUrls,
        });
      }
      continue;
    }

    const prevWasIssue = isIssue(prev.status);
    const currIsIssue = isIssue(curr.status);

    if (prevWasIssue && curr.status === "unknown") {
      // CRITICAL: failed load or timeout MUST NEVER be reported as "resolved"!
      unverified.push(toItem(prev, curr));
    } else if (prevWasIssue && curr.status === "pass") {
      resolved.push(toItem(prev, curr));
    } else if (prev.status === "pass" && currIsIssue) {
      regressed.push(toItem(prev, curr));
    } else if (prev.status === "warn" && curr.status === "fail") {
      regressed.push(toItem(prev, curr));
    } else if (prev.status === "fail" && curr.status === "warn") {
      // Still an issue, though less severe — keep in persistent for honesty
      persistent.push(toItem(prev, curr));
    } else if (prev.status === "unknown" && currIsIssue) {
      newIssues.push(toItem(prev, curr));
    } else if (prevWasIssue && currIsIssue) {
      persistent.push(toItem(prev, curr));
    }
  }

  const ruleVersionChanged = previous.ruleVersion !== current.ruleVersion;
  const previousScore = previous.siteHealthScore.score;
  const currentScore = current.siteHealthScore.score;
  const comparable = !ruleVersionChanged && previousScore !== null && currentScore !== null;

  let scoreDelta: number | null = null;
  let scoreTrend: CrawlDiffResult["scoreTrend"] = "unavailable";

  if (previousScore !== null && currentScore !== null) {
    scoreDelta = currentScore - previousScore;
    if (ruleVersionChanged) {
      scoreTrend = "unavailable";
    } else if (scoreDelta > scoreTolerance) {
      scoreTrend = "improved";
    } else if (scoreDelta < -scoreTolerance) {
      scoreTrend = "regressed";
    } else {
      scoreTrend = "unchanged";
    }
  }

  return {
    comparable,
    ruleVersionChanged,
    previousRuleVersion: previous.ruleVersion,
    currentRuleVersion: current.ruleVersion,
    previousScore,
    currentScore,
    scoreDelta,
    scoreTrend,
    resolved,
    newIssues,
    regressed,
    persistent,
    unverified,
    summary: {
      resolvedCount: resolved.length,
      newCount: newIssues.length,
      regressedCount: regressed.length,
      persistentCount: persistent.length,
      unverifiedCount: unverified.length,
    },
  };
}

/**
 * Returns true when a diff contains actionable regressions or new errors worth emailing.
 */
export function shouldSendAlertEmail(diff: CrawlDiffResult): boolean {
  const hasNewError = diff.newIssues.some(i => i.level === "error");
  const hasRegression = diff.regressed.length > 0;
  return hasNewError || hasRegression;
}
