// ═══════════════════════════════════════════════════════════════════════════════
// Conversion Evidence Builder
// ═══════════════════════════════════════════════════════════════════════════════

import type { StructuralFacts } from "../../structural-parser/types";
import type { WebsiteUnderstandingV2 } from "../../website-understanding/types";
import type { Evidence } from "../types";
import { createEvidence } from "../utils/evidence-factory";

export function buildConversionEvidence(facts: StructuralFacts, understanding: WebsiteUnderstandingV2): Evidence[] {
  const evidence: Evidence[] = [];
  const sources: ("StructuralFacts" | "WebsiteUnderstanding")[] = ["WebsiteUnderstanding", "StructuralFacts"];
  const conversion = understanding.conversion;

  if (conversion.primaryCTA) {
    evidence.push(createEvidence({
      id: "primary_cta.present",
      category: "Conversion",
      type: "Presence",
      title: `Primary CTA detected: "${conversion.primaryCTA}"`,
      confidence: conversion.confidence.score,
      sources,
      tags: ["cta", "primary"]
    }));
  } else {
    evidence.push(createEvidence({
      id: "primary_cta.absent",
      category: "Conversion",
      type: "Absence",
      title: "No primary CTA detected",
      confidence: conversion.confidence.score,
      sources,
      tags: ["cta", "primary"]
    }));
  }

  // Flows — emit detected flows always, and absent flows ONLY when relevant to the site type
  const siteType = String(understanding.websiteType || "unknown").toLowerCase();
  const relevantAbsentFlows = new Set<string>(["pricing", "contact", "signup", "login"]);
  if (siteType === "saas") {
    relevantAbsentFlows.add("demo");
    relevantAbsentFlows.add("trial");
  } else if (siteType === "ecommerce" || siteType === "marketplace") {
    relevantAbsentFlows.add("cart");
    relevantAbsentFlows.add("booking");
  } else if (siteType === "local_business" || siteType === "agency") {
    relevantAbsentFlows.add("booking");
  }

  const flows = [
    { key: "hasPricingFlow", name: "pricing" },
    { key: "hasContactFlow", name: "contact" },
    { key: "hasLoginFlow", name: "login" },
    { key: "hasSignupFlow", name: "signup" },
    { key: "hasDemoFlow", name: "demo" },
    { key: "hasTrialFlow", name: "trial" },
    { key: "hasCartFlow", name: "cart" },
    { key: "hasBookingFlow", name: "booking" }
  ];

  for (const flow of flows) {
    const isPresent = Boolean((conversion as any)[flow.key]);
    if (!isPresent && !relevantAbsentFlows.has(flow.name)) continue;
    evidence.push(createEvidence({
      id: `${flow.name}_flow.${isPresent ? "present" : "absent"}`,
      category: "Conversion",
      type: isPresent ? "Presence" : "Absence",
      title: `${flow.name} flow ${isPresent ? "detected" : "missing"}`,
      confidence: conversion.confidence.score,
      sources,
      tags: ["flow", flow.name]
    }));
  }

  // Forms
  if (conversion.formCount > 0) {
    evidence.push(createEvidence({
      id: "forms.present",
      category: "Conversion",
      type: "Presence",
      title: `${conversion.formCount} form(s) detected`,
      confidence: conversion.confidence.score,
      sources,
      tags: ["forms"]
    }));
  } else {
    evidence.push(createEvidence({
      id: "forms.absent",
      category: "Conversion",
      type: "Absence",
      title: "No forms detected",
      confidence: conversion.confidence.score,
      sources,
      tags: ["forms"]
    }));
  }

  return evidence;
}
