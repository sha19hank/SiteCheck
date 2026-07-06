// ═══════════════════════════════════════════════════════════════════════════════
// Journey Evidence Builder
// ═══════════════════════════════════════════════════════════════════════════════

import type { StructuralFacts } from "../../structural-parser/types";
import type { WebsiteUnderstandingV2 } from "../../website-understanding/types";
import type { Evidence } from "../types";
import { createEvidence } from "../utils/evidence-factory";

export function buildJourneyEvidence(facts: StructuralFacts, understanding: WebsiteUnderstandingV2): Evidence[] {
  const evidence: Evidence[] = [];
  const sources: ("WebsiteUnderstanding")[] = ["WebsiteUnderstanding"];
  const journey = understanding.userJourney;

  evidence.push(createEvidence({
    id: `pattern.${journey.journeyType.toLowerCase().replace(/[\s/]/g, "_")}`,
    category: "Journey",
    type: "Pattern",
    title: `User journey pattern: ${journey.journeyType}`,
    description: `Sequence: ${journey.steps.map(s => s.label).join(" → ")}`,
    confidence: journey.confidence.score,
    sources,
    tags: ["journey", "pattern"]
  }));

  if (journey.primaryConversionPoint) {
    evidence.push(createEvidence({
      id: "conversion_point.present",
      category: "Journey",
      type: "Presence",
      title: `Primary conversion point is "${journey.primaryConversionPoint}"`,
      confidence: journey.confidence.score,
      sources,
      tags: ["journey", "conversion"]
    }));
  }

  // Add sequence evidence
  if (journey.steps.length > 1) {
    for (let i = 0; i < journey.steps.length - 1; i++) {
      const step1 = journey.steps[i];
      const step2 = journey.steps[i + 1];
      evidence.push(createEvidence({
        id: `sequence.${step1.id}_leads_to_${step2.id}`,
        category: "Journey",
        type: "Sequence",
        title: `Journey step: ${step1.label} leads to ${step2.label}`,
        confidence: journey.confidence.score,
        sources,
        tags: ["journey", "sequence"]
      }));
    }
  }

  return evidence;
}
