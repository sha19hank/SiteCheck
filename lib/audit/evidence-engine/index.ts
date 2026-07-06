// ═══════════════════════════════════════════════════════════════════════════════
// Evidence Engine Orchestrator
// ═══════════════════════════════════════════════════════════════════════════════

import type { StructuralFacts } from "../structural-parser/types";
import type { WebsiteUnderstandingV2 } from "../website-understanding/types";
import type { EvidenceGraph, Evidence, EvidenceCategory } from "./types";

import { buildIdentityEvidence } from "./builders/identity";
import { buildStructureEvidence } from "./builders/structure";
import { buildNavigationEvidence } from "./builders/navigation";
import { buildContentEvidence } from "./builders/content";
import { buildConversionEvidence } from "./builders/conversion";
import { buildTrustEvidence } from "./builders/trust";
import { buildTechnicalEvidence } from "./builders/technical";
import { buildJourneyEvidence } from "./builders/journey";
import { buildRelationshipsEvidence } from "./builders/relationships";
import { buildCoverage } from "./builders/coverage";
import { validateEvidenceGraph } from "./validators";

const ENGINE_VERSION = "1.0.0";

export function buildEvidenceGraph(facts: StructuralFacts, understanding: WebsiteUnderstandingV2): EvidenceGraph {
  
  // 1. Collect all evidence from builders
  const allEvidence: Evidence[] = [
    ...buildIdentityEvidence(facts, understanding),
    ...buildStructureEvidence(facts, understanding),
    ...buildNavigationEvidence(facts, understanding),
    ...buildContentEvidence(facts, understanding),
    ...buildConversionEvidence(facts, understanding),
    ...buildTrustEvidence(facts, understanding),
    ...buildTechnicalEvidence(facts, understanding),
    ...buildJourneyEvidence(facts, understanding),
    ...buildRelationshipsEvidence(facts, understanding),
  ];

  // 2. Build Category Map
  const categories = {} as Record<EvidenceCategory, string[]>;
  for (const ev of allEvidence) {
    if (!categories[ev.category]) {
      categories[ev.category] = [];
    }
    categories[ev.category].push(ev.id);
  }

  // 3. Build Indexes for O(1) lookups
  const indexes = {
    byCategory: {} as Record<EvidenceCategory, Evidence[]>,
    byFact: {} as Record<string, Evidence[]>,
    byComponent: {} as Record<string, Evidence[]>
  };

  for (const ev of allEvidence) {
    // By Category
    if (!indexes.byCategory[ev.category]) indexes.byCategory[ev.category] = [];
    indexes.byCategory[ev.category].push(ev);

    // By Fact
    if (ev.factIds) {
      for (const factId of ev.factIds) {
        if (!indexes.byFact[factId]) indexes.byFact[factId] = [];
        indexes.byFact[factId].push(ev);
      }
    }

    // By Component
    if (ev.relatedComponents) {
      for (const compId of ev.relatedComponents) {
        if (!indexes.byComponent[compId]) indexes.byComponent[compId] = [];
        indexes.byComponent[compId].push(ev);
      }
    }
  }

  // 4. Calculate Coverage
  const coverage = buildCoverage(allEvidence);

  // 5. Assemble Graph
  const graph: EvidenceGraph = {
    metadata: {
      generatedAt: new Date().toISOString(),
      engineVersion: ENGINE_VERSION,
      totalEvidence: allEvidence.length
    },
    evidence: allEvidence,
    categories,
    coverage,
    indexes,
    diagnostics: {
      warnings: [],
      limitations: [],
      unknowns: [],
      conflictingEvidence: [],
      lowConfidenceEvidence: []
    }
  };

  // 6. Validate
  return validateEvidenceGraph(graph);
}
