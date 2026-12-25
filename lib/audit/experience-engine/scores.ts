// ═══════════════════════════════════════════════════════════════════════════════
// Experience Pillar Score Calculator & Unified Finding Adapter (Sprint P5.4)
//
// Ensures EVERY score shown in Section 1 & Section 8 matches the exact visible
// Experience checks right below it (zero disconnect with legacy scorer.ts).
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExperienceFinding, ExperiencePillar, ExperienceReport } from "./types.ts";
import type { CheckCategory, Finding } from "../technical-health/types.ts";
import { enrichFixPrompt } from "../technical-health/prompt-enricher.ts";
import { adaptTextForFramework, type FrameworkInfo } from "../framework-detect.ts";

export interface ExperiencePillarScores {
  overall: number;
  clarity: number;
  navigation: number;
  conversion: number;
  trust: number;
}

const PILLAR_WEIGHT: Record<ExperienceFinding["level"], number> = {
  error: 3,
  warning: 2,
  notice: 1,
};

function scoreBucket(items: ExperienceFinding[]): number {
  let evaluated = 0;
  let earned = 0;
  for (const f of items) {
    if (f.status === "unknown") continue;
    const w = PILLAR_WEIGHT[f.level] ?? 1;
    evaluated += w;
    if (f.status === "pass") earned += w;
    else if (f.status === "warn") earned += w * 0.5;
  }
  if (evaluated === 0) return 0;
  return Math.round((earned / evaluated) * 100);
}

/**
 * Computes transparent proportional pillar scores directly from visible
 * Section 8 `ExperienceFinding[]`.
 */
export function computeExperienceScores(findings: ExperienceFinding[]): ExperiencePillarScores {
  const byPillar = (p: ExperiencePillar) => findings.filter(f => f.pillar === p);
  return {
    overall: scoreBucket(findings),
    clarity: scoreBucket(byPillar("clarity")),
    navigation: scoreBucket(byPillar("navigation")),
    conversion: scoreBucket(byPillar("conversion")),
    trust: scoreBucket(byPillar("trust")),
  };
}

/**
 * Converts a single actionable ExperienceFinding into the canonical Finding
 * contract so Top 3 Quick Wins, Playbook, Roadmap, Fix Tracker, and CSV
 * all treat Technical and Experience findings uniformly.
 */
export function experienceFindingToUnifiedFinding(
  ef: ExperienceFinding,
  url: string,
  framework?: FrameworkInfo | null
): Finding {
  const adaptedFix = adaptTextForFramework(ef.fix, framework);
  const adaptedPrompt = adaptTextForFramework(ef.fixPrompt, framework);
  const affectedUrls = ef.status === "fail" || ef.status === "warn" ? [url] : [];
  // Map experience pillars into existing category strings cleanly
  const category = (ef.pillar === "clarity" ? "on_page" : ef.pillar === "navigation" ? "crawlability" : "best_practices") as CheckCategory;

  return {
    id: `finding.${ef.ruleId}`,
    domain: "experience",
    category,
    scope: "page",
    status: ef.status,
    level: ef.level,
    title: ef.title,
    observation: ef.observation,
    measuredValue: ef.status,
    threshold: `Expected for profile (${ef.profileRelevance} relevance)`,
    evidenceIds: [],
    affectedUrls,
    pagesEvaluated: ef.status === "unknown" ? 0 : 1,
    pagesAffected: affectedUrls.length,
    confidence: ef.status === "unknown" ? 0 : 0.9,
    coverage: ef.status === "unknown" ? 0 : 1,
    whyItMatters: ef.whyItMatters,
    fix: adaptedFix,
    fixPrompt: enrichFixPrompt({
      basePrompt: adaptedPrompt,
      status: ef.status,
      observation: ef.observation,
      measuredValue: null,
      threshold: `Meets ${ef.pillar} best practice`,
      affectedUrls,
    }),
    howToVerify: "Re-audit this page after applying the change and verify this Experience check passes.",
    ruleId: ef.ruleId,
    ruleVersion: "1.0.0",
  };
}

/**
 * Returns ALL actionable (fail/warn) findings across both Technical Health
 * and Experience Intelligence, ranked consistently (no duplicates!).
 */
export function mergeActionableFindings(
  technicalFindings: Finding[],
  experienceReport: ExperienceReport | null | undefined,
  url: string,
  framework?: FrameworkInfo | null
): Finding[] {
  const seen = new Set<string>();
  const merged: Finding[] = [];

  for (const f of technicalFindings) {
    if (f.status !== "fail" && f.status !== "warn") continue;
    if (seen.has(f.ruleId)) continue;
    seen.add(f.ruleId);
    merged.push(f);
  }

  for (const ef of experienceReport?.findings ?? []) {
    if (ef.status !== "fail" && ef.status !== "warn") continue;
    if (seen.has(ef.ruleId)) continue;
    // Avoid repeating missing meta/OG twice when both technical + experience catch it
    if (
      ef.ruleId === "exp.value_prop_meta" &&
      (seen.has("onpage.meta_description") || seen.has("onpage.open_graph"))
    ) {
      continue;
    }
    seen.add(ef.ruleId);
    merged.push(experienceFindingToUnifiedFinding(ef, url, framework));
  }

  const levelRank: Record<string, number> = { error: 3, warning: 2, notice: 1 };
  const statusRank: Record<string, number> = { fail: 2, warn: 1 };
  const expBoost = (f: Finding) =>
    f.domain === "experience" &&
    (f.ruleId === "exp.privacy_legitimacy" || f.ruleId === "exp.social_proof")
      ? 0.5
      : 0;

  return merged.sort((a, b) => {
    const ld = (levelRank[b.level] ?? 0) - (levelRank[a.level] ?? 0);
    if (ld !== 0) return ld;
    const sd = (statusRank[b.status] ?? 0) - (statusRank[a.status] ?? 0);
    if (sd !== 0) return sd;
    return expBoost(b) - expBoost(a);
  });
}
