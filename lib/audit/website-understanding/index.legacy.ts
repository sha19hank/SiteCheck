import { ScrapedData, WebsiteUnderstanding, WebsiteUnderstandingResult, WebsiteClassification } from "../../../types";

export async function understandWebsite(
  data: ScrapedData,
  classification?: WebsiteClassification // Phase 1A classification
): Promise<WebsiteUnderstandingResult> {
  
  // ─── Deterministic Extraction (Phase 4.5) ──────────────────────────────────
  
  // Value Proposition Extraction (Priority: Meta > OG > Hero > H1+H2)
  let rawVP = "";
  if (data.metaDescription && data.metaDescription.length > 20) {
    rawVP = data.metaDescription;
  } else if (data.h1s && data.h1s.length > 0) {
    rawVP = data.h1s[0];
    if (data.h2s && data.h2s.length > 0) {
      rawVP += " - " + data.h2s[0];
    }
  } else {
    rawVP = "Could not deterministically extract value proposition.";
  }

  // Audience & Business Model inferred from Classification
  const baseType = classification?.websiteType || "unknown";
  let targetAudience = "General Audience";
  let businessModel = "Unknown";
  let monetizationModel = "Unknown";
  
  if (baseType === "saas") {
    businessModel = "Software as a Service (B2B/B2C)";
    monetizationModel = data.hasPricing ? "Subscription Tiered" : "Enterprise / Custom Pricing";
    targetAudience = "Businesses and Professionals";
  } else if (baseType === "ecommerce") {
    businessModel = "Direct to Consumer (D2C)";
    monetizationModel = "One-time Purchase";
    targetAudience = "Consumers";
  } else if (baseType === "creator") {
    businessModel = "Creator / Influencer";
    monetizationModel = "Sponsorships, Infoproducts, or Community";
    targetAudience = "Fans and Followers";
  } else if (baseType === "agency") {
    businessModel = "Service Provider / Agency";
    monetizationModel = "Services (Retainer or Project)";
    targetAudience = "Businesses needing services";
  } else if (baseType === "local_business") {
    businessModel = "Local Service Business";
    monetizationModel = "Services (In-person)";
    targetAudience = "Local Residents/Businesses";
  }
  
  const deterministicFallback: WebsiteUnderstanding = {
    proposedWebsiteType: baseType,
    platformType: classification?.platformType || "N/A",
    websiteType: baseType,
    businessModel,
    primaryGoal: data.hasPricing ? "Direct Sales/Conversion" : (data.hasContactForm ? "Lead Generation" : "Brand Awareness"),
    targetAudience,
    pagePurpose: "Homepage / Landing Page",
    monetizationModel,
    valuePropositionRaw: rawVP,
    valuePropositionNormalized: rawVP,
    customerJourneyStage: "Awareness / Consideration",
    confidence: 0.5,
    evidence: ["Extracted deterministically from metadata, H1s, and classification."]
  };

  // ─── Deterministic return (LLM calls removed per v3.1 policy) ──────────────
  return {
    data: deterministicFallback,
    log: {
      step: "website_understanding",
      status: "Success",
      fallbackUsed: false,
      aiStatus: "AI_DISABLED",
    },
  };
}
