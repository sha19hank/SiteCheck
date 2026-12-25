// ═══════════════════════════════════════════════════════════════════════════════
// Canonical Finding & Check Registry Contracts (v3.1 §8.5)
//
// Severity lives HERE (never in EvidenceGraph). Every finding traces to a
// ruleId, ruleVersion, measured value, fix guide, and copy-paste fixPrompt.
// ═══════════════════════════════════════════════════════════════════════════════

import type { SiteCollectorsBundle } from "../collectors/types.ts";
import type { PageSpeedRichData } from "../pagespeed-rich.ts";
import type { FrameworkInfo } from "../framework-detect.ts";

export const CHECK_RULE_VERSION = "1.0.0";

export type CheckCategory =
  | "security_exposure"
  | "crawlability"
  | "on_page"
  | "performance"
  | "accessibility"
  | "seo"
  | "best_practices"
  | "email_trust"
  | "ai_search";

export type CheckLevel = "error" | "warning" | "notice";
export type CheckScope = "page" | "site";
export type FindingStatus = "pass" | "warn" | "fail" | "unknown";

export interface Finding {
  id: string;
  domain: "technical" | "experience";
  category: CheckCategory;
  scope: CheckScope;
  status: FindingStatus;
  level: CheckLevel;
  title: string;
  observation: string;
  measuredValue: string | number | boolean | null;
  threshold: string;
  evidenceIds: string[];
  affectedUrls: string[];
  pagesEvaluated: number;
  pagesAffected: number;
  confidence: number;
  coverage: number;
  whyItMatters: string;
  fix: string;
  /** Ready-to-copy prompt for Cursor / Codex / coding agents (zero LLM cost). */
  fixPrompt: string;
  howToVerify: string;
  ruleId: string;
  ruleVersion: string;
}

export interface RenderedPageSignals {
  h1s: string[];
  h2Count: number;
  h3Count: number;
  bodyWordCount: number;
  imageCount: number;
  isJsShell: boolean;
  renderedWithBrowser?: boolean;
}

export interface TechnicalHealthContext {
  url: string;
  domain: string;
  collectors: SiteCollectorsBundle;
  psi?: PageSpeedRichData;
  rendered?: RenderedPageSignals;
  framework?: FrameworkInfo;
}

export interface CheckEvaluation {
  status: FindingStatus;
  /** Optional dynamic level override (e.g., promote empty raw-HTML JS shell to error). */
  levelOverride?: CheckLevel;
  observation: string;
  measuredValue: string | number | boolean | null;
  affectedUrls?: string[];
  /** Optional concrete offending details appended to the copy-paste fixPrompt. */
  promptDetails?: string[];
  pagesEvaluated?: number;
  pagesAffected?: number;
  evidenceIds?: string[];
  confidence?: number;
  coverage?: number;
}

export interface CheckDefinition {
  ruleId: string;
  ruleVersion: string;
  category: CheckCategory;
  scope: CheckScope;
  level: CheckLevel;
  title: string;
  threshold: string;
  whyItMatters: string;
  fix: string;
  fixPrompt: string;
  howToVerify: string;
  evaluate: (ctx: TechnicalHealthContext) => CheckEvaluation;
}

export interface SiteHealthScore {
  /** Null when fewer than 50% of weighted checks could be evaluated. */
  score: number | null;
  evaluatedWeight: number;
  totalWeight: number;
  coverageRatio: number;
  ruleVersion: string;
}

export interface TechnicalHealthReport {
  ruleVersion: string;
  generatedAt: string;
  siteHealthScore: SiteHealthScore;
  findings: Finding[];
  counts: {
    errors: number;
    warnings: number;
    notices: number;
    passed: number;
    unknown: number;
    exposureIssues: number;
  };
  byCategory: Record<string, { passed: number; warn: number; fail: number; unknown: number }>;
  framework?: FrameworkInfo;
}
