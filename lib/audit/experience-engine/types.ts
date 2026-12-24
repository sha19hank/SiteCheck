// ═══════════════════════════════════════════════════════════════════════════════
// Experience Intelligence Engine — Type Contracts (Sprint P4.2)
//
// Pure deterministic, site-type-aware UX critique for indie SaaS, vibe-coders,
// event/ticket platforms, e-commerce, agencies, creators, blogs & local sites.
// Zero LLM calls. Every finding cites concrete measured signals + a fixPrompt.
// ═══════════════════════════════════════════════════════════════════════════════

export type ExperiencePillar = "clarity" | "navigation" | "conversion" | "trust";
export type ExperienceLevel = "error" | "warning" | "notice";
export type ExperienceStatus = "pass" | "warn" | "fail" | "unknown";

export interface KnowledgeProfile {
  siteType: string;
  label: string;
  /** Signals that matter most for this site type (used for prioritization & gating). */
  expectsPricing: boolean;
  expectsAuth: boolean;
  expectsTestimonials: boolean;
  expectsTrustBadges: boolean;
  expectsPrivacyLink: boolean;
  expectsContactPath: boolean;
  expectsAboutPage: boolean;
  idealNavRange: [number, number];
  minReadableWords: number;
  strongCtaExamples: string[];
}

export interface ExperienceInput {
  url: string;
  siteType: string;
  businessModel?: string | null;
  title: string | null;
  metaDescription: string | null;
  h1s: string[];
  h2Count: number;
  wordCount: number;
  isJsShell: boolean;
  navLinks: string[];
  internalLinksCount: number;
  ctaTexts: string[];
  primaryCTA: string | null;
  formCount: number;
  formFieldCount: number;
  hasPricing: boolean;
  hasTestimonials: boolean;
  hasTrustBadges: boolean;
  hasPrivacyPolicy: boolean;
  hasAboutPage: boolean;
  hasContactForm: boolean;
  hasPhone: boolean;
  hasEmail: boolean;
  hasAddress: boolean;
  hasSocialLinks: boolean;
  hasFooter: boolean;
  hasOpenGraph: boolean;
  loginDetected: boolean;
  signupDetected: boolean;
  imageCount: number;
}

export interface ExperienceFinding {
  id: string;
  ruleId: string;
  pillar: ExperiencePillar;
  level: ExperienceLevel;
  status: ExperienceStatus;
  title: string;
  observation: string;
  whyItMatters: string;
  fix: string;
  fixPrompt: string;
  profileRelevance: "high" | "medium" | "low";
}

export interface ExperienceRootCause {
  id: string;
  title: string;
  description: string;
  affectedPillars: ExperiencePillar[];
  supportingRuleIds: string[];
  confidence: "high" | "medium";
}

export interface ExperienceReport {
  engineVersion: string;
  generatedAt: string;
  profile: {
    siteType: string;
    label: string;
  };
  coverageNote: string | null;
  findings: ExperienceFinding[];
  rootCauses: ExperienceRootCause[];
  counts: {
    passed: number;
    warn: number;
    fail: number;
    unknown: number;
  };
}
