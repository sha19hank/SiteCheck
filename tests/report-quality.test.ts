import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectFramework, adaptTextForFramework } from "../lib/audit/framework-detect.ts";
import { isSharedHostingSubdomain } from "../lib/audit/collectors/exposure-scan.ts";
import { evaluateExperience } from "../lib/audit/experience-engine/index.ts";
import { computeExperienceScores, mergeActionableFindings } from "../lib/audit/experience-engine/scores.ts";
import { evaluateTechnicalHealth, evaluateSiteWideChecks, mergeSiteWideFindings } from "../lib/audit/technical-health/index.ts";
import { extractPageMetaSignals } from "../lib/audit/collectors/page-meta.ts";
import { extractCrawledPage } from "../lib/audit/crawler/extractor.ts";
import { selectPrimaryCta } from "../lib/audit/website-understanding/analyzers/conversion.ts";
import type { SiteCollectorsBundle } from "../lib/audit/collectors/types.ts";

describe("Sprint P5.4: report credibility, accuracy & proof", () => {
  it("detects frameworks accurately and avoids Next.js advice on Vite/React SPAs", () => {
    assert.equal(detectFramework({ html: '<div id="root"></div><script type="module" src="/assets/index-ABC123.js"></script>' }).id, "vite_react");
    assert.equal(detectFramework({ html: '<script src="/_next/static/chunks/main.js"></script>' }).id, "nextjs");
    assert.equal(detectFramework({ html: '<meta name="generator" content="Astro v4">' }).id, "astro");

    const rawPrompt = "Add automatic XML sitemap generation (e.g., app/sitemap.ts in Next.js) and canonical (`alternates.canonical` in Next.js metadata).";
    const vitePrompt = adaptTextForFramework(rawPrompt, "vite_react");
    assert.equal(vitePrompt.includes("Next.js"), false);
    assert.ok(vitePrompt.includes("public/sitemap.xml"));
    assert.ok(vitePrompt.includes("react-helmet-async"));
  });

  it("detects shared hosting subdomains for DNS N/A checks without blocking custom domains", () => {
    assert.equal(isSharedHostingSubdomain("karyakram-web.onrender.com"), true);
    assert.equal(isSharedHostingSubdomain("my-app.vercel.app"), true);
    assert.equal(isSharedHostingSubdomain("demo.netlify.app"), true);
    assert.equal(isSharedHostingSubdomain("stripe.com"), false);
    assert.equal(isSharedHostingSubdomain("app.acme.io"), false);
  });

  it("reconciles rendered DOM vs raw JS shell, marks N/A checks unknown, and surfaces Experience blockers in unified playbook", () => {
    const rawHtml = '<!doctype html><html lang="en"><head><title>Karyakram ~ Events</title></head><body><div id="root"></div></body></html>';
    const collectors: SiteCollectorsBundle = {
      headers: {
        available: true,
        isHttps: true,
        statusCode: 200,
        finalUrl: "https://karyakram-web.onrender.com/",
        hsts: "max-age=31536000",
        csp: null,
        xContentTypeOptions: "nosniff",
        referrerPolicy: null,
        xFrameOptions: null,
        contentEncoding: "br",
        cacheControl: "public, max-age=300",
        accessControlAllowOrigin: null,
        accessControlAllowCredentials: null,
        serverHeader: null,
        poweredByHeader: null,
        cookieIssues: [],
        htmlSizeBytes: rawHtml.length,
        ttfbMs: 80,
        redirectCount: 0,
      },
      tls: { available: true, valid: true, issuer: "GTS", validTo: "2027-06-01T00:00:00Z", daysUntilExpiry: 90, protocol: "TLSv1.3" },
      dnsEmail: { available: true, hasSpf: false, spfRecord: null, hasDmarc: false, dmarcRecord: null },
      robotsSitemap: { available: true, hasRobotsTxt: false, blocksRoot: false, blockedAiCrawlers: [], sitemapUrls: [], hasSitemapXml: false, sitemapUrlCount: 0, hasLlmsTxt: false },
      exposure: { available: true, secretHits: [], publicSourceMaps: [], mixedContentUrls: [], scriptsScanned: 1, thirdPartyScriptsSkipped: 0 },
      crux: { available: false, lcpMs: { p75: null, category: null }, inpMs: { p75: null, category: null }, cls: { p75: null, category: null }, formFactor: "PHONE" },
      pageMeta: extractPageMetaSignals(rawHtml, "https://karyakram-web.onrender.com/"),
      framework: { id: "vite_react", label: "Vite / React SPA" },
    };

    const th = evaluateTechnicalHealth({
      url: "https://karyakram-web.onrender.com/",
      domain: "karyakram-web.onrender.com",
      collectors,
      rendered: {
        h1s: ["Where Every Campus Moment Finds Its Crowd."],
        h2Count: 4,
        h3Count: 2,
        bodyWordCount: 382,
        imageCount: 5,
        isJsShell: true,
      },
    });

    // Rendered H1 should PASS (no contradiction with Experience!)
    const h1Check = th.findings.find(f => f.ruleId === "onpage.h1_present");
    assert.equal(h1Check?.status, "pass");
    assert.ok(h1Check?.observation.includes("Where Every Campus Moment Finds Its Crowd."));

    // JS-only empty raw HTML reported once as error
    const thin = th.findings.find(f => f.ruleId === "onpage.thin_content");
    assert.equal(thin?.status, "fail");
    assert.equal(thin?.level, "error");
    assert.ok(thin?.observation.includes("raw HTML: 0 words, rendered page: 382 words"));

    // N/A checks must be unknown (excluded, never free pass or impossible warning!)
    assert.equal(th.findings.find(f => f.ruleId === "email.spf")?.status, "unknown");
    assert.equal(th.findings.find(f => f.ruleId === "email.dmarc")?.status, "unknown");
    assert.equal(th.findings.find(f => f.ruleId === "onpage.image_alt")?.status, "unknown");
    assert.equal(th.findings.find(f => f.ruleId === "onpage.structured_data_valid")?.status, "unknown");
    assert.equal(th.findings.find(f => f.ruleId === "crawl.robots_not_blocking_root")?.status, "unknown");

    // Experience checks: 9 nav links MUST warn against 4-8 ideal range
    const exp = evaluateExperience({
      url: "https://stripe.com/",
      siteType: "saas",
      title: "Stripe",
      metaDescription: "Payment infrastructure for the internet.",
      h1s: ["Financial infrastructure to grow your revenue"],
      h2Count: 5,
      wordCount: 1200,
      isJsShell: false,
      navLinks: ["1", "2", "3", "4", "5", "6", "7", "8", "9"],
      internalLinksCount: 20,
      ctaTexts: ["Start now"],
      primaryCTA: "Start now",
      formCount: 1,
      formFieldCount: 2,
      hasPricing: true,
      hasTestimonials: true,
      hasTrustBadges: true,
      hasPrivacyPolicy: false,
      hasAboutPage: false,
      hasContactForm: true,
      hasPhone: false,
      hasEmail: true,
      hasAddress: false,
      hasSocialLinks: false,
      hasFooter: false,
      hasOpenGraph: true,
      loginDetected: true,
      signupDetected: true,
      imageCount: 4,
    });
    const navCheck = exp.findings.find(f => f.ruleId === "exp.nav_density");
    assert.equal(navCheck?.status, "warn");

    // Proportional pillar scores match visible checks (2 pass, 2 warn -> 75, NOT 6!)
    const scores = computeExperienceScores(exp.findings);
    assert.equal(scores.trust, 75);

    const lowTrustExp = evaluateExperience({
      url: "https://karyakram-web.onrender.com/",
      siteType: "marketplace",
      title: "Karyakram",
      metaDescription: null,
      h1s: ["Where Every Campus Moment Finds Its Crowd."],
      h2Count: 5,
      wordCount: 382,
      isJsShell: true,
      navLinks: ["Home", "Events", "Login"],
      internalLinksCount: 3,
      ctaTexts: ["Join Free"],
      primaryCTA: "Join Free",
      formCount: 1,
      formFieldCount: 3,
      hasPricing: true,
      hasTestimonials: false,
      hasTrustBadges: false,
      hasPrivacyPolicy: false,
      hasAboutPage: false,
      hasContactForm: true,
      hasPhone: false,
      hasEmail: false,
      hasAddress: false,
      hasSocialLinks: false,
      hasFooter: false,
      hasOpenGraph: false,
      loginDetected: true,
      signupDetected: true,
      imageCount: 0,
    });
    const lowScores = computeExperienceScores(lowTrustExp.findings);
    assert.ok(lowScores.trust >= 35 && lowScores.trust <= 60, `Expected proportional trust (not 6!), got ${lowScores.trust}`);

    // Unified playbook includes Privacy Policy / Footer / About
    const unified = mergeActionableFindings(th.findings, exp, "https://karyakram-web.onrender.com/", collectors.framework);
    const ruleIds = new Set(unified.map(f => f.ruleId));
    assert.ok(ruleIds.has("exp.privacy_legitimacy"));
    assert.ok(ruleIds.has("exp.footer_present"));
    assert.ok(ruleIds.has("onpage.thin_content"));
    // Framework-tailored sitemap prompt
    const sitemapF = unified.find(f => f.ruleId === "crawl.sitemap_present");
    assert.equal(sitemapF?.fixPrompt.includes("Next.js"), false);

    // Site-wide canonical dedup removes single-page `onpage.canonical`
    const siteRes = evaluateSiteWideChecks(
      [
        extractCrawledPage({
          url: "https://karyakram-web.onrender.com/",
          finalUrl: "https://karyakram-web.onrender.com/",
          status: 200,
          depth: 0,
          source: "seed",
          seedHostname: "karyakram-web.onrender.com",
          allowSubdomains: false,
          html: '<a aria-hidden="true" href="/hidden"></a><a href="/real"></a><a href="/ok">OK</a>',
        }),
        extractCrawledPage({
          url: "https://karyakram-web.onrender.com/auth",
          finalUrl: "https://karyakram-web.onrender.com/auth",
          status: 200,
          depth: 1,
          source: "nav",
          seedHostname: "karyakram-web.onrender.com",
          allowSubdomains: false,
          html: '<a href="/">Home</a>',
        }),
      ],
      { totalDiscovered: 10, framework: { id: "vite_react", label: "Vite / React SPA" } }
    );
    // Partial crawl skips single_inbound_link
    assert.equal(siteRes.find(f => f.ruleId === "site.single_inbound_link")?.status, "unknown");
    // Broken canonicals is unknown when 0 canonicals exist
    assert.equal(siteRes.find(f => f.ruleId === "site.broken_canonicals")?.status, "unknown");
    // Empty anchor skips aria-hidden link and captures sample `/real`
    const ea = siteRes.find(f => f.ruleId === "site.empty_anchors");
    assert.equal(ea?.status, "warn");
    assert.ok(ea?.fixPrompt.includes("/real"));
    assert.equal(ea?.fixPrompt.includes("/hidden"), false);

    // mergeSiteWideFindings drops duplicate single-page canonical warning
    const merged = mergeSiteWideFindings(th, siteRes);
    assert.equal(merged.findings.some(f => f.ruleId === "onpage.canonical"), false);
    assert.equal(merged.findings.some(f => f.ruleId === "site.missing_canonicals"), true);
  });

  it("ignores single-letter toolbar buttons in CTA selection and separates public Google API keys from critical secrets", () => {
    assert.equal(selectPrimaryCta(["R", "O", "T", "Export"]), "Export");
    assert.equal(selectPrimaryCta(["The Newsletter Book", "Start a newsletter"]), "Start a newsletter");

    const baseCollectors: SiteCollectorsBundle = {
      headers: {
        available: true, isHttps: true, statusCode: 200, finalUrl: "https://tally.so/",
        hsts: "max-age=31536000", csp: null, xContentTypeOptions: "nosniff",
        referrerPolicy: "strict-origin-when-cross-origin", xFrameOptions: "DENY",
        contentEncoding: "br", cacheControl: "public, max-age=300",
        accessControlAllowOrigin: null, accessControlAllowCredentials: null,
        serverHeader: null, poweredByHeader: null, cookieIssues: [],
        htmlSizeBytes: 5000, ttfbMs: 100, redirectCount: 0,
      },
      tls: { available: true, valid: true, issuer: "LE", validTo: "2027-06-01T00:00:00Z", daysUntilExpiry: 90, protocol: "TLSv1.3" },
      dnsEmail: { available: true, hasSpf: true, spfRecord: "v=spf1 ~all", hasDmarc: true, dmarcRecord: "v=DMARC1; p=none;" },
      robotsSitemap: { available: true, hasRobotsTxt: true, blocksRoot: false, blockedAiCrawlers: [], sitemapUrls: [], hasSitemapXml: true, sitemapUrlCount: 10, hasLlmsTxt: false },
      exposure: {
        available: true,
        secretHits: [{ kind: "google_api_key", label: "Google API key", redactedPreview: "AIza****", sourceUrl: "https://tally.so/", confidence: "medium" }],
        publicSourceMaps: [], mixedContentUrls: [], scriptsScanned: 2,
      },
      crux: { available: false, lcpMs: { p75: null, category: null }, inpMs: { p75: null, category: null }, cls: { p75: null, category: null }, formFactor: "PHONE" },
      pageMeta: extractPageMetaSignals("<html><head><title>Tally</title></head><body><h1>Forms</h1></body></html>", "https://tally.so/"),
    };

    const res = evaluateTechnicalHealth({ url: "https://tally.so/", domain: "tally.so", collectors: baseCollectors });
    const sec = res.findings.find(f => f.ruleId === "sec.exposed_secrets");
    assert.equal(sec?.status, "warn");
    assert.equal(sec?.level, "notice");
    assert.ok(sec?.observation.includes("HTTP referrer"));
  });
});
