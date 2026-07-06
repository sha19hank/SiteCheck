// ═══════════════════════════════════════════════════════════════════════════════
// Evidence Engine Types
//
// Defines the canonical EvidenceGraph and Evidence object schemas.
// Evidence is purely objective observation. No severity, no scores, no advice.
// ═══════════════════════════════════════════════════════════════════════════════

export type EvidenceCategory =
  | "Identity"
  | "Structure"
  | "Navigation"
  | "Content"
  | "Conversion"
  | "Trust"
  | "Technical"
  | "Performance"
  | "Journey"
  | "Components"
  | "Relationships"
  | "Coverage"
  | "Accessibility" // Reserved for future
  | "SEO";          // Reserved for future

export type EvidenceType =
  | "Presence"
  | "Absence"
  | "Metric"
  | "Relationship"
  | "Sequence"
  | "Pattern"
  | "Coverage"
  | "Limitation"
  | "Derived";

export type EvidenceSource = "StructuralFacts" | "WebsiteUnderstanding";

export interface Evidence {
  /** Deterministic ID (e.g., "navigation.primary_cta.present") */
  id: string;
  category: EvidenceCategory;
  type: EvidenceType;
  /** Objective description (e.g., "Pricing link present in primary navigation") */
  title: string;
  /** Detailed objective observation */
  description?: string;
  /** 0 to 1 confidence in the observation */
  confidence: number;
  /** Explicit origins of this evidence (no "Inferred") */
  sources: EvidenceSource[];
  /** The page where this observation was made */
  page?: string;
  /** CSS selector or structural path, if applicable */
  selector?: string;
  /** IDs of related StructuralFacts for deep traceability */
  factIds?: string[];
  /** Complete original Fact objects (or subset) for immediate inspection without lookup */
  factReferences?: any[];
  /** IDs of related components from the structural model */
  relatedComponents?: string[];
  /** IDs of related evidence items or relationship graph nodes */
  relationships?: string[];
  /** ISO timestamp */
  collectedAt: string;
  /** Tags for fast filtering */
  tags: string[];
}

export interface CoverageResult {
  category: EvidenceCategory;
  availableSignals: number;
  expectedSignals: number;
  coveragePercentage: number;
  /** Explicit missing signals (e.g., ["testimonials", "privacy_policy"]) */
  missingSignals: string[];
}

export interface EvidenceDiagnostics {
  warnings: string[];
  limitations: string[];
  unknowns: string[];
  conflictingEvidence: string[];
  lowConfidenceEvidence: string[];
}

export interface EvidenceGraph {
  metadata: {
    generatedAt: string;
    engineVersion: string;
    totalEvidence: number;
  };
  /** Flat list of all evidence items */
  evidence: Evidence[];
  
  /** Category to array of Evidence IDs */
  categories: Record<EvidenceCategory, string[]>;
  
  /** Coverage calculation for each category */
  coverage: Record<EvidenceCategory, CoverageResult>;
  
  diagnostics: EvidenceDiagnostics;
  
  /** Fast-access Indexes for O(1) lookups by downstream engines */
  indexes: {
    byCategory: Record<EvidenceCategory, Evidence[]>;
    byFact: Record<string, Evidence[]>;
    byComponent: Record<string, Evidence[]>;
  };
}
