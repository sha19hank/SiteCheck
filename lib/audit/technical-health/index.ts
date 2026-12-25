// ═══════════════════════════════════════════════════════════════════════════════
// Technical Health Evaluator & Check Registry (Sprint P1.2)
//
// Runs every registered deterministic check rule, builds canonical Finding
// objects (with copy-paste fixPrompts), and computes the Site Health Score.
// ═══════════════════════════════════════════════════════════════════════════════

import { CHECK_RULE_VERSION } from "./types.ts";
import type {
  CheckDefinition,
  Finding,
  TechnicalHealthContext,
  TechnicalHealthReport,
} from "./types.ts";
import { calculateSiteHealthScore, LEVEL_WEIGHTS } from "./score.ts";
import { enrichFixPrompt } from "./prompt-enricher.ts";
import { adaptTextForFramework } from "../framework-detect.ts";
import { SECURITY_EXPOSURE_RULES } from "./rules/security-exposure.rules.ts";
import { CRAWLABILITY_RULES } from "./rules/crawlability.rules.ts";
import { ON_PAGE_RULES } from "./rules/on-page.rules.ts";
import { PERFORMANCE_QUALITY_RULES } from "./rules/performance-quality.rules.ts";

export * from "./types.ts";
export { calculateSiteHealthScore, LEVEL_WEIGHTS } from "./score.ts";
export { enrichFixPrompt, MAX_PROMPT_AFFECTED_URLS } from "./prompt-enricher.ts";
export { evaluateSiteWideChecks, buildPageExplorerRows, computeInboundCounts } from "./site-wide.ts";
export type { PageExplorerRow } from "./site-wide.ts";

/**
 * Merges additional site-wide findings into a TechnicalHealthReport and
 * deterministically recomputes counts, category tallies, and Site Health Score.
 */
export function mergeSiteWideFindings(
  base: TechnicalHealthReport,
  siteWideFindings: Finding[]
): TechnicalHealthReport {
  if (siteWideFindings.length === 0) return base;

  const existingIds = new Set(base.findings.map(f => f.ruleId));
  const newSiteWide = siteWideFindings.filter(f => !existingIds.has(f.ruleId));
  const siteMissingCanonActive = [...base.findings, ...newSiteWide].some(
    f => f.ruleId === "site.missing_canonicals" && (f.status === "fail" || f.status === "warn")
  );
  // Deduplicate: don't list both single-page `onpage.canonical` AND site-wide `site.missing_canonicals`
  const merged = [
    ...base.findings.filter(f => !(siteMissingCanonActive && f.ruleId === "onpage.canonical")),
    ...newSiteWide,
  ];

  const counts = { errors: 0, warnings: 0, notices: 0, passed: 0, unknown: 0, exposureIssues: 0 };
  const byCategory: TechnicalHealthReport["byCategory"] = {};

  for (const f of merged) {
    if (!byCategory[f.category]) {
      byCategory[f.category] = { passed: 0, warn: 0, fail: 0, unknown: 0 };
    }
    if (f.status === "pass") {
      counts.passed++;
      byCategory[f.category].passed++;
    } else if (f.status === "unknown") {
      counts.unknown++;
      byCategory[f.category].unknown++;
    } else {
      if (f.status === "fail") byCategory[f.category].fail++;
      else byCategory[f.category].warn++;
      if (f.level === "error") counts.errors++;
      else if (f.level === "warning") counts.warnings++;
      else counts.notices++;
      if (f.category === "security_exposure") counts.exposureIssues++;
    }
  }

  return {
    ...base,
    findings: merged,
    counts,
    byCategory,
    siteHealthScore: calculateSiteHealthScore(merged, 0.5, CHECK_RULE_VERSION),
  };
}

export const CHECK_REGISTRY: CheckDefinition[] = [
  ...SECURITY_EXPOSURE_RULES,
  ...CRAWLABILITY_RULES,
  ...ON_PAGE_RULES,
  ...PERFORMANCE_QUALITY_RULES,
];

export function evaluateTechnicalHealth(ctx: TechnicalHealthContext): TechnicalHealthReport {
  const framework = ctx.framework ?? ctx.collectors.framework ?? null;
  const findings: Finding[] = CHECK_REGISTRY.map((rule) => {
    const res = rule.evaluate(ctx);
    const level = res.levelOverride ?? rule.level;
    const affectedUrls = res.affectedUrls ?? (res.status === "fail" || res.status === "warn" ? [ctx.url] : []);
    const pagesEvaluated = res.pagesEvaluated ?? (rule.scope === "page" ? (res.status === "unknown" ? 0 : 1) : 1);
    const pagesAffected = res.pagesAffected ?? (res.status === "fail" || res.status === "warn" ? 1 : 0);
    const adaptedFix = adaptTextForFramework(rule.fix, framework);
    const adaptedBasePrompt = adaptTextForFramework(rule.fixPrompt, framework);

    return {
      id: `finding.${rule.ruleId}`,
      domain: "technical",
      category: rule.category,
      scope: rule.scope,
      status: res.status,
      level,
      title: rule.title,
      observation: res.observation,
      measuredValue: res.measuredValue,
      threshold: rule.threshold,
      evidenceIds: res.evidenceIds ?? [],
      affectedUrls,
      pagesEvaluated,
      pagesAffected,
      confidence: res.confidence ?? (res.status === "unknown" ? 0 : 1),
      coverage: res.coverage ?? (res.status === "unknown" ? 0 : 1),
      whyItMatters: rule.whyItMatters,
      fix: adaptedFix,
      fixPrompt: enrichFixPrompt({
        basePrompt: adaptedBasePrompt,
        status: res.status,
        observation: res.observation,
        measuredValue: res.measuredValue,
        threshold: rule.threshold,
        affectedUrls,
        details: res.promptDetails,
      }),
      howToVerify: rule.howToVerify,
      ruleId: rule.ruleId,
      ruleVersion: rule.ruleVersion,
    };
  });

  const siteHealthScore = calculateSiteHealthScore(findings, 0.5, CHECK_RULE_VERSION);

  const counts = {
    errors: 0,
    warnings: 0,
    notices: 0,
    passed: 0,
    unknown: 0,
    exposureIssues: 0,
  };

  const byCategory: TechnicalHealthReport["byCategory"] = {};

  for (const f of findings) {
    if (!byCategory[f.category]) {
      byCategory[f.category] = { passed: 0, warn: 0, fail: 0, unknown: 0 };
    }
    if (f.status === "pass") {
      counts.passed++;
      byCategory[f.category].passed++;
    } else if (f.status === "unknown") {
      counts.unknown++;
      byCategory[f.category].unknown++;
    } else {
      if (f.status === "fail") byCategory[f.category].fail++;
      else byCategory[f.category].warn++;

      if (f.level === "error") counts.errors++;
      else if (f.level === "warning") counts.warnings++;
      else counts.notices++;

      if (f.category === "security_exposure") {
        counts.exposureIssues++;
      }
    }
  }

  return {
    ruleVersion: CHECK_RULE_VERSION,
    generatedAt: new Date().toISOString(),
    siteHealthScore,
    findings,
    counts,
    byCategory,
    framework: framework ?? undefined,
  };
}
