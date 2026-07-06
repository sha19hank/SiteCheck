// ═══════════════════════════════════════════════════════════════════════════════
// Trust Evidence Builder
// ═══════════════════════════════════════════════════════════════════════════════

import type { StructuralFacts } from "../../structural-parser/types";
import type { WebsiteUnderstandingV2 } from "../../website-understanding/types";
import type { Evidence } from "../types";
import { createEvidence } from "../utils/evidence-factory";

export function buildTrustEvidence(facts: StructuralFacts, understanding: WebsiteUnderstandingV2): Evidence[] {
  const evidence: Evidence[] = [];
  const sources: ("StructuralFacts" | "WebsiteUnderstanding")[] = ["WebsiteUnderstanding"];
  const trust = understanding.trust;

  const trustSignals = [
    { key: "hasTestimonials", name: "testimonials" },
    { key: "hasTrustBadges", name: "trust_badges" },
    { key: "hasPrivacyPolicy", name: "privacy_policy" },
    { key: "hasAboutPage", name: "about_page" },
    { key: "hasContactInfo", name: "contact_info" },
    { key: "hasSocialProof", name: "social_proof" }
  ];

  for (const signal of trustSignals) {
    const isPresent = (trust as any)[signal.key];
    evidence.push(createEvidence({
      id: `${signal.name}.${isPresent ? "present" : "absent"}`,
      category: "Trust",
      type: isPresent ? "Presence" : "Absence",
      title: `${signal.name.replace("_", " ")} ${isPresent ? "present" : "missing"}`,
      confidence: trust.confidence.score,
      sources,
      tags: ["trust", signal.name]
    }));
  }

  return evidence;
}
