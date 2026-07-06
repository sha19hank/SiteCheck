// ═══════════════════════════════════════════════════════════════════════════════
// Identity Evidence Builder
// ═══════════════════════════════════════════════════════════════════════════════

import type { StructuralFacts } from "../../structural-parser/types";
import type { WebsiteUnderstandingV2 } from "../../website-understanding/types";
import type { Evidence } from "../types";
import { createEvidence } from "../utils/evidence-factory";

export function buildIdentityEvidence(facts: StructuralFacts, understanding: WebsiteUnderstandingV2): Evidence[] {
  const evidence: Evidence[] = [];
  const sources: ("StructuralFacts" | "WebsiteUnderstanding")[] = ["StructuralFacts", "WebsiteUnderstanding"];
  const identity = understanding.siteIdentity;

  // Domain & Brand
  evidence.push(createEvidence({
    id: "domain.present",
    category: "Identity",
    type: "Presence",
    title: `Domain is ${identity.domain}`,
    confidence: 1.0,
    sources: ["StructuralFacts"],
    factReferences: [facts.site.domain],
    tags: ["domain", "identity"]
  }));

  if (identity.brandName !== identity.domain) {
    evidence.push(createEvidence({
      id: "brand.present",
      category: "Identity",
      type: "Presence",
      title: `Brand name detected as "${identity.brandName}"`,
      confidence: identity.confidence.score,
      sources,
      tags: ["brand", "identity"]
    }));
  } else {
    evidence.push(createEvidence({
      id: "brand.absent",
      category: "Identity",
      type: "Absence",
      title: "No distinct brand name detected beyond domain",
      confidence: 1.0,
      sources,
      tags: ["brand", "identity"]
    }));
  }

  // Platform
  if (identity.detectedPlatform !== "N/A") {
    evidence.push(createEvidence({
      id: "platform.present",
      category: "Identity",
      type: "Presence",
      title: `Platform detected as "${identity.detectedPlatform}"`,
      confidence: identity.confidence.score,
      sources,
      tags: ["platform", "identity"]
    }));
  }

  return evidence;
}
