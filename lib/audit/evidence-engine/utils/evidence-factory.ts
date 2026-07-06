// ═══════════════════════════════════════════════════════════════════════════════
// Evidence Factory
//
// Helpers for creating evidence objects with deterministic IDs.
// ═══════════════════════════════════════════════════════════════════════════════

import type { Evidence, EvidenceCategory, EvidenceType, EvidenceSource } from "../types";

export interface CreateEvidenceParams {
  id: string; // Deterministic ID part (e.g. "primary_cta.present")
  category: EvidenceCategory;
  type: EvidenceType;
  title: string;
  description?: string;
  confidence?: number;
  sources: EvidenceSource[];
  page?: string;
  selector?: string;
  factIds?: string[];
  factReferences?: any[];
  relatedComponents?: string[];
  relationships?: string[];
  tags?: string[];
}

export function createEvidence(params: CreateEvidenceParams): Evidence {
  // Ensure the ID is namespaced by category deterministically
  const categoryPrefix = params.category.toLowerCase();
  const deterministicId = params.id.startsWith(`${categoryPrefix}.`) 
    ? params.id 
    : `${categoryPrefix}.${params.id}`;

  return {
    id: deterministicId,
    category: params.category,
    type: params.type,
    title: params.title,
    description: params.description,
    confidence: params.confidence ?? 1.0,
    sources: params.sources,
    page: params.page || "Homepage", // Default to homepage for now
    selector: params.selector,
    factIds: params.factIds || [],
    factReferences: params.factReferences || [],
    relatedComponents: params.relatedComponents || [],
    relationships: params.relationships || [],
    collectedAt: new Date().toISOString(),
    tags: params.tags || []
  };
}
