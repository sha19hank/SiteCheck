import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  filterConsultantReport,
  filterSectionInsights,
  filterTechnicalHealth,
  filterPsiRich,
  safeCompareSignatures,
} from "../lib/security/entitlements.ts";
import { checkRateLimit } from "../lib/security/rate-limit.ts";

describe("entitlement filtering", () => {
  it("hides clarity and conversion insights for unpaid reports", () => {
    const insights = [
      { dimension: "performance", summary: "p", keyFinding: "p", positives: [], improvements: [] },
      { dimension: "trust", summary: "t", keyFinding: "t", positives: [], improvements: [] },
      { dimension: "clarity", summary: "SECRET_CLARITY", keyFinding: "c", positives: [], improvements: [] },
      { dimension: "conversion", summary: "SECRET_CONV", keyFinding: "v", positives: [], improvements: [] },
    ];
    const free = filterSectionInsights(insights as never, false);
    assert.equal(free.performance?.summary, "p");
    assert.equal(free.trust?.summary, "t");
    assert.equal(free.clarity, null);
    assert.equal(free.conversion, null);

    const paid = filterSectionInsights(insights as never, true);
    assert.equal(paid.clarity?.summary, "SECRET_CLARITY");
    assert.equal(paid.conversion?.summary, "SECRET_CONV");
  });

  it("strips locked consultant report sections and arrays when unpaid", () => {
    const mockReport = {
      reportSections: [
        { id: "audit-snapshot", title: "Snapshot" },
        { id: "executive-summary", title: "Exec" },
        { id: "evidence-ledger", title: "LOCKED" },
        { id: "roadmap-builder", title: "LOCKED" },
      ],
      growthOpportunities: [{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }, { id: "5" }],
      evidenceLedger: [{ finding: "secret" }],
      priorityMatrix: {
        immediateWins: [{ id: "secret" }],
        strategicProjects: [],
        optionalImprovements: [],
        deprioritize: [],
      },
      thirtyDayActionPlan: [{ week: "Week 1" }],
      ninetyDayRoadmap: [{ week: "Month 1" }],
      evaluatedGaps: [{ id: "gap" }],
      reasoningTraces: { rootCauses: [] },
      notRecommendedItems: [{ id: "nr" }],
    };

    const filtered = filterConsultantReport(mockReport as never, false)!;
    assert.deepEqual(
      filtered.reportSections?.map(s => s.id),
      ["audit-snapshot", "executive-summary"]
    );
    assert.equal(filtered.growthOpportunities.length, 3);
    assert.equal(filtered.evidenceLedger.length, 0);
    assert.equal(filtered.priorityMatrix.immediateWins.length, 0);
    assert.equal(filtered.thirtyDayActionPlan.length, 0);
    assert.equal(filtered.ninetyDayRoadmap.length, 0);
    assert.equal(filtered.evaluatedGaps, undefined);
    assert.equal(filtered.reasoningTraces, undefined);
    assert.equal(filtered.notRecommendedItems, undefined);

    const full = filterConsultantReport(mockReport as never, true)!;
    assert.equal(full.reportSections?.length, 4);
    assert.equal(full.growthOpportunities.length, 5);
  });

  it("compares HMAC signatures safely", () => {
    assert.equal(safeCompareSignatures("abc123", "abc123"), true);
    assert.equal(safeCompareSignatures("abc123", "abc124"), false);
    assert.equal(safeCompareSignatures("short", "longer"), false);
    assert.equal(safeCompareSignatures("", ""), false);
  });

  it("strips locked technical findings, fixPrompts, and secret details when unpaid", () => {
    const sample = {
      ruleVersion: "1.0.0",
      generatedAt: "2026-12-23T00:00:00.000Z",
      siteHealthScore: { score: 62, evaluatedWeight: 20, totalWeight: 20, coverageRatio: 1, ruleVersion: "1.0.0" },
      counts: { errors: 2, warnings: 2, notices: 0, passed: 5, unknown: 0, exposureIssues: 1 },
      byCategory: {},
      findings: [
        {
          id: "f1", ruleId: "sec.exposed_secrets", category: "security_exposure", level: "error", status: "fail",
          title: "Secret exposed", observation: "sk_live_**** found at https://secret.example/bundle.js",
          fix: "Rotate immediately. Move to server env.", fixPrompt: "SUPER_SECRET_FIX_PROMPT", affectedUrls: ["https://secret.example/bundle.js"],
        },
        {
          id: "f2", ruleId: "onpage.title_present", category: "on_page", level: "error", status: "fail",
          title: "Missing title", observation: "No title tag found.",
          fix: "Add a title tag. Keep under 60 chars.", fixPrompt: "ADD_TITLE_PROMPT", affectedUrls: ["https://secret.example/"],
        },
        {
          id: "f3", ruleId: "onpage.meta_description", category: "on_page", level: "warning", status: "warn",
          title: "Missing description", observation: "No meta description.",
          fix: "Write a 50-160 char meta description.", fixPrompt: "META_PROMPT", affectedUrls: ["https://secret.example/"],
        },
        {
          id: "f4", ruleId: "perf.html_size", category: "performance", level: "warning", status: "warn",
          title: "Large HTML", observation: "HTML is 400 KB.",
          fix: "Trim payload.", fixPrompt: "TRIM_PROMPT", affectedUrls: ["https://secret.example/"],
        },
      ],
    };

    const free = filterTechnicalHealth(sample, false)!;
    assert.equal(free.findings.length, 0);
    assert.equal(free.topQuickWins.length, 3);
    const wire = JSON.stringify(free);
    assert.equal(wire.includes("SUPER_SECRET_FIX_PROMPT"), false);
    assert.equal(wire.includes("bundle.js"), false);
    assert.equal(wire.includes("sk_live_****"), false);
    assert.equal(wire.includes("TRIM_PROMPT"), false);

    const paid = filterTechnicalHealth(sample, true)!;
    assert.equal(paid.findings.length, 4);

    const freePsi = filterPsiRich(
      { mobile: { available: true, strategy: "mobile", performanceScore: 88, topOpportunities: [{ id: "x" }] }, desktop: null },
      false
    )!;
    assert.equal(freePsi.mobile.performanceScore, 88);
    assert.equal(freePsi.mobile.topOpportunities.length, 0);
  });
});

describe("rate-limit", () => {
  it("enforces max requests per window and resets after window expires", () => {
    const key = "test-ip-" + Math.random();
    const start = 1_000_000;
    assert.equal(checkRateLimit(key, 2, 10_000, start).allowed, true);
    assert.equal(checkRateLimit(key, 2, 10_000, start + 100).allowed, true);
    assert.equal(checkRateLimit(key, 2, 10_000, start + 200).allowed, false);
    assert.equal(checkRateLimit(key, 2, 10_000, start + 10_001).allowed, true);
  });
});
