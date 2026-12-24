import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isValidRuleId,
  parseUserFixStatus,
  parseAnyFixStatus,
  normalizeFixTrackerMap,
  mergeUserFixUpdate,
  applyDiffVerifications,
  summarizeFixTracker,
  getEffectiveFixStatus,
} from "../lib/audit/fix-tracker.ts";

describe("Fix Lifecycle Tracker (Sprint P5.3)", () => {
  it("validates ruleIds and blocks clients from manually forging verified status", () => {
    assert.equal(isValidRuleId("site.duplicate_titles"), true);
    assert.equal(isValidRuleId("psi.mobile_tbt"), true);
    assert.equal(isValidRuleId("bad id with spaces"), false);
    assert.equal(isValidRuleId("../secret"), false);
    assert.equal(isValidRuleId(""), false);

    assert.equal(parseUserFixStatus("new"), "new");
    assert.equal(parseUserFixStatus("in_progress"), "in_progress");
    assert.equal(parseUserFixStatus("fixed"), "fixed");
    assert.equal(parseUserFixStatus("verified"), null); // server-only!
    assert.equal(parseUserFixStatus("done"), null);

    assert.equal(parseAnyFixStatus("verified"), "verified");
  });

  it("updates tracker immutably and normalizes corrupted entries safely", () => {
    const initial = {
      "bad key!": { ruleId: "bad key!", status: "fixed", updatedAt: "2026-01-01T00:00:00Z" },
      "perf.ttfb": { ruleId: "perf.ttfb", status: "in_progress", updatedAt: "2026-01-01T00:00:00Z" },
    };

    const normalized = normalizeFixTrackerMap(initial);
    assert.equal(Object.keys(normalized).length, 1);
    assert.equal(normalized["perf.ttfb"].status, "in_progress");

    const updated = mergeUserFixUpdate(normalized, "site.duplicate_titles", "fixed", "2026-12-24T10:00:00Z");
    // Original object untouched
    assert.equal(normalized["site.duplicate_titles"], undefined);
    assert.equal(updated["site.duplicate_titles"].status, "fixed");
    assert.equal(updated["site.duplicate_titles"].verifiedAt, null);
    assert.equal(updated["perf.ttfb"].status, "in_progress");
  });

  it("marks diff-resolved rules as verified and computes accurate summary counts", () => {
    const base = mergeUserFixUpdate({}, "perf.ttfb", "fixed", "2026-12-24T10:00:00Z");
    const withInProgress = mergeUserFixUpdate(base, "perf.html_size", "in_progress", "2026-12-24T10:01:00Z");
    const verified = applyDiffVerifications(withInProgress, ["perf.ttfb"], "audit-2", "2026-12-24T10:05:00Z");

    assert.equal(verified["perf.ttfb"].status, "verified");
    assert.equal(verified["perf.ttfb"].verifiedByAuditId, "audit-2");
    assert.equal(verified["perf.html_size"].status, "in_progress");

    const summary = summarizeFixTracker(
      ["perf.ttfb", "perf.html_size", "sec.csp", "site.missing_canonicals"],
      verified,
      new Set(["sec.csp"])
    );
    assert.deepEqual(summary, {
      new: 1,
      in_progress: 1,
      fixed: 0,
      verified: 2,
      total: 4,
    });
    assert.equal(getEffectiveFixStatus("sec.csp", verified, new Set(["sec.csp"])), "verified");
    assert.equal(getEffectiveFixStatus("site.missing_canonicals", verified), "new");
  });
});
