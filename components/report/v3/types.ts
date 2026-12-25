import type { FreeQuickWinPreview } from "@/lib/security/entitlements";
import type { ExperienceReport } from "@/lib/audit/experience-engine/types";
import type { FixTrackerMap } from "@/lib/audit/fix-tracker";

export type V3ExperienceReport = ExperienceReport;
export type V3FixTrackerMap = FixTrackerMap;

export interface V3Finding {
  id: string;
  domain: string;
  category: string;
  scope: "page" | "site";
  status: "pass" | "warn" | "fail" | "unknown";
  level: "error" | "warning" | "notice";
  title: string;
  observation: string;
  measuredValue: string | number | boolean | null;
  threshold: string;
  affectedUrls: string[];
  pagesEvaluated: number;
  pagesAffected: number;
  whyItMatters: string;
  fix: string;
  fixPrompt: string;
  howToVerify: string;
  ruleId: string;
  ruleVersion: string;
}

export interface V3TechnicalHealth {
  ruleVersion: string;
  generatedAt: string;
  siteHealthScore: {
    score: number | null;
    evaluatedWeight: number;
    totalWeight: number;
    coverageRatio: number;
    ruleVersion: string;
  };
  counts: {
    errors: number;
    warnings: number;
    notices: number;
    passed: number;
    unknown: number;
    exposureIssues: number;
  };
  byCategory: Record<string, { passed: number; warn: number; fail: number; unknown: number }>;
  framework?: { id: string; label: string };
  findings: V3Finding[];
  topQuickWins?: FreeQuickWinPreview[];
}

export interface V3PsiStrategy {
  available: boolean;
  strategy: "mobile" | "desktop";
  performanceScore: number | null;
  accessibilityScore: number | null;
  seoScore: number | null;
  bestPracticesScore: number | null;
  lcpSeconds?: number | null;
  fcpSeconds?: number | null;
  cls?: number | null;
  tbtMs?: number | null;
  speedIndexSeconds?: number | null;
  ttfbSeconds?: number | null;
  totalByteWeightKb?: number | null;
  consoleErrorsCount?: number | null;
  deprecatedApisCount?: number | null;
  topOpportunities?: Array<{ id: string; title: string; displayValue: string | null; score: number | null }>;
}

export interface V3PsiRich {
  mobile: V3PsiStrategy | null;
  desktop: V3PsiStrategy | null;
}

export interface V3CruxData {
  available: boolean;
  error?: string;
  lcpMs: { p75: number | null; category: string | null };
  inpMs: { p75: number | null; category: string | null };
  cls: { p75: number | null; category: string | null };
  formFactor: string;
}

export interface V3UnderstandingSummary {
  websiteType: string;
  primaryGoal: string;
  targetAudience: string;
  businessModel: string;
  primaryCTA: string | null;
  journeyType: string | null;
  journeySteps: string[];
  confidence: number;
  userCorrectedType: string | null;
  userCorrectedGoal: string | null;
}

export interface V3ScanScope {
  pagesDiscovered: number;
  pagesCrawled: number;
  pageLimit: number;
  status: string;
}

export interface V3EvidenceSummary {
  totalEvidence: number;
  coverage: Record<string, { availableSignals: number; expectedSignals: number; coveragePercentage: number; missingSignals: string[] }> | null;
  sample: Array<{ id: string; category: string; type: string; title: string; confidence: number; sources: string[] }>;
}

export interface V3PageRow {
  url: string;
  finalUrl: string;
  status: number | null;
  depth: number;
  source: string;
  title: string | null;
  wordCount: number;
  ttfbMs: number | null;
  redirectCount: number;
  inboundCount: number;
  outboundCount: number;
  isOrphan: boolean;
  renderedWithBrowser: boolean;
  missingAltCount: number;
  emptyAnchorCount: number;
  error: string | null;
}
