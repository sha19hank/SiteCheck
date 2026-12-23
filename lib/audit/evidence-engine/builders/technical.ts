// ═══════════════════════════════════════════════════════════════════════════════
// Technical Evidence Builder
// ═══════════════════════════════════════════════════════════════════════════════

import type { StructuralFacts } from "../../structural-parser/types";
import type { WebsiteUnderstandingV2 } from "../../website-understanding/types";
import type { Evidence } from "../types";
import { createEvidence } from "../utils/evidence-factory";

export function buildTechnicalEvidence(facts: StructuralFacts, understanding: WebsiteUnderstandingV2): Evidence[] {
  const evidence: Evidence[] = [];
  const sources: ("StructuralFacts" | "WebsiteUnderstanding")[] = ["WebsiteUnderstanding"];
  const technical = understanding.technical;

  evidence.push(createEvidence({
    id: technical.hasViewport ? "viewport.present" : "viewport.absent",
    category: "Technical",
    type: technical.hasViewport ? "Presence" : "Absence",
    title: technical.hasViewport ? "Viewport meta tag is present" : "Viewport meta tag is missing",
    confidence: technical.confidence.score,
    sources: ["StructuralFacts", "WebsiteUnderstanding"],
    tags: ["technical", "viewport"]
  }));

  evidence.push(createEvidence({
    id: technical.hasStructuredData ? "structured_data.present" : "structured_data.absent",
    category: "Technical",
    type: technical.hasStructuredData ? "Presence" : "Absence",
    title: technical.hasStructuredData ? "Structured data present" : "No structured data detected",
    confidence: technical.confidence.score,
    sources,
    tags: ["technical", "structured_data"]
  }));

  evidence.push(createEvidence({
    id: `metadata.${technical.metadataCompleteness}`,
    category: "Technical",
    type: "Metric",
    title: `Metadata completeness is ${technical.metadataCompleteness}`,
    confidence: technical.confidence.score,
    sources,
    tags: ["technical", "metadata"]
  }));

  evidence.push(createEvidence({
    id: `performance.${technical.performanceTier}`,
    category: "Performance",
    type: "Metric",
    title: `Performance tier is ${technical.performanceTier}`,
    confidence: technical.confidence.score,
    sources,
    tags: ["performance", technical.performanceTier]
  }));

  return evidence;
}
