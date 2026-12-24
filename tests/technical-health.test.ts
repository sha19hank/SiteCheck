import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  scanContentForExposures,
  extractSourceMapReference,
  isSameSiteScriptHost,
} from "../lib/audit/collectors/exposure-scan.ts";
import { parseRobotsTxt } from "../lib/audit/collectors/robots-sitemap.ts";
import { parseSpfRecord, parseDmarcRecord } from "../lib/audit/collectors/dns-email.ts";
import { inspectCookieFlags } from "../lib/audit/collectors/headers-tls.ts";
import { extractPageMetaSignals } from "../lib/audit/collectors/page-meta.ts";
import {
  CHECK_REGISTRY,
  calculateSiteHealthScore,
  evaluateTechnicalHealth,
  evaluateSiteWideChecks,
  enrichFixPrompt,
} from "../lib/audit/technical-health/index.ts";
import type { SiteCollectorsBundle } from "../lib/audit/collectors/types.ts";
import type { CrawledPageRecord } from "../lib/audit/crawler/types.ts";

const fixturesDir = path.join(import.meta.dirname, "fixtures");

describe("passive exposure scanner", () => {
  it("detects and REDACTS leaked secrets (never exposes raw values)", () => {
    // Build synthetic test tokens dynamically so GitHub push protection doesn't flag fixtures
    const fakeStripe = ["sk", "live", `FAKE${"0".repeat(24)}`].join("_");
    const fakeAws = `AKIA${"IOSFODNN7EXAMPLE"}`;
    const fakeGhp = ["ghp", "1234567890abcdefghijklmnopqr"].join("_");
    const servicePayload = Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url");
    const anonPayload = Buffer.from(JSON.stringify({ role: "anon" })).toString("base64url");
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const serviceJwt = `${header}.${servicePayload}.signaturevalue123`;
    const anonJwt = `${header}.${anonPayload}.signaturevalue123`;

    const js = `
      const a = "${fakeStripe}";
      const b = "${fakeAws}";
      const c = "${fakeGhp}";
      const sr = "${serviceJwt}";
      const an = "${anonJwt}";
    `;

    const hits = scanContentForExposures(js, "https://app.example/assets/main.js");
    const kinds = hits.map(h => h.kind);
    assert.ok(kinds.includes("stripe_live_secret"));
    assert.ok(kinds.includes("aws_access_key"));
    assert.ok(kinds.includes("github_token"));
    assert.ok(kinds.includes("supabase_service_role_jwt"));

    // Public Supabase anon JWT must NOT trigger a service_role alert
    assert.equal(hits.filter(h => h.kind === "supabase_service_role_jwt").length, 1);

    // CRITICAL: raw secret values must NEVER appear anywhere in findings
    const serialized = JSON.stringify(hits);
    assert.equal(serialized.includes(fakeStripe), false);
    assert.equal(serialized.includes(fakeAws), false);
    assert.equal(serialized.includes(fakeGhp), false);
    assert.equal(serialized.includes(serviceJwt), false);
  });

  it("extracts relative sourceMappingURL references and ignores data URLs", () => {
    assert.equal(
      extractSourceMapReference("//# sourceMappingURL=app.js.map", "https://example.com/assets/app.js"),
      "https://example.com/assets/app.js.map"
    );
    assert.equal(
      extractSourceMapReference("//# sourceMappingURL=data:application/json;base64,abc", "https://example.com/app.js"),
      null
    );
  });
});

describe("robots.txt, DNS email, cookies, and page-meta parsers", () => {
  it("parses robots.txt root block, AI crawlers, and sitemaps", () => {
    const robots = `
      User-agent: *
      Disallow: /

      User-agent: GPTBot
      User-agent: ClaudeBot
      Disallow: /

      Sitemap: https://example.com/sitemap.xml
    `;
    const parsed = parseRobotsTxt(robots);
    assert.equal(parsed.blocksRoot, true);
    assert.deepEqual(parsed.blockedAiCrawlers.sort(), ["claudebot", "gptbot"]);
    assert.deepEqual(parsed.sitemapUrls, ["https://example.com/sitemap.xml"]);
  });

  it("parses SPF and DMARC TXT records", () => {
    assert.equal(parseSpfRecord([["google-site-verification=abc"], ["v=spf1 include:_spf.google.com ~all"]]), "v=spf1 include:_spf.google.com ~all");
    assert.equal(parseDmarcRecord([["v=DMARC1; p=quarantine;"]]), "v=DMARC1; p=quarantine;");
    assert.equal(parseSpfRecord([["nothing"]]), null);
  });

  it("flags cookies missing Secure, HttpOnly, or SameSite", () => {
    const issues = inspectCookieFlags(["session=abc; Path=/"], true);
    assert.equal(issues.length, 3);
    assert.deepEqual(inspectCookieFlags(["session=abc; Secure; HttpOnly; SameSite=Lax"], true), []);
  });

  it("extracts real page metadata and mixed content from HTML", () => {
    const html = fs.readFileSync(path.join(fixturesDir, "saas-landing.html"), "utf8");
    const meta = extractPageMetaSignals(html, "https://acmecloud.io");
    assert.equal(meta.lang, "en");
    assert.equal(meta.hasViewport, true);
    assert.equal(meta.h1Count, 1);
    assert.equal(meta.headingOrderIssues, 0);
    assert.equal(meta.mixedContentUrls.length, 0);

    const mixed = extractPageMetaSignals('<img src="http://cdn.example/a.png" /><img src="/ok.png" alt="ok" />', "https://example.com");
    assert.deepEqual(mixed.mixedContentUrls, ["http://cdn.example/a.png"]);
    assert.equal(mixed.missingAltCount, 1);
  });
});

describe("Site Health Score formula & Check Registry", () => {
  it("computes exact weighted score, excludes unknowns, and enforces 50% coverage cut-off", () => {
    const base = {
      domain: "technical" as const,
      category: "on_page" as const,
      scope: "site" as const,
      title: "t",
      observation: "o",
      measuredValue: true,
      threshold: "t",
      evidenceIds: [],
      affectedUrls: [],
      pagesEvaluated: 1,
      pagesAffected: 0,
      confidence: 1,
      coverage: 1,
      whyItMatters: "w",
      fix: "f",
      fixPrompt: "p",
      howToVerify: "v",
      ruleId: "r",
      ruleVersion: "1.0.0",
    };

    // 1 error pass (5), 1 warning fail (2), 1 notice fail (0), 1 unknown error (5 excluded)
    // evaluated = 7, total = 12 -> 58.3% coverage >= 50% -> score = 5/7 = 71%
    const result = calculateSiteHealthScore([
      { ...base, id: "1", level: "error", status: "pass" },
      { ...base, id: "2", level: "warning", status: "fail" },
      { ...base, id: "3", level: "notice", status: "fail" },
      { ...base, id: "4", level: "error", status: "unknown" },
    ]);
    assert.equal(result.score, 71);
    assert.equal(result.evaluatedWeight, 7);
    assert.equal(result.totalWeight, 12);

    // Below 50% coverage -> must return null score
    const lowCoverage = calculateSiteHealthScore([
      { ...base, id: "1", level: "warning", status: "pass" },
      { ...base, id: "2", level: "error", status: "unknown" },
      { ...base, id: "3", level: "error", status: "unknown" },
    ]);
    assert.equal(lowCoverage.score, null);
  });

  it("has unique ruleIds and non-empty fixPrompts across entire registry", () => {
    const ids = new Set<string>();
    for (const rule of CHECK_REGISTRY) {
      assert.equal(ids.has(rule.ruleId), false, `Duplicate ruleId: ${rule.ruleId}`);
      ids.add(rule.ruleId);
      assert.ok(rule.fixPrompt.length > 20, `Missing/short fixPrompt on ${rule.ruleId}`);
      assert.ok(rule.ruleVersion.length > 0);
    }
    assert.ok(CHECK_REGISTRY.length >= 40, `Expected >=40 checks, got ${CHECK_REGISTRY.length}`);
  });

  it("evaluates deterministically and counts security/exposure issues accurately", () => {
    const html = fs.readFileSync(path.join(fixturesDir, "saas-landing.html"), "utf8");
    const collectors: SiteCollectorsBundle = {
      headers: {
        available: true,
        isHttps: true,
        statusCode: 200,
        finalUrl: "https://acmecloud.io/",
        hsts: "max-age=31536000",
        csp: null,
        xContentTypeOptions: "nosniff",
        referrerPolicy: "strict-origin-when-cross-origin",
        xFrameOptions: "SAMEORIGIN",
        contentEncoding: "br",
        cacheControl: "public, max-age=300",
        accessControlAllowOrigin: null,
        accessControlAllowCredentials: null,
        serverHeader: null,
        poweredByHeader: null,
        cookieIssues: [],
        htmlSizeBytes: 12000,
        ttfbMs: 180,
        redirectCount: 0,
      },
      tls: { available: true, valid: true, issuer: "Let's Encrypt", validTo: "2027-06-01T00:00:00.000Z", daysUntilExpiry: 120, protocol: "TLSv1.3" },
      dnsEmail: { available: true, hasSpf: true, spfRecord: "v=spf1 ~all", hasDmarc: true, dmarcRecord: "v=DMARC1; p=none;" },
      robotsSitemap: { available: true, hasRobotsTxt: true, blocksRoot: false, blockedAiCrawlers: [], sitemapUrls: ["https://acmecloud.io/sitemap.xml"], hasSitemapXml: true, sitemapUrlCount: 12, hasLlmsTxt: false },
      exposure: {
        available: true,
        secretHits: [{ kind: "stripe_live_secret", label: "Stripe key", redactedPreview: "sk_live_****", sourceUrl: "https://acmecloud.io/app.js", confidence: "high" }],
        publicSourceMaps: [],
        mixedContentUrls: [],
        scriptsScanned: 1,
      },
      crux: { available: false, lcpMs: { p75: null, category: null }, inpMs: { p75: null, category: null }, cls: { p75: null, category: null }, formFactor: "PHONE" },
      pageMeta: extractPageMetaSignals(html, "https://acmecloud.io/"),
    };

    const report = evaluateTechnicalHealth({ url: "https://acmecloud.io/", domain: "acmecloud.io", collectors });
    assert.ok(report.counts.errors >= 1);
    assert.ok(report.counts.exposureIssues >= 2); // exposed secret + missing CSP
    assert.ok(report.siteHealthScore.score !== null);
    assert.equal(report.findings.find(f => f.ruleId === "sec.exposed_secrets")?.status, "fail");
  });
});

describe("Sprint P5.2: site-specific fixPrompts, same-site CDN bundles & opportunities", () => {
  it("leaves passing/unknown fixPrompts untouched and enriches fail/warn prompts with measured data and max 10 URLs", () => {
    assert.equal(
      enrichFixPrompt({
        basePrompt: "Base prompt.",
        status: "pass",
        observation: "All good.",
        measuredValue: 0,
        threshold: "0",
        affectedUrls: ["https://example.com/"],
      }),
      "Base prompt."
    );

    const manyUrls = Array.from({ length: 13 }, (_, i) => `https://example.com/page-${i + 1}`);
    const enriched = enrichFixPrompt({
      basePrompt: "Fix duplicate titles.",
      status: "fail",
      observation: "13 canonical page(s) share duplicate <title> tags.",
      measuredValue: 13,
      threshold: "Unique <title> per canonical page",
      affectedUrls: manyUrls,
      details: ['"Example App" (13 pages)'],
    });
    assert.ok(enriched.includes("Fix duplicate titles."));
    assert.ok(enriched.includes("13 canonical page(s) share duplicate <title> tags."));
    assert.ok(enriched.includes('"Example App" (13 pages)'));
    assert.ok(enriched.includes("https://example.com/page-1"));
    assert.ok(enriched.includes("https://example.com/page-10"));
    assert.equal(enriched.includes("https://example.com/page-11"), false);
    assert.ok(enriched.includes("...and 3 more URL(s)"));
  });

  it("embeds concrete cookie names, Lighthouse opportunities, and duplicate titles inside fixPrompts", () => {
    const html = fs.readFileSync(path.join(fixturesDir, "saas-landing.html"), "utf8");
    const collectors: SiteCollectorsBundle = {
      headers: {
        available: true,
        isHttps: true,
        statusCode: 200,
        finalUrl: "https://acmecloud.io/",
        hsts: "max-age=31536000",
        csp: "default-src 'self'",
        xContentTypeOptions: "nosniff",
        referrerPolicy: "strict-origin-when-cross-origin",
        xFrameOptions: "SAMEORIGIN",
        contentEncoding: "br",
        cacheControl: "public, max-age=300",
        accessControlAllowOrigin: null,
        accessControlAllowCredentials: null,
        serverHeader: null,
        poweredByHeader: null,
        cookieIssues: ["_octo: missing HttpOnly", "sid: missing Secure"],
        htmlSizeBytes: 12000,
        ttfbMs: 180,
        redirectCount: 0,
      },
      tls: { available: true, valid: true, issuer: "Let's Encrypt", validTo: "2027-06-01T00:00:00.000Z", daysUntilExpiry: 120, protocol: "TLSv1.3" },
      dnsEmail: { available: true, hasSpf: true, spfRecord: "v=spf1 ~all", hasDmarc: true, dmarcRecord: "v=DMARC1; p=none;" },
      robotsSitemap: { available: true, hasRobotsTxt: true, blocksRoot: false, blockedAiCrawlers: [], sitemapUrls: [], hasSitemapXml: true, sitemapUrlCount: 5, hasLlmsTxt: false },
      exposure: {
        available: true,
        secretHits: [],
        publicSourceMaps: [],
        mixedContentUrls: [],
        scriptsScanned: 3,
        thirdPartyScriptsSkipped: 2,
      },
      crux: { available: false, lcpMs: { p75: null, category: null }, inpMs: { p75: null, category: null }, cls: { p75: null, category: null }, formFactor: "PHONE" },
      pageMeta: extractPageMetaSignals(html, "https://acmecloud.io/"),
    };

    const report = evaluateTechnicalHealth({
      url: "https://acmecloud.io/",
      domain: "acmecloud.io",
      collectors,
      psi: {
        mobile: {
          available: true,
          strategy: "mobile",
          performanceScore: 62,
          accessibilityScore: 95,
          seoScore: 92,
          bestPracticesScore: 96,
          lcpSeconds: 3.4,
          fcpSeconds: 1.8,
          cls: 0.02,
          tbtMs: 420,
          speedIndexSeconds: 3.2,
          ttfbSeconds: 0.4,
          totalByteWeightKb: 1400,
          consoleErrorsCount: 0,
          deprecatedApisCount: 0,
          topOpportunities: [
            { id: "unused-javascript", title: "Reduce unused JavaScript", displayValue: "Est savings of 210 KiB", score: 0.2 },
          ],
        },
        desktop: {
          available: false,
          strategy: "desktop",
          performanceScore: null,
          accessibilityScore: null,
          seoScore: null,
          bestPracticesScore: null,
          lcpSeconds: null,
          fcpSeconds: null,
          cls: null,
          tbtMs: null,
          speedIndexSeconds: null,
          ttfbSeconds: null,
          totalByteWeightKb: null,
          consoleErrorsCount: null,
          deprecatedApisCount: null,
          topOpportunities: [],
        },
      },
    });

    const cookieFinding = report.findings.find(f => f.ruleId === "sec.cookie_flags");
    assert.ok(cookieFinding?.fixPrompt.includes("_octo: missing HttpOnly"));
    assert.ok(cookieFinding?.fixPrompt.includes("https://acmecloud.io/"));

    const perfFinding = report.findings.find(f => f.ruleId === "psi.mobile_performance");
    assert.ok(perfFinding?.fixPrompt.includes("Reduce unused JavaScript (Est savings of 210 KiB)"));

    const secretsFinding = report.findings.find(f => f.ruleId === "sec.exposed_secrets");
    assert.ok(secretsFinding?.observation.includes("3 same-site JS bundle(s)"));
    assert.ok(secretsFinding?.observation.includes("2 third-party script(s) skipped"));

    const makePage = (url: string, title: string): CrawledPageRecord => ({
      url,
      finalUrl: url,
      status: 200,
      depth: 0,
      source: "seed",
      renderedWithBrowser: false,
      isJsShell: false,
      redirectCount: 0,
      redirectChain: [],
      ttfbMs: 120,
      htmlSizeBytes: 1000,
      contentType: "text/html",
      title,
      metaDescription: null,
      h1: title,
      h1Count: 1,
      headingOrderIssues: 0,
      lang: "en",
      canonical: null,
      robotsMeta: null,
      hasOpenGraph: false,
      hasViewport: true,
      bodyWordCount: 120,
      missingAltCount: 0,
      totalImages: 0,
      structuredDataCount: 0,
      invalidStructuredDataCount: 0,
      emptyAnchorCount: 0,
      mixedContentCount: 0,
      contentFingerprint: url,
      internalLinks: [],
      navLinks: [],
      externalLinks: [],
      error: null,
    });
    const siteFindings = evaluateSiteWideChecks([
      makePage("https://spa.example/", "My SPA App"),
      makePage("https://spa.example/auth", "My SPA App"),
    ]);
    const dupTitle = siteFindings.find(f => f.ruleId === "site.duplicate_titles");
    assert.equal(dupTitle?.status, "fail");
    assert.ok(dupTitle?.fixPrompt.includes('"My SPA App" (2 pages)'));
    assert.ok(dupTitle?.fixPrompt.includes("https://spa.example/auth"));
  });

  it("identifies same-site CDN bundles safely and rejects multi-tenant siblings & spoofed hosts", () => {
    // Allowed: exact origin, relative URL, same eTLD+1 subdomain, multi-part TLD, brand-matched CDN
    assert.equal(isSameSiteScriptHost("/app.js", "https://stripe.com/"), true);
    assert.equal(isSameSiteScriptHost("https://assets.stripe.com/main.js", "https://stripe.com/"), true);
    assert.equal(isSameSiteScriptHost("https://b.stripecdn.com/v3/bundle.js", "https://stripe.com/"), true);
    assert.equal(isSameSiteScriptHost("https://github.githubassets.com/assets/app.js", "https://github.com/"), true);
    assert.equal(isSameSiteScriptHost("https://cdn.example.co.uk/app.js", "https://www.example.co.uk/"), true);
    assert.equal(isSameSiteScriptHost("https://karyakram-web.onrender.com/assets/index.js", "https://karyakram-web.onrender.com/"), true);

    // Rejected: shared multi-tenant sibling, spoofed prefix, third-party analytics, non-HTTP scheme
    assert.equal(isSameSiteScriptHost("https://other-app.onrender.com/evil.js", "https://karyakram-web.onrender.com/"), false);
    assert.equal(isSameSiteScriptHost("https://stripe.com.evil.com/steal.js", "https://stripe.com/"), false);
    assert.equal(isSameSiteScriptHost("https://www.googletagmanager.com/gtag/js", "https://stripe.com/"), false);
    assert.equal(isSameSiteScriptHost("https://cdn.vercel-insights.com/script.js", "https://myapp.vercel.app/"), false);
    assert.equal(isSameSiteScriptHost("javascript:alert(1)", "https://stripe.com/"), false);
  });
});
