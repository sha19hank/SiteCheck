# 09 Evidence Engine

## Purpose

The Evidence Engine (Milestone 2 — Sprint 2C) is the objective observation layer of the SiteCheck pipeline. It translates findings from the `StructuralParser` and `WebsiteUnderstandingEngine` into explicit, normalized, and highly traceable `Evidence` objects.

Evidence is **not** an evaluation, score, or recommendation. It is an objective observation (e.g., "No testimonials present"). Importance and severity are determined by downstream intelligence engines based on the specific website context.

## Design Philosophy

- **No Scoring or Severity**: The Evidence Engine does not judge if an observation is "good" or "bad". (Severity, INFO, WARNING, CRITICAL have been explicitly removed).
- **Fully Deterministic IDs**: IDs are consistent across runs (e.g., `trust.testimonials.absent`), avoiding runtime dependency.
- **Explicit Sources**: Every piece of evidence traces back to a clear origin (`StructuralFacts` or `WebsiteUnderstanding`). The nebulous "Inferred" source is forbidden.
- **Rich Traceability**: Retains full fact references where practical, preserving maximum information.
- **Presence AND Absence**: Category builders are responsible for documenting what is *missing* as thoroughly as what is present.

## Pipeline

```
StructuralFacts + WebsiteUnderstanding
    │
    ▼
Builders              ← Identity, Structure, Navigation, Content, Conversion,
                      ← Trust, Technical, Journey, Relationships
    │
    ▼
CoverageBuilder       ← Computes expected vs. available signals per category
    │
    ▼
Indexes               ← Fast-access lookups (byCategory, byFact, byComponent)
    │
    ▼
Validators            ← Enforces uniqueness, IDs, and valid references
    │
    ▼
EvidenceGraph         ← Canonical output
```

## Evidence Schema

An `Evidence` object explicitly lacks subjective interpretation:

```typescript
interface Evidence {
  id: string;                 // Deterministic ID
  category: EvidenceCategory; 
  type: EvidenceType;         
  title: string;              // Objective description
  description?: string;
  confidence: number;
  sources: EvidenceSource[];
  // ... traceability fields (factReferences, relatedComponents, etc.)
}
```

## How Future Engines Consume Evidence

The `EvidenceGraph` serves as the foundational data source for all subsequent pipelines. **Downstream engines MUST NOT read `StructuralFacts` or `WebsiteUnderstanding` directly.**

### 1. UX Intelligence Engine (Milestone 4)
- **Consumes**: `Structure`, `Navigation`, `Journey`, `Relationships`, `Components`
- **Uses**: To evaluate how structural flow, layout sequence, and relationship graph impact cognitive load and frictionless progression.

### 2. Knowledge Models (Future)
- **Consumes**: `Identity`, `Content`, `Technical`, `Coverage`
- **Uses**: To match website profiles against established industry best practices (e.g., SaaS vs. Local Business schemas).

### 3. Recommendation Intelligence (Milestone 5)
- **Consumes**: *All Categories*, specifically `Conversion`, `Trust`, `Relationships`
- **Uses**: To combine evidence with contextual awareness (from Knowledge Models) to generate actionable growth recommendations. Importance is assigned here.

### 4. Benchmark Engine (Future)
- **Consumes**: `Performance`, `Content`, `Structure` (Metrics)
- **Uses**: To quantitatively rank the website against peers.

### 5. Report Composer (Milestone 6)
- **Consumes**: Final recommendations backed by `EvidenceGraph`
- **Uses**: Traces recommendations back to specific `Evidence` IDs to present the "Why" directly to the user (e.g., "We recommend adding trust signals because [trust.testimonials.absent] was detected").

## Coverage

The Evidence Engine tracks its own thoroughness using `CoverageResult`. This enables downstream engines to know *why* evidence is missing (was it not checked, or was it truly absent?).

## Extensions
To add a new signal to the Evidence Engine:
1. Update the appropriate builder in `builders/`.
2. Add the expected ID prefix to `builders/coverage.ts`.
3. The Validator and Indexes will automatically process the new evidence.
