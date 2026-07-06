// ═══════════════════════════════════════════════════════════════════════════════
// Relationships Evidence Builder
//
// Converts the structural RelationshipGraph into reusable Evidence facts.
// ═══════════════════════════════════════════════════════════════════════════════

import type { StructuralFacts } from "../../structural-parser/types";
import type { WebsiteUnderstandingV2 } from "../../website-understanding/types";
import type { Evidence } from "../types";
import { createEvidence } from "../utils/evidence-factory";

export function buildRelationshipsEvidence(facts: StructuralFacts, understanding: WebsiteUnderstandingV2): Evidence[] {
  const evidence: Evidence[] = [];
  const sources: ("WebsiteUnderstanding")[] = ["WebsiteUnderstanding"];
  const graph = understanding.relationships;

  // Node existence lookup
  const nodeLabel = (id: string) => {
    const node = graph.nodes.find(n => n.id === id);
    return node ? node.label : id;
  };

  for (const edge of graph.edges) {
    const fromLabel = nodeLabel(edge.from);
    const toLabel = nodeLabel(edge.to);
    
    let title = "";
    let type: Evidence["type"] = "Relationship";
    
    switch (edge.relationship) {
      case "leads_to":
        title = `${fromLabel} leads to ${toLabel}`;
        type = "Sequence";
        break;
      case "supports":
        title = `${fromLabel} supports ${toLabel}`;
        break;
      case "contains":
        title = `${fromLabel} contains ${toLabel}`;
        break;
      case "references":
        title = `${fromLabel} links to ${toLabel}`;
        break;
      case "depends_on":
        title = `${fromLabel} depends on ${toLabel}`;
        break;
      case "located_before":
        title = `${fromLabel} precedes ${toLabel}`;
        type = "Sequence";
        break;
      case "located_after":
        title = `${fromLabel} follows ${toLabel}`;
        type = "Sequence";
        break;
      case "shares_section":
        title = `${fromLabel} shares section with ${toLabel}`;
        break;
    }

    evidence.push(createEvidence({
      id: `${edge.from}_${edge.relationship}_${edge.to}`,
      category: "Relationships",
      type,
      title,
      confidence: 0.9, // Structural relationship derived confidence
      sources,
      relatedComponents: [edge.from, edge.to],
      tags: ["relationship", edge.relationship]
    }));
  }

  return evidence;
}
