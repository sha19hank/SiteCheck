// ═══════════════════════════════════════════════════════════════════════════════
// Content Evidence Builder
// ═══════════════════════════════════════════════════════════════════════════════

import type { StructuralFacts } from "../../structural-parser/types";
import type { WebsiteUnderstandingV2 } from "../../website-understanding/types";
import type { Evidence } from "../types";
import { createEvidence } from "../utils/evidence-factory";

export function buildContentEvidence(facts: StructuralFacts, understanding: WebsiteUnderstandingV2): Evidence[] {
  const evidence: Evidence[] = [];
  const sources: ("StructuralFacts" | "WebsiteUnderstanding")[] = ["WebsiteUnderstanding"];
  const content = understanding.content;

  evidence.push(createEvidence({
    id: "density.metric",
    category: "Content",
    type: "Metric",
    title: `Content density is ${content.informationDensity}`,
    description: `Word count: ${content.wordCount}`,
    confidence: content.confidence.score,
    sources,
    tags: ["content", content.informationDensity]
  }));

  evidence.push(createEvidence({
    id: "hierarchy.pattern",
    category: "Content",
    type: "Pattern",
    title: content.headingHierarchy === "valid" ? "Heading hierarchy is valid" : "Heading hierarchy is invalid/missing",
    confidence: content.confidence.score,
    sources,
    tags: ["headings", content.headingHierarchy]
  }));

  evidence.push(createEvidence({
    id: "depth.metric",
    category: "Content",
    type: "Metric",
    title: `Content depth is ${content.contentDepth}`,
    confidence: content.confidence.score,
    sources,
    tags: ["depth", content.contentDepth]
  }));

  return evidence;
}
