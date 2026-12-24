import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { CrawledPageRecord } from "../lib/audit/crawler/types.ts";
import {
  evaluateSiteWideChecks,
  buildPageExplorerRows,
  mergeSiteWideFindings,
} from "../lib/audit/technical-health/index.ts";
import type { TechnicalHealthReport } from "../lib/audit/technical-health/types.ts";

function makePage(overrides: Partial<CrawledPageRecord> & { url: string }): CrawledPageRecord {
  return {
    finalUrl: overrides.url,
    status: 200,
    depth: 1,
    source: "link",
    renderedWithBrowser: false,
    isJsShell: false,
    redirectCount: 0,
    redirectChain: [],
    ttfbMs: 120,
    htmlSizeBytes: 5000,
    contentType: "text/html",
    title: `Title for ${overrides.url}`,
    metaDescription: `Description for ${overrides.url}`,
    h1: "Heading",
    h1Count: 1,
    headingOrderIssues: 0,
    lang: "en",
    canonical: overrides.url,
    robotsMeta: null,
    hasOpenGraph: true,
    hasViewport: true,
    bodyWordCount: 250,
    missingAltCount: 0,
    totalImages: 1,
    structuredDataCount: 0,
    invalidStructuredDataCount: 0,
    emptyAnchorCount: 0,
    mixedContentCount: 0,
    contentFingerprint: `fp-${overrides.url}`,
    navLinks: [],
    internalLinks: [],
    externalLinks: [],
    error: null,
    ...overrides,
  };
}

describe("evaluateSiteWideChecks (planted faults fixture)", () => {
  it("detects every planted cross-page fault accurately", () => {
    const pages: CrawledPageRecord[] = [
      makePage({
        url: "https://site.example/",
        depth: 0,
        source: "seed",
        internalLinks: [
          "https://site.example/dup-a",
          "https://site.example/dup-b",
          "https://site.example/broken",
          "https://site.example/redirected",
          "https://site.example/noindex-page",
        ],
        emptyAnchorCount: 2,
      }),
      makePage({
        url: "https://site.example/dup-a",
        title: "Duplicate Title",
        metaDescription: "Same Description",
        contentFingerprint: "same-body-hash",
        canonical: "https://site.example/broken",
        internalLinks: ["https://site.example/"],
      }),
      makePage({
        url: "https://site.example/dup-b",
        title: "Duplicate Title",
        metaDescription: "Same Description",
        contentFingerprint: "same-body-hash",
        canonical: null,
        internalLinks: ["https://site.example/"],
      }),
      makePage({
        url: "https://site.example/broken",
        status: 404,
      }),
      makePage({
        url: "https://site.example/redirected",
        redirectCount: 2,
        redirectChain: ["https://site.example/old", "https://site.example/older"],
        internalLinks: ["https://site.example/"],
      }),
      makePage({
        url: "https://site.example/orphan",
        source: "sitemap",
        depth: 1,
        internalLinks: ["https://site.example/"],
      }),
      makePage({
        url: "https://site.example/deep",
        depth: 4,
        internalLinks: ["https://site.example/"],
      }),
      makePage({
        url: "https://site.example/noindex-page",
        robotsMeta: "noindex, follow",
        internalLinks: ["https://site.example/"],
      }),
    ];

    const findings = evaluateSiteWideChecks(pages);
    const byRule = new Map(findings.map(f => [f.ruleId, f]));

    assert.equal(byRule.get("site.broken_internal_pages")?.status, "fail");
    assert.deepEqual(byRule.get("site.broken_internal_pages")?.affectedUrls, ["https://site.example/broken"]);

    assert.equal(byRule.get("site.broken_internal_links")?.status, "fail");
    assert.deepEqual(byRule.get("site.broken_internal_links")?.affectedUrls, ["https://site.example/"]);

    assert.equal(byRule.get("site.redirect_chains")?.status, "warn");
    assert.deepEqual(byRule.get("site.redirect_chains")?.affectedUrls, ["https://site.example/redirected"]);

    assert.equal(byRule.get("site.redirecting_internal_links")?.status, "warn");
    assert.deepEqual(byRule.get("site.redirecting_internal_links")?.affectedUrls, ["https://site.example/"]);

    assert.equal(byRule.get("site.duplicate_titles")?.status, "fail");
    assert.deepEqual(
      byRule.get("site.duplicate_titles")?.affectedUrls.sort(),
      ["https://site.example/dup-a", "https://site.example/dup-b"]
    );

    assert.equal(byRule.get("site.duplicate_descriptions")?.status, "warn");
    assert.equal(byRule.get("site.duplicate_content")?.status, "warn");

    assert.equal(byRule.get("site.orphan_pages")?.status, "warn");
    assert.ok(byRule.get("site.orphan_pages")?.affectedUrls.includes("https://site.example/orphan"));

    assert.equal(byRule.get("site.deep_pages")?.status, "warn");
    assert.deepEqual(byRule.get("site.deep_pages")?.affectedUrls, ["https://site.example/deep"]);

    assert.equal(byRule.get("site.missing_canonicals")?.status, "warn");
    assert.deepEqual(byRule.get("site.missing_canonicals")?.affectedUrls, ["https://site.example/dup-b"]);

    assert.equal(byRule.get("site.broken_canonicals")?.status, "fail");
    assert.deepEqual(byRule.get("site.broken_canonicals")?.affectedUrls, ["https://site.example/dup-a"]);

    assert.equal(byRule.get("site.noindex_linked_pages")?.status, "warn");
    assert.deepEqual(byRule.get("site.noindex_linked_pages")?.affectedUrls, ["https://site.example/noindex-page"]);

    assert.equal(byRule.get("site.empty_anchors")?.status, "warn");
    assert.deepEqual(byRule.get("site.empty_anchors")?.affectedUrls, ["https://site.example/"]);

    // Verify Page Explorer computes inbound counts & orphan flags cleanly
    const explorer = buildPageExplorerRows(pages);
    const orphanRow = explorer.find(r => r.url === "https://site.example/orphan");
    assert.equal(orphanRow?.isOrphan, true);
    assert.equal(orphanRow?.inboundCount, 0);

    const dupARow = explorer.find(r => r.url === "https://site.example/dup-a");
    assert.equal(dupARow?.isOrphan, false);
    assert.equal(dupARow?.inboundCount, 1);

    // Every site-wide rule carries a usable fixPrompt
    for (const f of findings) {
      assert.ok(f.fixPrompt.length > 20, `Missing fixPrompt on ${f.ruleId}`);
    }
  });

  it("merges site-wide findings and recomputes Site Health Score without duplicates", () => {
    const base: TechnicalHealthReport = {
      ruleVersion: "1.0.0",
      generatedAt: "2026-12-23T00:00:00.000Z",
      siteHealthScore: { score: 100, evaluatedWeight: 5, totalWeight: 5, coverageRatio: 1, ruleVersion: "1.0.0" },
      findings: [
        {
          id: "finding.sec.https_enabled",
          domain: "technical",
          category: "security_exposure",
          scope: "site",
          status: "pass",
          level: "error",
          title: "HTTPS",
          observation: "OK",
          measuredValue: true,
          threshold: "https",
          evidenceIds: [],
          affectedUrls: [],
          pagesEvaluated: 1,
          pagesAffected: 0,
          confidence: 1,
          coverage: 1,
          whyItMatters: "w",
          fix: "f",
          fixPrompt: "Enable HTTPS cleanly in server config.",
          howToVerify: "v",
          ruleId: "sec.https_enabled",
          ruleVersion: "1.0.0",
        },
      ],
      counts: { errors: 0, warnings: 0, notices: 0, passed: 1, unknown: 0, exposureIssues: 0 },
      byCategory: {},
    };

    const siteFindings = evaluateSiteWideChecks([
      makePage({ url: "https://clean.example/", depth: 0, source: "seed", internalLinks: ["https://clean.example/404"] }),
      makePage({ url: "https://clean.example/404", status: 404 }),
    ]);

    const merged = mergeSiteWideFindings(base, siteFindings);
    assert.ok(merged.counts.errors >= 2);
    assert.ok(merged.siteHealthScore.score !== null && merged.siteHealthScore.score < 100);
    // Re-merging same ruleIds must not duplicate entries
    const mergedAgain = mergeSiteWideFindings(merged, siteFindings);
    assert.equal(mergedAgain.findings.length, merged.findings.length);
  });

  it("does not falsely flag geo-redirected or canonicalized aliases as duplicates", () => {
    const pages: CrawledPageRecord[] = [
      makePage({
        url: "https://stripe.com/",
        finalUrl: "https://stripe.com/in",
        canonical: "https://stripe.com/in",
        title: "Stripe | Financial Infrastructure",
        metaDescription: "Payments platform",
        contentFingerprint: "same-hash-home",
        depth: 0,
        source: "seed",
      }),
      makePage({
        url: "https://stripe.com/in",
        finalUrl: "https://stripe.com/in",
        canonical: "https://stripe.com/in",
        title: "Stripe | Financial Infrastructure",
        metaDescription: "Payments platform",
        contentFingerprint: "same-hash-home",
        depth: 1,
      }),
      makePage({
        url: "https://stripe.com/pricing",
        finalUrl: "https://stripe.com/in/pricing",
        canonical: "https://stripe.com/in/pricing",
        title: "Stripe Pricing",
        metaDescription: "Pricing info",
        contentFingerprint: "same-hash-pricing",
        depth: 1,
      }),
      makePage({
        url: "https://stripe.com/in/pricing",
        finalUrl: "https://stripe.com/in/pricing",
        canonical: "https://stripe.com/in/pricing",
        title: "Stripe Pricing",
        metaDescription: "Pricing info",
        contentFingerprint: "same-hash-pricing",
        depth: 1,
      }),
    ];

    const findings = evaluateSiteWideChecks(pages);
    const byRule = new Map(findings.map(f => [f.ruleId, f]));
    assert.equal(byRule.get("site.duplicate_titles")?.status, "pass");
    assert.equal(byRule.get("site.duplicate_descriptions")?.status, "pass");
    assert.equal(byRule.get("site.duplicate_content")?.status, "pass");
  });
});
