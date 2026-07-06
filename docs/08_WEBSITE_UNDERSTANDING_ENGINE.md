# 08 Website Understanding Engine

## Purpose

The Website Understanding Engine is the first intelligence layer in the SiteCheck pipeline (Milestone 2 — Sprint 2B). It transforms deterministic `StructuralFacts` into a rich `WebsiteUnderstanding` object — the canonical "mental model" of a website.

Its sole responsibility is to answer: **"What kind of website is this, how is it structured, and how does a user interact with it?"**

It does **not** evaluate, score, recommend, or judge. That belongs to later milestones.

## Pipeline

```
StructuralFacts
    │
    ▼
Feature Extraction    ← Flat, reusable signal extraction
    │
    ▼
Classifiers           ← Site Type + Purpose (rule-based)
    │
    ▼
Analyzers             ← Structure, Content, Nav, Conversion, Trust, Technical
    │
    ▼
Relationship Graph    ← Component co-occurrence graph
    │
    ▼
Builders              ← Identity + User Journey
    │
    ▼
Validators            ← Diagnostics, consistency checks
    │
    ▼
WebsiteUnderstanding
```

## Input

`StructuralFacts` from Sprint 2A's Structural Parser. The engine never inspects raw HTML, DOM, or scraper output.

## Output

`WebsiteUnderstandingV2` — a backwards-compatible extension of the legacy `WebsiteUnderstanding` interface. All existing fields are preserved. New fields added:

- `siteIdentity` — Domain, brand, platform, homepage type
- `structure` — Page layout, sections detected
- `content` — Density, hierarchy, reading complexity
- `navigation` — Nav links, depth, footer
- `conversion` — CTAs, forms, flows (signup, demo, trial, cart, booking)
- `trust` — Testimonials, badges, privacy, contact info
- `technical` — Metadata completeness, performance tier, structured data
- `userJourney` — Modeled user flow with steps
- `relationships` — Component relationship graph (nodes + edges)
- `classification` — Full result with matched/missing signals and alternatives
- `purposeClassification` — Primary purpose with evidence
- `features` — The extracted feature vector
- `diagnostics` — Warnings, limitations, unknowns, assumptions, conflicts

## Feature Extraction

The feature extraction layer (`features/index.ts`) transforms `StructuralFacts` into a flat `ExtractedFeatures` object. This prevents every classifier and analyzer from independently re-deriving the same boolean checks. Features include:

- Component presence (pricing, testimonials, forms, footer, navigation, etc.)
- Component counts (CTAs, forms, images, nav links)
- Content densities (low/medium/high)
- CTA text signal detection (login, signup, demo, trial, cart, booking)
- Navigation signal detection (pricing in nav, about in nav, docs in nav, etc.)
- Heading hierarchy validity
- Structured data presence

## Classification Rules

All classification rules live in `rules/`. They are declarative — each rule is a pure function that evaluates `ExtractedFeatures` and returns:

- `matches: boolean`
- `matchedSignals: string[]`
- `missingSignals: string[]`
- `confidence: number`

### Site Type Rules (`rules/site-type.rules.ts`)

| Type | Key Signals |
|------|-------------|
| SaaS | Pricing + Login/Signup, Trial/Demo CTAs, Docs in nav |
| E-commerce | Cart/Shop CTAs, Pricing without auth |
| Agency | Service + Contact form, Portfolio signals |
| Blog | High content + No pricing, Blog in nav |
| Portfolio | High image density + No pricing |
| Local Business | Phone/Address + Booking |
| Creator | Social links + Content |
| Marketplace | Pricing + Cart + Login |
| Community | Auth flow + No pricing |
| Nonprofit | Donate CTA |

### Purpose Rules (`rules/purpose.rules.ts`)

Lead Generation, Direct Sales, Brand Awareness, Audience Building, User Acquisition.

### Journey Rules (`rules/journey.rules.ts`)

SaaS Signup, Lead Generation, E-commerce Purchase, Content Engagement, Booking.

## Relationship Graph

The relationship graph models structural component connections using rich edge types:

- `leads_to` — Component A leads users to Component B
- `supports` — Component A provides evidence for Component B
- `contains` — Component A contains Component B
- `references` — Component A links/references Component B
- `depends_on` — Component A requires Component B
- `located_after` / `located_before` — Spatial ordering
- `shares_section` — Components in the same section

## Confidence

Every major profile exposes its own `ConfidenceResult`:
```typescript
{ score: number; tier: "HIGH" | "MEDIUM" | "LOW"; evidence: Evidence[] }
```

Profiles with confidence: Identity, Structure, Content, Navigation, Conversion, Trust, Technical, User Journey.

## Diagnostics

The diagnostics object captures:
- `warnings` — Non-critical issues
- `limitations` — Known gaps in the engine
- `unknowns` — Things we couldn't determine
- `missingEvidence` — Expected signals that weren't found
- `assumptions` — Explicit assumptions made
- `lowConfidenceAreas` — Profiles with LOW confidence tier
- `conflictingSignals` — Cases where two classifications are close in confidence

## Future Consumers

- **Evidence Engine (Milestone 3)**: Consumes `relationships` graph and `features`.
- **UX Intelligence (Milestone 4)**: Consumes `structure`, `navigation`, and `userJourney`.
- **Recommendation Engine (Milestone 5)**: Consumes `classification`, `conversion`, and `trust`.
- **Report Composer**: Consumes `siteIdentity` and `content` for contextual framing.

## Limitations

- Single-page crawl — understanding is based on homepage only.
- Language detection not yet implemented (assumed English).
- Video, FAQ, newsletter form, and accessibility metrics not detectable with current scraper.
- Component locations/selectors are not yet populated from structural parser.

## Architecture

```
lib/audit/website-understanding/
├── index.ts              ← Orchestrator
├── index.legacy.ts       ← Preserved legacy LLM engine (deprecated)
├── types/
│   └── index.ts          ← All type contracts
├── features/
│   └── index.ts          ← Feature extraction
├── rules/
│   ├── site-type.rules.ts
│   ├── purpose.rules.ts
│   └── journey.rules.ts
├── classifiers/
│   ├── site-type.ts
│   └── purpose.ts
├── analyzers/
│   ├── structure.ts
│   ├── content.ts
│   ├── navigation.ts
│   ├── conversion.ts
│   ├── trust.ts
│   ├── technical.ts
│   └── relationships.ts
├── builders/
│   ├── identity.ts
│   └── journey.ts
├── validators/
│   └── index.ts
└── utils/
    └── evidence.ts
```
