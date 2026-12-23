import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  diffTechnicalHealth,
  shouldSendAlertEmail,
  isSiteDueForRecrawl,
  filterDueSites,
} from "../lib/audit/monitoring/index.ts";
import type { Finding, TechnicalHealthReport } from "../lib/audit/technical-health/types.ts";

function makeFinding(
  ruleId: string,
  status: Finding["status"],
  level: Finding["level"] = "error"
): Finding {
  return {
    id: `finding.${ruleId}`,
    domain: "technical",
    category: "on_page",
    scope: "page",
    status,
    level,
    title: ruleId,
    observation: `${ruleId}: ${status}`,
    measuredValue: status,
    threshold: "t",
    evidenceIds: [],
    affectedUrls: status === "pass" ? [] : ["https://example.com/"],
    pagesEvaluated: 1,
    pagesAffected: status === "pass" ? 0 : 1,
    confidence: status === "unknown" ? 0 : 1,
    coverage: status === "unknown" ? 0 : 1,
    whyItMatters: "w",
    fix: "f",
    fixPrompt: "Fix this issue cleanly.",
    howToVerify: "v",
    ruleId,
    ruleVersion: "1.0.0",
  };
}

function makeReport(
  findings: Finding[],
  score: number | null,
  ruleVersion = "1.0.0"
): TechnicalHealthReport {
  return {
    ruleVersion,
    generatedAt: "2026-12-23T00:00:00.000Z",
    siteHealthScore: {
      score,
      evaluatedWeight: 10,
      totalWeight: 10,
      coverageRatio: 1,
      ruleVersion,
    },
    findings,
    counts: { errors: 0, warnings: 0, notices: 0, passed: 0, unknown: 0, exposureIssues: 0 },
    byCategory: {},
  };
}

describe("diffTechnicalHealth", () => {
  it("never marks failed->unknown as resolved, and buckets every transition honestly", () => {
    const prev = makeReport(
      [
        makeFinding("a.fixed", "fail", "error"),
        makeFinding("b.timeout", "fail", "error"),
        makeFinding("c.regressed", "pass", "warning"),
        makeFinding("d.persistent", "warn", "warning"),
        makeFinding("e.newly_measured", "unknown", "error"),
        makeFinding("f.worsened", "warn", "warning"),
      ],
      70
    );

    const curr = makeReport(
      [
        makeFinding("a.fixed", "pass", "error"),
        makeFinding("b.timeout", "unknown", "error"), // MUST go to unverified!
        makeFinding("c.regressed", "fail", "warning"),
        makeFinding("d.persistent", "warn", "warning"),
        makeFinding("e.newly_measured", "fail", "error"),
        makeFinding("f.worsened", "fail", "warning"),
      ],
      72 // +2 inside ±2 tolerance band -> unchanged
    );

    const diff = diffTechnicalHealth(prev, curr, 2);

    assert.equal(diff.comparable, true);
    assert.equal(diff.scoreDelta, 2);
    assert.equal(diff.scoreTrend, "unchanged");

    assert.deepEqual(diff.resolved.map(i => i.ruleId), ["a.fixed"]);
    assert.deepEqual(diff.unverified.map(i => i.ruleId), ["b.timeout"]);
    assert.deepEqual(diff.regressed.map(i => i.ruleId).sort(), ["c.regressed", "f.worsened"]);
    assert.deepEqual(diff.persistent.map(i => i.ruleId), ["d.persistent"]);
    assert.deepEqual(diff.newIssues.map(i => i.ruleId), ["e.newly_measured"]);

    assert.equal(shouldSendAlertEmail(diff), true);
  });

  it("flags ruleVersion changes as not directly comparable", () => {
    const prev = makeReport([makeFinding("x", "pass")], 80, "1.0.0");
    const curr = makeReport([makeFinding("x", "pass")], 95, "2.0.0");
    const diff = diffTechnicalHealth(prev, curr);
    assert.equal(diff.comparable, false);
    assert.equal(diff.ruleVersionChanged, true);
    assert.equal(diff.scoreTrend, "unavailable");
    assert.equal(shouldSendAlertEmail(diff), false);
  });

  it("does not trigger alert email when only improvements or notices appear", () => {
    const prev = makeReport([makeFinding("x", "fail", "error")], 70);
    const curr = makeReport([
      makeFinding("x", "pass", "error"),
      makeFinding("y", "warn", "notice"),
    ], 85);
    const diff = diffTechnicalHealth(prev, curr);
    assert.equal(diff.scoreTrend, "improved");
    assert.equal(shouldSendAlertEmail(diff), false);
  });
});

describe("scheduled re-crawl helper", () => {
  it("computes weekly, monthly, and none schedules accurately", () => {
    const now = Date.parse("2026-12-23T00:00:00.000Z");
    const sites = [
      { id: "1", userId: "u", domain: "a.com", seedUrl: "https://a.com", schedule: "weekly" as const, lastAuditedAt: "2026-12-15T00:00:00.000Z" }, // 8d ago -> DUE
      { id: "2", userId: "u", domain: "b.com", seedUrl: "https://b.com", schedule: "weekly" as const, lastAuditedAt: "2026-12-20T00:00:00.000Z" }, // 3d ago -> NOT due
      { id: "3", userId: "u", domain: "c.com", seedUrl: "https://c.com", schedule: "monthly" as const, lastAuditedAt: "2026-11-20T00:00:00.000Z" }, // 33d ago -> DUE
      { id: "4", userId: "u", domain: "d.com", seedUrl: "https://d.com", schedule: "none" as const, lastAuditedAt: null }, // NEVER
      { id: "5", userId: "u", domain: "e.com", seedUrl: "https://e.com", schedule: "monthly" as const, lastAuditedAt: null }, // NEVER crawled -> DUE
    ];

    assert.equal(isSiteDueForRecrawl(sites[0], now), true);
    assert.equal(isSiteDueForRecrawl(sites[1], now), false);
    assert.deepEqual(filterDueSites(sites, now).map(s => s.id), ["1", "3", "5"]);
  });
});
