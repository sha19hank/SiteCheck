# Engineering Guide (v3.1)

## Core Rules
1. **Zero LLM calls** in core engines. Deterministic TypeScript only.
2. **No fabricated data.** Unknown/unavailable external APIs stay `unknown`/`null`, never guessed numbers or hardcoded `pass`.
3. **SSRF guard on every network hop.** Always use `assertSafeUrl` / `safeFetch` from `lib/security/url-guard.ts`.
4. **Never store raw secrets.** Passive exposure checks must redact matches before returning or storing findings.
5. **Server-side entitlements only.** Filter locked data before serializing JSON or PDFs.
6. **Pure, testable modules.** Prefer injectable collaborators and pure rules so `npm test` runs fast with zero network mocks.
7. **Verify beyond compilation.** Run both `npm test` and `npx tsc --noEmit` on every sprint.

## Key Conventions
- Files: `kebab-case.ts`
- Relative imports in testable `lib/` modules use `.ts` extensions and `import type` so Node 22 `--experimental-strip-types` executes `tests/*.test.ts` directly with zero extra dependencies.
- Check rules live under `lib/audit/technical-health/rules/` with explicit `ruleId`, `ruleVersion`, `level`, `scope`, `whyItMatters`, `fix`, `fixPrompt`, and `howToVerify`.

## Extension Points
- **New technical/exposure check:** Add rule entry in `lib/audit/technical-health/rules/*.rules.ts`.
- **New site collector:** Add module under `lib/audit/collectors/` that fails gracefully and never throws into the main audit pipeline.
- **New background job kind:** Extend `JobKind` in `lib/jobs/types.ts`, migration check constraint, and `worker/index.ts`.
- **Tests & fixtures:** Add to `tests/*.test.ts` and `tests/fixtures/`.

See [MASTER_PLAN_V3.md](./MASTER_PLAN_V3.md) for product & sprint boundaries.
