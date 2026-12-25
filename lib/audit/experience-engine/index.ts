// ═══════════════════════════════════════════════════════════════════════════════
// Experience Intelligence Engine — Orchestrator (Sprint P4.2)
// ═══════════════════════════════════════════════════════════════════════════════

import { getKnowledgeProfile } from "./profiles.ts";
import { evaluateExperienceRules } from "./rules.ts";
import { detectRootCauses } from "./root-causes.ts";
import type { ExperienceInput, ExperienceReport } from "./types.ts";

export * from "./types.ts";
export { getKnowledgeProfile, KNOWLEDGE_PROFILES } from "./profiles.ts";
export { EXPERIENCE_RULES } from "./rules.ts";
export { detectRootCauses } from "./root-causes.ts";
export {
  computeExperienceScores,
  experienceFindingToUnifiedFinding,
  mergeActionableFindings,
} from "./scores.ts";
export type { ExperiencePillarScores } from "./scores.ts";

export const EXPERIENCE_ENGINE_VERSION = "1.0.0";

export function evaluateExperience(input: ExperienceInput): ExperienceReport {
  const profile = getKnowledgeProfile(input.siteType);
  const findings = evaluateExperienceRules(input, profile);
  const rootCauses = detectRootCauses(findings, input.isJsShell);

  const counts = { passed: 0, warn: 0, fail: 0, unknown: 0 };
  for (const f of findings) {
    if (f.status === "pass") counts.passed++;
    else if (f.status === "warn") counts.warn++;
    else if (f.status === "fail") counts.fail++;
    else counts.unknown++;
  }

  const coverageNote = input.isJsShell
    ? "This page rendered as a client-side JS shell in raw HTML; some UX checks reflect only the initial HTML shell."
    : null;

  return {
    engineVersion: EXPERIENCE_ENGINE_VERSION,
    generatedAt: new Date().toISOString(),
    profile: {
      siteType: profile.siteType,
      label: profile.label,
    },
    coverageNote,
    findings,
    rootCauses,
    counts,
  };
}
