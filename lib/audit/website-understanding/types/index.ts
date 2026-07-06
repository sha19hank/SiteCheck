// ═══════════════════════════════════════════════════════════════════════════════
// Website Understanding Engine — Type Contracts
// Sprint 2B — Milestone 2
//
// These types define the canonical output of the Website Understanding Engine.
// The WebsiteUnderstanding interface is backwards-compatible with the legacy
// interface in types/index.ts — all existing fields are preserved, new fields
// are added alongside them.
// ═══════════════════════════════════════════════════════════════════════════════

import type { WebsiteType } from "@/types";

// ─── Evidence ────────────────────────────────────────────────────────────────

export interface Evidence {
  signal: string;
  source: string;
  weight: number;
}

// ─── Confidence ──────────────────────────────────────────────────────────────

export interface ConfidenceResult {
  score: number; // 0–1
  tier: "HIGH" | "MEDIUM" | "LOW";
  evidence: Evidence[];
}

// ─── Extracted Features ──────────────────────────────────────────────────────

export interface ExtractedFeatures {
  // Component presence
  hasPricing: boolean;
  hasTestimonials: boolean;
  hasContactForm: boolean;
  hasFooter: boolean;
  hasNavigation: boolean;
  hasSocialLinks: boolean;
  hasTrustBadges: boolean;
  hasAboutPage: boolean;
  hasPrivacyPolicy: boolean;
  hasAddress: boolean;
  hasPhone: boolean;
  hasEmail: boolean;

  // Component counts
  ctaCount: number;
  formCount: number;
  imageCount: number;
  navLinkCount: number;
  internalLinkCount: number;

  // Content signals
  wordCount: number;
  headingCount: number;
  h1Count: number;
  h2Count: number;
  h3Count: number;

  // Densities (derived)
  contentDensity: "low" | "medium" | "high";
  imageDensity: "low" | "medium" | "high";
  ctaDensity: "low" | "medium" | "high";

  // CTA text signals
  ctaTexts: string[];
  loginDetected: boolean;
  signupDetected: boolean;
  demoDetected: boolean;
  trialDetected: boolean;
  cartDetected: boolean;
  bookingDetected: boolean;

  // Navigation signals
  navLinks: string[];
  pricingInNav: boolean;
  aboutInNav: boolean;
  blogInNav: boolean;
  docsInNav: boolean;
  loginInNav: boolean;
  contactInNav: boolean;

  // Heading hierarchy
  headingHierarchyValid: boolean;

  // Structured data signals
  structuredDataTypes: string[];
  hasStructuredData: boolean;

  // Performance
  performanceScore: number;
  lcpSeconds: number;
  clsScore: number;

  // Page type from scraper (raw signal, not our classification)
  scraperPageType: string;

  // Title and description
  title: string | null;
  metaDescription: string | null;
}

// ─── Site Identity ───────────────────────────────────────────────────────────

export interface SiteIdentity {
  domain: string;
  brandName: string;
  websiteName: string;
  language: string;
  detectedPlatform: string;
  homepageType: string;
  brandSignals: string[];
  confidence: ConfidenceResult;
}

// ─── Structure Profile ───────────────────────────────────────────────────────

export interface StructureProfile {
  heroPresent: boolean;
  sectionsDetected: string[];
  pageLayout: string;
  contentSections: number;
  confidence: ConfidenceResult;
}

// ─── Content Profile ─────────────────────────────────────────────────────────

export interface ContentProfile {
  informationDensity: "low" | "medium" | "high";
  visualDensity: "low" | "medium" | "high";
  headingHierarchy: "valid" | "invalid" | "missing";
  readingComplexity: "simple" | "moderate" | "complex";
  contentDepth: "shallow" | "moderate" | "deep";
  wordCount: number;
  imageCount: number;
  headingCount: number;
  confidence: ConfidenceResult;
}

// ─── Navigation Profile ──────────────────────────────────────────────────────

export interface NavigationProfile {
  primaryNavPresent: boolean;
  primaryNavLinks: string[];
  footerNavPresent: boolean;
  navigationDepth: number;
  internalLinkCount: number;
  confidence: ConfidenceResult;
}

// ─── Conversion Profile ──────────────────────────────────────────────────────

export interface ConversionProfile {
  primaryCTA: string | null;
  secondaryCTAs: string[];
  formCount: number;
  hasNewsletter: boolean;
  hasPricingFlow: boolean;
  hasContactFlow: boolean;
  hasLoginFlow: boolean;
  hasSignupFlow: boolean;
  hasDemoFlow: boolean;
  hasTrialFlow: boolean;
  hasCartFlow: boolean;
  hasBookingFlow: boolean;
  confidence: ConfidenceResult;
}

// ─── Trust Profile ───────────────────────────────────────────────────────────

export interface TrustProfile {
  hasTestimonials: boolean;
  hasTrustBadges: boolean;
  hasPrivacyPolicy: boolean;
  hasAboutPage: boolean;
  hasContactInfo: boolean;
  hasSocialProof: boolean;
  hasAddress: boolean;
  hasPhone: boolean;
  hasEmail: boolean;
  trustSignalCount: number;
  confidence: ConfidenceResult;
}

// ─── Technical Profile ───────────────────────────────────────────────────────

export interface TechnicalProfile {
  hasViewport: boolean;
  hasStructuredData: boolean;
  structuredDataTypes: string[];
  metadataCompleteness: "complete" | "partial" | "missing";
  performanceTier: "fast" | "moderate" | "slow";
  confidence: ConfidenceResult;
}

// ─── User Journey ────────────────────────────────────────────────────────────

export interface JourneyStep {
  id: string;
  type: string;
  label: string;
  order: number;
}

export interface UserJourneyProfile {
  steps: JourneyStep[];
  journeyType: string;
  entryPoint: string;
  primaryConversionPoint: string | null;
  journeyLength: number;
  confidence: ConfidenceResult;
}

// ─── Relationship Graph ──────────────────────────────────────────────────────

export interface RelationshipNode {
  id: string;
  type: string;
  label: string;
}

export type RelationshipType =
  | "leads_to"
  | "supports"
  | "contains"
  | "references"
  | "depends_on"
  | "located_after"
  | "located_before"
  | "shares_section";

export interface RelationshipEdge {
  from: string;
  to: string;
  relationship: RelationshipType;
}

export interface RelationshipGraph {
  nodes: RelationshipNode[];
  edges: RelationshipEdge[];
}

// ─── Classification Result ───────────────────────────────────────────────────

export interface ClassificationCandidate {
  type: WebsiteType;
  confidence: number;
  matchedSignals: string[];
  missingSignals: string[];
}

export interface ClassificationResult {
  primary: ClassificationCandidate;
  alternatives: ClassificationCandidate[];
}

export interface PurposeClassificationResult {
  primary: string;
  confidence: number;
  matchedSignals: string[];
  missingSignals: string[];
  alternatives: { purpose: string; confidence: number }[];
}

// ─── Diagnostics ─────────────────────────────────────────────────────────────

export interface UnderstandingDiagnostics {
  warnings: string[];
  limitations: string[];
  unknowns: string[];
  missingEvidence: string[];
  assumptions: string[];
  lowConfidenceAreas: string[];
  conflictingSignals: string[];
}

// ─── Rule Types ──────────────────────────────────────────────────────────────

export interface DeterministicRule {
  id: string;
  name: string;
  description: string;
  evaluate: (features: ExtractedFeatures) => {
    matches: boolean;
    matchedSignals: string[];
    missingSignals: string[];
    confidence: number;
  };
}

// ─── Extended WebsiteUnderstanding ───────────────────────────────────────────
// Backwards-compatible: preserves all fields from the legacy interface in
// types/index.ts (WebsiteUnderstanding) so downstream consumers
// (reconcileClassification, generateGrowthReport, generateConsultantReport)
// continue to work without modification.

export interface WebsiteUnderstandingV2 {
  // --- Legacy backwards-compatible fields ---
  proposedWebsiteType: WebsiteType;
  platformType: string;
  websiteType: WebsiteType;
  businessModel: string;
  primaryGoal: string;
  targetAudience: string;
  pagePurpose: string;
  monetizationModel: string;
  valuePropositionRaw: string;
  valuePropositionNormalized: string;
  customerJourneyStage: string;
  confidence: number;
  evidence: string[];

  // --- Sprint 2B additions ---
  id: string;
  engineVersion: string;
  parserVersion: string;
  generatedAt: string;

  siteIdentity: SiteIdentity;
  structure: StructureProfile;
  content: ContentProfile;
  navigation: NavigationProfile;
  userJourney: UserJourneyProfile;
  conversion: ConversionProfile;
  trust: TrustProfile;
  technical: TechnicalProfile;
  relationships: RelationshipGraph;
  classification: ClassificationResult;
  purposeClassification: PurposeClassificationResult;

  features: ExtractedFeatures;

  diagnostics: UnderstandingDiagnostics;
}
