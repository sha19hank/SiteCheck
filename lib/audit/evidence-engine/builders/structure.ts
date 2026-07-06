// ═══════════════════════════════════════════════════════════════════════════════
// Structure Evidence Builder
// ═══════════════════════════════════════════════════════════════════════════════

import type { StructuralFacts } from "../../structural-parser/types";
import type { WebsiteUnderstandingV2 } from "../../website-understanding/types";
import type { Evidence } from "../types";
import { createEvidence } from "../utils/evidence-factory";

export function buildStructureEvidence(facts: StructuralFacts, understanding: WebsiteUnderstandingV2): Evidence[] {
  const evidence: Evidence[] = [];
  const sources: ("WebsiteUnderstanding")[] = ["WebsiteUnderstanding"];
  const structure = understanding.structure;

  // Hero Section
  evidence.push(createEvidence({
    id: structure.heroPresent ? "hero.present" : "hero.absent",
    category: "Structure",
    type: structure.heroPresent ? "Presence" : "Absence",
    title: structure.heroPresent ? "Hero section present" : "No distinct hero section detected",
    confidence: structure.confidence.score,
    sources,
    tags: ["layout", "hero"]
  }));

  // Layout complexity
  evidence.push(createEvidence({
    id: `layout.${structure.pageLayout}`,
    category: "Structure",
    type: "Pattern",
    title: `Page layout is ${structure.pageLayout}`,
    description: `Detected ${structure.contentSections} major structural sections.`,
    confidence: structure.confidence.score,
    sources,
    tags: ["layout", structure.pageLayout]
  }));

  // Section Presence
  for (const section of structure.sectionsDetected) {
    evidence.push(createEvidence({
      id: `section.${section.toLowerCase().replace(/[\s/]/g, "_")}.present`,
      category: "Structure",
      type: "Presence",
      title: `${section} section is present`,
      confidence: structure.confidence.score,
      sources,
      tags: ["section"]
    }));
  }

  return evidence;
}
