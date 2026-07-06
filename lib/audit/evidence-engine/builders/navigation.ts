// ═══════════════════════════════════════════════════════════════════════════════
// Navigation Evidence Builder
// ═══════════════════════════════════════════════════════════════════════════════

import type { StructuralFacts } from "../../structural-parser/types";
import type { WebsiteUnderstandingV2 } from "../../website-understanding/types";
import type { Evidence } from "../types";
import { createEvidence } from "../utils/evidence-factory";

export function buildNavigationEvidence(facts: StructuralFacts, understanding: WebsiteUnderstandingV2): Evidence[] {
  const evidence: Evidence[] = [];
  const sources: ("StructuralFacts" | "WebsiteUnderstanding")[] = ["WebsiteUnderstanding", "StructuralFacts"];
  const nav = understanding.navigation;

  // Primary Navigation
  evidence.push(createEvidence({
    id: nav.primaryNavPresent ? "primary.present" : "primary.absent",
    category: "Navigation",
    type: nav.primaryNavPresent ? "Presence" : "Absence",
    title: nav.primaryNavPresent ? "Primary navigation present" : "No primary navigation detected",
    confidence: nav.confidence.score,
    sources,
    tags: ["navigation", "header"]
  }));

  // Footer Navigation
  evidence.push(createEvidence({
    id: nav.footerNavPresent ? "footer.present" : "footer.absent",
    category: "Navigation",
    type: nav.footerNavPresent ? "Presence" : "Absence",
    title: nav.footerNavPresent ? "Footer navigation present" : "No footer navigation detected",
    confidence: nav.confidence.score,
    sources,
    tags: ["navigation", "footer"]
  }));

  // Nav metrics
  if (nav.primaryNavPresent) {
    evidence.push(createEvidence({
      id: "link_count.metric",
      category: "Navigation",
      type: "Metric",
      title: `Navigation contains ${nav.primaryNavLinks.length} links`,
      confidence: nav.confidence.score,
      sources,
      tags: ["navigation", "links"]
    }));
  }

  return evidence;
}
