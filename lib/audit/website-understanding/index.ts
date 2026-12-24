// ═══════════════════════════════════════════════════════════════════════════════
// Website Understanding Engine — Orchestrator
//
// Sprint 2B — Milestone 2
//
// Replaces the legacy LLM-based website understanding engine.
// Fully deterministic. No AI, no ML, no API calls.
//
// Pipeline:
//   StructuralFacts
//     → Feature Extraction
//     → Classification (Site Type + Purpose)
//     → Analysis (Structure, Content, Nav, Conversion, Trust, Technical)
//     → Relationship Graph
//     → Identity + Journey Builders
//     → Validation
//     → WebsiteUnderstandingV2
//
// The legacy engine is preserved in index.legacy.ts.
// ═══════════════════════════════════════════════════════════════════════════════

import type { StructuralFacts } from "../structural-parser/types";
import type { WebsiteUnderstandingV2 } from "./types";
import type { WebsiteUnderstandingResult } from "@/types";

// Pipeline stages
import { extractFeatures } from "./features";
import { classifySiteType } from "./classifiers/site-type";
import { classifyPurpose } from "./classifiers/purpose";
import { analyzeStructure } from "./analyzers/structure";
import { analyzeContent } from "./analyzers/content";
import { analyzeNavigation } from "./analyzers/navigation";
import { analyzeConversion } from "./analyzers/conversion";
import { analyzeTrust } from "./analyzers/trust";
import { analyzeTechnical } from "./analyzers/technical";
import { analyzeRelationships } from "./analyzers/relationships";
import { buildIdentity } from "./builders/identity";
import { buildJourney } from "./builders/journey";
import { validateUnderstanding } from "./validators";

const ENGINE_VERSION = "2.0.0";
const PARSER_VERSION = "1.0.0";

export function buildWebsiteUnderstanding(facts: StructuralFacts): WebsiteUnderstandingResult {
  // 1. Feature Extraction
  const features = extractFeatures(facts);

  // 2. Classification (runs on features, not raw facts)
  const siteTypeClassification = classifySiteType(features);
  const purposeClassification = classifyPurpose(features);

  // 3. Analysis (each analyzer is independent)
  const structure = analyzeStructure(features);
  const content = analyzeContent(features);
  const navigation = analyzeNavigation(features);
  const conversion = analyzeConversion(features);
  const trust = analyzeTrust(features);
  const firstPage = Object.values(facts.pages)[0];
  const hasViewport = firstPage?.technicalMetrics.hasViewport.value ?? false;
  const technical = analyzeTechnical(features, facts.performance, hasViewport);

  // 4. Relationship Graph
  const relationships = analyzeRelationships(features);

  // 5. Identity + Journey Builders
  const identity = buildIdentity(facts, features, siteTypeClassification);
  const journey = buildJourney(features);

  // 6. Derive legacy-compatible fields
  const websiteType = siteTypeClassification.primary.type;
  const primaryGoal = purposeClassification.primary;

  let businessModel = "Unknown";
  let monetizationModel = "Unknown";
  let targetAudience = "General Audience";

  const contextText = `${features.title ?? ""} ${features.metaDescription ?? ""} ${features.navLinks.join(" ")}`.toLowerCase();
  const isEventTicketing = /\b(event|ticket|ticketing|rsvp|venue)\b/.test(contextText) && /\b(book|booking|host|register|pass)\b/.test(contextText);

  if (isEventTicketing) {
    businessModel = "Event & Ticket Booking Platform";
    monetizationModel = "Ticket Sales / Event Commissions";
    targetAudience = "Event organizers, members, and ticket buyers";
  } else if (websiteType === "saas") {
    const isDevPlatform = /\b(developer|github|api|sdk|code|repository|ci\/cd|infrastructure)\b/.test(contextText);
    businessModel = isDevPlatform ? "Developer SaaS / API Platform" : "Software as a Service (B2B/B2C)";
    monetizationModel = features.hasPricing ? "Subscription / Usage-based" : "Enterprise / Custom Pricing";
    targetAudience = isDevPlatform ? "Developers, engineering teams, and businesses" : "Teams, founders, and businesses";
  } else if (websiteType === "marketplace") {
    businessModel = "Two-sided Marketplace / Platform";
    monetizationModel = "Commissions / Transaction Fees";
    targetAudience = "Buyers and sellers / organizers";
  } else if (websiteType === "ecommerce") {
    businessModel = "Direct to Consumer (D2C)";
    monetizationModel = "One-time Purchase";
    targetAudience = "Consumers";
  } else if (websiteType === "creator") {
    businessModel = "Creator / Media Brand";
    monetizationModel = "Sponsorships, Courses, or Community";
    targetAudience = "Readers, viewers, and subscribers";
  } else if (websiteType === "agency") {
    businessModel = "Service Provider / Agency";
    monetizationModel = "Services (Retainer or Project)";
    targetAudience = "Companies hiring specialists";
  } else if (websiteType === "local_business") {
    businessModel = "Local Service Business";
    monetizationModel = "Services (In-person)";
    targetAudience = "Local visitors and customers";
  } else if (websiteType === "blog") {
    businessModel = "Content / Editorial";
    monetizationModel = "Advertising or Sponsorships";
    targetAudience = "Readers and subscribers";
  } else if (websiteType === "portfolio") {
    businessModel = "Freelance / Independent";
    monetizationModel = "Services (Project-based)";
    targetAudience = "Potential clients and recruiters";
  }

  // Value proposition
  let valuePropositionRaw = "";
  if (features.metaDescription && features.metaDescription.length > 20) {
    valuePropositionRaw = features.metaDescription;
  } else if (features.title) {
    valuePropositionRaw = features.title;
  } else {
    valuePropositionRaw = "Could not deterministically extract value proposition.";
  }

  // 7. Assemble the full understanding object
  const understanding: WebsiteUnderstandingV2 = {
    // Legacy-compatible fields
    proposedWebsiteType: websiteType,
    platformType: identity.detectedPlatform,
    websiteType,
    businessModel,
    primaryGoal,
    targetAudience,
    pagePurpose: identity.homepageType,
    monetizationModel,
    valuePropositionRaw,
    valuePropositionNormalized: valuePropositionRaw,
    customerJourneyStage: "Awareness / Consideration",
    confidence: siteTypeClassification.primary.confidence,
    evidence: siteTypeClassification.primary.matchedSignals,

    // Sprint 2B additions
    id: `wu_${Date.now()}`,
    engineVersion: ENGINE_VERSION,
    parserVersion: PARSER_VERSION,
    generatedAt: new Date().toISOString(),

    siteIdentity: identity,
    structure,
    content,
    navigation,
    userJourney: journey,
    conversion,
    trust,
    technical,
    relationships,
    classification: siteTypeClassification,
    purposeClassification,
    features,

    diagnostics: {
      warnings: [],
      limitations: [],
      unknowns: [],
      missingEvidence: [],
      assumptions: [],
      lowConfidenceAreas: [],
      conflictingSignals: []
    }
  };

  // 8. Validate and populate diagnostics
  const validated = validateUnderstanding(understanding);

  return {
    data: validated as any, // Cast to legacy WebsiteUnderstanding for backwards compatibility
    log: {
      step: "website_understanding",
      status: "Success",
      fallbackUsed: false,
      aiStatus: "AI_DISABLED",
    }
  };
}

// Re-export the legacy function signature for backwards compatibility
// The old understandWebsite() is preserved in index.legacy.ts
