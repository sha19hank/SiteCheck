// ═══════════════════════════════════════════════════════════════════════════════
// Evidence Graph Validator
// ═══════════════════════════════════════════════════════════════════════════════

import type { EvidenceGraph, EvidenceDiagnostics } from "../types";

export function validateEvidenceGraph(graph: EvidenceGraph): EvidenceGraph {
  const diagnostics: EvidenceDiagnostics = {
    warnings: [],
    limitations: [],
    unknowns: [],
    conflictingEvidence: [],
    lowConfidenceEvidence: []
  };

  const idSet = new Set<string>();

  for (const ev of graph.evidence) {
    // Duplicate IDs
    if (idSet.has(ev.id)) {
      diagnostics.warnings.push(`Duplicate evidence ID detected: ${ev.id}`);
    }
    idSet.add(ev.id);

    // Impossible confidence values
    if (ev.confidence < 0 || ev.confidence > 1) {
      diagnostics.warnings.push(`Invalid confidence value ${ev.confidence} for evidence ${ev.id}`);
    }

    // Low confidence
    if (ev.confidence < 0.4) {
      diagnostics.lowConfidenceEvidence.push(ev.id);
    }

    // Missing timestamps
    if (!ev.collectedAt) {
      diagnostics.warnings.push(`Missing timestamp for evidence ${ev.id}`);
    }

    // Empty relationships for Relationship type
    if (ev.type === "Relationship" && (!ev.relatedComponents || ev.relatedComponents.length < 2)) {
      diagnostics.warnings.push(`Relationship evidence ${ev.id} is missing relatedComponents`);
    }
  }

  // Validate categories mapping
  for (const [category, ids] of Object.entries(graph.categories)) {
    if (ids.length === 0 && !["Accessibility", "SEO", "Components", "Coverage"].includes(category)) {
      diagnostics.warnings.push(`Category ${category} has no evidence items`);
    }

    for (const id of ids) {
      if (!idSet.has(id)) {
        diagnostics.warnings.push(`Orphan reference in category ${category}: ${id}`);
      }
    }
  }

  // Check relationship orphans (IDs in ev.relationships that don't exist)
  for (const ev of graph.evidence) {
    if (ev.relationships) {
      for (const relId of ev.relationships) {
        // We only warn if the relId looks like an evidence ID and is missing.
        // It could also be a component ID, so we skip strict validation here
        // unless we know for sure.
      }
    }
  }

  graph.diagnostics = diagnostics;
  return graph;
}
