// ═══════════════════════════════════════════════════════════════════════════════
// SiteCheck Accuracy Benchmark Runner (Sprint P3.3)
//
// Zero-Supabase, zero-extra-dependency runner executing the EXACT production
// pipeline:
//   HTML / live URL -> Cheerio extraction -> js-shell -> Structural Parser
//   -> Website Understanding -> Evidence Engine -> Technical Health / Exposure
//
// Usage:
//   node scripts/benchmark-sites.mjs            # Offline labelled fixtures
//   node scripts/benchmark-sites.mjs --write    # Write docs/benchmarks/P3_3_BENCHMARK_REPORT.md
//   node scripts/benchmark-sites.mjs --live     # Also probe live famous URLs (needs internet)
// ═══════════════════════════════════════════════════════════════════════════════

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// Load TypeScript compiler already in devDependencies (zero extra packages)
const ts = require(path.join(ROOT, "node_modules", "typescript"));
const cheerio = require(path.join(ROOT, "node_modules", "cheerio"));

// Minimal in-memory CommonJS loader for `.ts` files with `@/` alias support
const tsModuleCache = new Map();
function resolveTsPath(specifier, fromFile) {
  let base;
  if (specifier.startsWith("@/")) {
    base = path.join(ROOT, specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    base = path.resolve(path.dirname(fromFile), specifier);
  } else {
    return null;
  }
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

function loadTs(filePath) {
  const abs = path.resolve(filePath);
  if (tsModuleCache.has(abs)) return tsModuleCache.get(abs).exports;

  const source = fs.readFileSync(abs, "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: abs,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      skipLibCheck: true,
    },
  });

  const mod = { exports: {} };
  tsModuleCache.set(abs, mod);

  const localRequire = (spec) => {
    const resolved = resolveTsPath(spec, abs);
    if (resolved) return loadTs(resolved);
    return require(spec);
  };

  const fn = new Function("exports", "require", "module", "__filename", "__dirname", outputText);
  fn(mod.exports, localRequire, mod, abs, path.dirname(abs));
  return mod.exports;
}

const { parseStructuralFacts } = loadTs(path.join(ROOT, "lib/audit/structural-parser/index.ts"));
const { buildWebsiteUnderstanding } = loadTs(path.join(ROOT, "lib/audit/website-understanding/index.ts"));
const { buildEvidenceGraph } = loadTs(path.join(ROOT, "lib/audit/evidence-engine/index.ts"));
const { evaluateTechnicalHealth } = loadTs(path.join(ROOT, "lib/audit/technical-health/index.ts"));
const { detectJsShell } = loadTs(path.join(ROOT, "lib/audit/js-shell.ts"));
const { scanContentForExposures } = loadTs(path.join(ROOT, "lib/audit/collectors/exposure-scan.ts"));
const { extractPageMetaSignals } = loadTs(path.join(ROOT, "lib/audit/collectors/page-meta.ts"));
const { safeFetch, assertSafeUrl } = loadTs(path.join(ROOT, "lib/security/url-guard.ts"));

const TRUST_KEYWORDS = [
  "testimonial", "review", "stars", "rated", "customer", "client",
  "said about", "what our", "feedback", "5 star", "★", "⭐",
];
const CTA_SELECTORS = [
  "a[href*='contact']", "a[href*='book']", "a[href*='get-started']",
  "a[href*='signup']", "a[href*='sign-up']", "a[href*='free']",
  "a[href*='demo']", "a[href*='trial']", "button[type='submit']",
  ".cta", "#cta", "[class*='cta']", "[id*='cta']",
  "a.btn", "a.button", "button.btn", ".btn-primary", ".button-primary",
  "[role='button']", "a[class*='bg-']", "button[class*='bg-']",
  "[data-testid*='cta']", "[data-cy*='cta']",
];
const SOCIAL_DOMAINS = [
  "twitter.com", "x.com", "linkedin.com", "facebook.com",
  "instagram.com", "youtube.com", "tiktok.com",
];
const PHONE_REGEX = /(\+?\d[\d\s\-().]{7,}\d)/g;
const EMAIL_REGEX = /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g;

function inferPageType(data) {
  const lower = data.bodyText.toLowerCase();
  const ctaLower = data.ctaTexts.map((t) => t.toLowerCase()).join(" ");
  if (/add to cart|buy now|shop|checkout|shopify/i.test(lower + ctaLower)) return "ecommerce";
  if (/saas|software|dashboard|free trial|sign up|subscription/i.test(lower + ctaLower) && data.hasPricing) return "saas";
  if (/portfolio|case study|my work|projects|hire me/i.test(lower)) return "portfolio";
  if (/restaurant|menu|reservation|café|cafe|dine/i.test(lower)) return "local_business";
  if (/blog|article|post|newsletter/i.test(lower) && !data.hasPricing) return "blog";
  if (/service|consult|agency|studio|freelance|coach/i.test(lower)) return "service_business";
  return "unknown";
}

// Mirrors lib/audit/scraper.ts Cheerio extraction verbatim (no Puppeteer/Supabase)
function extractFromHtml(url, html, httpStatus = 200) {
  const $ = cheerio.load(html);
  const title = $("title").first().text().trim() || "";
  const metaDescription = $("meta[name='description']").attr("content")?.trim() || "";
  const hasViewport = $("meta[name='viewport']").length > 0;
  const h1s = $("h1").map((_, el) => $(el).text().trim()).get().filter(Boolean);
  const h2s = $("h2").map((_, el) => $(el).text().trim()).get().filter(Boolean);
  const h3s = $("h3").map((_, el) => $(el).text().trim()).get().filter(Boolean);
  const bodyText = $("body").text().replace(/\s+/g, " ").trim();
  const bodyWordCount = bodyText ? bodyText.split(/\s+/).length : 0;

  const structuredDataTypes = [];
  $("script[type='application/ld+json']").each((_, el) => {
    try {
      const parsed = JSON.parse($(el).text());
      if (parsed?.["@type"]) structuredDataTypes.push(String(parsed["@type"]));
    } catch { /* ignore */ }
  });

  const phones = bodyText.match(PHONE_REGEX) || [];
  const hasPhone = phones.length > 0 || $("a[href^='tel:']").length > 0;
  const emails = bodyText.match(EMAIL_REGEX) || [];
  const hasEmail = emails.length > 0 || $("a[href^='mailto:']").length > 0;
  const hasAddress = /\d+\s+[A-Z][a-z]+\s+(Street|St|Ave|Avenue|Rd|Road|Blvd|Drive|Dr)\b/i.test(bodyText);

  const socialLinks = [];
  $("a[href]").each((_, el) => {
    const href = ($(el).attr("href") || "").toLowerCase();
    if (SOCIAL_DOMAINS.some((d) => href.includes(d))) socialLinks.push(href);
  });
  const hasSocialLinks = socialLinks.length > 0;

  const ctaSet = new Set();
  for (const sel of CTA_SELECTORS) {
    $(sel).each((_, el) => {
      const t = $(el).text().trim().replace(/\s+/g, " ");
      if (t && t.length <= 40) ctaSet.add(t);
    });
  }
  const ctaTexts = Array.from(ctaSet).slice(0, 8);
  const ctaCount = ctaTexts.length;

  const hasTestimonials =
    TRUST_KEYWORDS.some((kw) => bodyText.toLowerCase().includes(kw)) ||
    $("[itemtype*='Review'], [class*='testimonial'], [class*='review']").length > 0;
  const aboutInNav = $("nav a, header a").toArray().some((el) => {
    const t = $(el).text().toLowerCase();
    const h = ($(el).attr("href") || "").toLowerCase();
    return t.includes("about") || h.includes("about");
  });
  const hasAboutPage = aboutInNav || $("a[href*='about']").length > 0;
  const hasPrivacyPolicy = $("a[href*='privacy']").length > 0 || bodyText.toLowerCase().includes("privacy policy");
  const forms = $("form");
  const hasContactForm = forms.length > 0;
  const formFieldCount = Math.max(
    ...forms.toArray().map((f) => $(f).find("input:not([type=hidden]):not([type=submit]), textarea, select").length),
    0
  );
  const hasPricing =
    $("[class*='pric']").length > 0 ||
    /\$[\d,]+|\₹[\d,]+|per month|\/mo|pricing/i.test(bodyText);
  const hasTrustBadges = $("[class*='badge'], [class*='trust'], [class*='certif'], [class*='award']").length > 0;
  const imageCount = $("img").length;
  const hasFooter = $("footer").length > 0;
  const navLinks = $("nav a, header a, [role='navigation'] a, .menu a")
    .map((_, el) => $(el).text().trim())
    .get()
    .filter((t) => t.length > 0 && t.length < 30)
    .slice(0, 10);
  const internalLinks = $("a[href^='/'], a[href^='#']").length;
  const pageType = inferPageType({ bodyText, hasPricing, hasContactForm, ctaTexts, h1s });

  const shellCheck = detectJsShell(html);
  const scrapedData = {
    title, metaDescription, h1s, h2s, h3s,
    hasPhone, phoneNumber: phones[0] || "", hasEmail, emailAddress: emails[0] || "",
    hasAddress, hasSocialLinks, socialLinks,
    ctaTexts, ctaCount, hasTestimonials, hasAboutPage, aboutInNav,
    hasPrivacyPolicy, hasContactForm, formFieldCount, hasPricing,
    hasTrustBadges, imageCount, hasFooter, navLinks,
    internalLinks, hasViewport, bodyWordCount, pageType,
    structuredDataTypes,
  };
  const diagnostics = {
    htmlLength: html.length,
    renderedHtmlLength: html.length,
    dataCompleteness: 80,
    scrapeSuccess: html.length > 0 && httpStatus < 400,
    scrapeQuality: shellCheck.isJsShell ? "LOW" : "HIGH",
    pageErrors: 0,
    blockedRequests: 0,
    challengeDetected: false,
    captchaDetected: false,
    accessDeniedDetected: httpStatus === 401 || httpStatus === 403,
    bodyWordCount,
    navCount: navLinks.length,
    ctaCount,
    imageCount,
    failureReasonCode: null,
    httpStatus,
    finalUrl: url,
    redirectCount: 0,
    scrapeNotes: [],
    scrapeSnapshot: { title, metaDescription, h1Count: h1s.length, h2Count: h2s.length, navLinkCount: navLinks.length, ctaCount, structuredDataTypes },
    extractionSources: {},
    extractionCoverage: {},
    isJsShell: shellCheck.isJsShell,
  };
  return { scrapedData, diagnostics, shellCheck };
}

function runPipelineCase(fixture) {
  const domain = new URL(fixture.url).hostname.replace(/^www\./, "");
  const { scrapedData, diagnostics, shellCheck } = extractFromHtml(fixture.url, fixture.html, fixture.httpStatus ?? 200);
  const pageSpeed = { passed: false, unavailable: true, performance: 0, seo: 0, accessibility: 0, bestPractices: 0, lcp: 0, cls: 0, fcp: 0, speedIndex: 0, ttfb: 0 };

  const facts = parseStructuralFacts(fixture.url, domain, scrapedData, diagnostics, pageSpeed);
  const wuRes = buildWebsiteUnderstanding(facts);
  const wu = wuRes.data;
  const evGraph = buildEvidenceGraph(facts, wu);

  const pageMeta = extractPageMetaSignals(fixture.html, fixture.url);
  const secretHits = scanContentForExposures(fixture.html, fixture.url);
  const publicSourceMaps = Array.isArray(fixture.sourceMaps) ? [...fixture.sourceMaps] : [];
  const exposure = {
    available: true,
    secretHits,
    publicSourceMaps,
    mixedContentUrls: pageMeta.mixedContentUrls ?? [],
    scriptsScanned: 0,
  };
  // Include a synthetic runtime-assembled secret test check if fixture requests it
  const headersLower = {};
  for (const [k, v] of Object.entries(fixture.headers ?? {})) {
    headersLower[k.toLowerCase()] = String(v);
  }
  const hasHttps = fixture.url.startsWith("https://");
  const th = evaluateTechnicalHealth({
    url: fixture.url,
    domain,
    collectors: {
      headers: {
        available: true,
        isHttps: hasHttps,
        statusCode: fixture.httpStatus ?? 200,
        finalUrl: fixture.url,
        hsts: headersLower["strict-transport-security"] ?? null,
        csp: headersLower["content-security-policy"] ?? null,
        xContentTypeOptions: headersLower["x-content-type-options"] ?? null,
        referrerPolicy: headersLower["referrer-policy"] ?? null,
        xFrameOptions: headersLower["x-frame-options"] ?? null,
        contentEncoding: "gzip",
        cacheControl: "max-age=3600",
        accessControlAllowOrigin: headersLower["access-control-allow-origin"] ?? null,
        accessControlAllowCredentials: headersLower["access-control-allow-credentials"] ?? null,
        serverHeader: null,
        poweredByHeader: null,
        cookieIssues: [],
        htmlSizeBytes: fixture.html.length,
        ttfbMs: 120,
        redirectCount: 0,
      },
      tls: {
        available: hasHttps,
        valid: hasHttps ? true : null,
        issuer: hasHttps ? "Test CA" : null,
        validTo: hasHttps ? "2027-12-01T00:00:00Z" : null,
        daysUntilExpiry: hasHttps ? 340 : null,
        protocol: hasHttps ? "TLSv1.3" : null,
      },
      dnsEmail: {
        available: true,
        hasSpf: true,
        spfRecord: "v=spf1 ~all",
        hasDmarc: true,
        dmarcRecord: "v=DMARC1; p=quarantine;",
      },
      robotsSitemap: {
        available: true,
        hasRobotsTxt: true,
        blocksRoot: false,
        blockedAiCrawlers: [],
        sitemapUrls: [],
        hasSitemapXml: true,
        sitemapUrlCount: 10,
        hasLlmsTxt: false,
      },
      exposure,
      crux: {
        available: false,
        lcpMs: { p75: null, category: null },
        inpMs: { p75: null, category: null },
        cls: { p75: null, category: null },
        formFactor: "PHONE",
      },
      pageMeta,
    },
  });

  const predictedType = wu.classification.primary.type;
  const predictedPurpose = wu.purposeClassification.primary;
  const runnerUp = wu.classification.alternatives[0]
    ? `${wu.classification.alternatives[0].type} (${wu.classification.alternatives[0].confidence})`
    : "none";
  const leakRuleIds = new Set(["sec.exposed_secrets", "sec.public_source_maps", "sec.mixed_content"]);
  const passiveLeakFindings = th.findings.filter(
    (f) => leakRuleIds.has(f.ruleId) && (f.status === "fail" || f.status === "warn")
  );
  const hasExposureAlert = passiveLeakFindings.length > 0;

  return {
    id: fixture.id,
    name: fixture.name,
    url: fixture.url,
    predictedType,
    typeConfidence: wu.classification.primary.confidence,
    runnerUp,
    matchedSignals: wu.classification.primary.matchedSignals,
    predictedPurpose,
    isJsShell: shellCheck.isJsShell,
    hasExposureAlert,
    exposureIssues: th.counts.exposureIssues,
    passiveLeakCount: passiveLeakFindings.length,
    evidenceCount: evGraph.metadata.totalEvidence,
    siteHealthScore: th.siteHealthScore.score,
    typeMatch: predictedType === fixture.expected.siteType,
    purposeMatch: fixture.expected.acceptedPurposes.includes(predictedPurpose),
    shellMatch: shellCheck.isJsShell === fixture.expected.isJsShell,
    exposureMatch: hasExposureAlert === fixture.expected.hasExposureAlert,
    expected: fixture.expected,
  };
}

async function runLiveSites() {
  const targets = [
    { id: "live_github", name: "GitHub (Live)", url: "https://github.com/", expected: { siteType: "saas", acceptedPurposes: ["User Acquisition", "Direct Sales"], isJsShell: false, hasExposureAlert: false } },
    { id: "live_stripe", name: "Stripe (Live)", url: "https://stripe.com/", expected: { siteType: "saas", acceptedPurposes: ["Direct Sales", "Lead Generation", "User Acquisition"], isJsShell: false, hasExposureAlert: false } },
    { id: "live_notion", name: "Notion (Live)", url: "https://www.notion.so/", expected: { siteType: "saas", acceptedPurposes: ["User Acquisition", "Direct Sales"], isJsShell: false, hasExposureAlert: false } },
    { id: "live_canva", name: "Canva (Live)", url: "https://www.canva.com/", expected: { siteType: "saas", acceptedPurposes: ["User Acquisition", "Direct Sales"], isJsShell: false, hasExposureAlert: false } },
    { id: "live_aliabdaal", name: "Ali Abdaal (Live)", url: "https://aliabdaal.com/", expected: { siteType: "creator", acceptedPurposes: ["Audience Building", "Brand Awareness", "Lead Generation"], isJsShell: false, hasExposureAlert: false } },
  ];
  const results = [];
  for (const t of targets) {
    try {
      await assertSafeUrl(t.url);
      const res = await safeFetch(t.url, { timeoutMs: 12000, maxRedirects: 5, maxBytes: 2 * 1024 * 1024 });
      results.push(runPipelineCase({ ...t, html: res.body, httpStatus: res.status, headers: res.headers }));
    } catch (err) {
      results.push({ id: t.id, name: t.name, url: t.url, error: err?.message ?? String(err) });
    }
  }
  return results;
}

function summarize(results) {
  const valid = results.filter((r) => !r.error);
  const n = valid.length || 1;
  const pct = (k) => `${Math.round((valid.filter((r) => r[k]).length / n) * 100)}% (${valid.filter((r) => r[k]).length}/${valid.length})`;
  return {
    total: results.length,
    evaluated: valid.length,
    typeAccuracy: pct("typeMatch"),
    purposeAccuracy: pct("purposeMatch"),
    shellAccuracy: pct("shellMatch"),
    exposureAccuracy: pct("exposureMatch"),
  };
}

function toMarkdown(offlineResults, liveResults) {
  const s = summarize(offlineResults);
  const lines = [
    "# Sprint P3.3 — Accuracy Benchmark Report",
    "",
    `**Generated:** ${new Date().toISOString()}  `,
    "**Supabase required:** No (runs `parseStructuralFacts → buildWebsiteUnderstanding → buildEvidenceGraph → evaluateTechnicalHealth` locally in-memory).",
    "",
    "## Offline Labelled Fixtures Summary",
    "",
    `| Metric | Accuracy |`,
    `|---|---|`,
    `| Site Type Classification | **${s.typeAccuracy}** |`,
    `| Primary Purpose Classification | **${s.purposeAccuracy}** |`,
    `| JS-Shell Detection | **${s.shellAccuracy}** |`,
    `| Passive Exposure Detection | **${s.exposureAccuracy}** |`,
    "",
    "## Per-Site Results",
    "",
    "| Site | Expected Type | Predicted Type (Conf) | Runner-Up | Purpose | JS Shell | Leaks / Sec Issues | Evidence | Score | Pass? |",
    "|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const r of offlineResults) {
    const ok = r.typeMatch && r.purposeMatch && r.shellMatch && r.exposureMatch;
    lines.push(
      `| ${r.name} | \`${r.expected.siteType}\` | \`${r.predictedType}\` (${r.typeConfidence}) | ${r.runnerUp} | ${r.predictedPurpose} | ${r.isJsShell} | ${r.passiveLeakCount} / ${r.exposureIssues} | ${r.evidenceCount} | ${r.siteHealthScore ?? "N/A"} | ${ok ? "PASS" : "MISS"} |`
    );
  }
  if (liveResults && liveResults.length > 0) {
    const ls = summarize(liveResults);
    lines.push("", "## Live Websites Probe", "", `Site Type: **${ls.typeAccuracy}** | Purpose: **${ls.purposeAccuracy}**`, "");
    for (const r of liveResults) {
      if (r.error) lines.push(`- **${r.name}**: error — \`${r.error}\``);
      else lines.push(`- **${r.name}**: predicted \`${r.predictedType}\` (${r.typeConfidence}), purpose \`${r.predictedPurpose}\`, jsShell=${r.isJsShell}, evidence=${r.evidenceCount}`);
    }
  }
  lines.push("");
  return lines.join("\n");
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const fixtures = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/benchmark-sites.json"), "utf8"));
  const offlineResults = fixtures.map(runPipelineCase);
  const s = summarize(offlineResults);

  console.log("=== Offline Benchmark Results ===");
  for (const r of offlineResults) {
    const flags = [
      r.typeMatch ? "TYPE:OK" : `TYPE:MISS(${r.predictedType}!=${r.expected.siteType})`,
      r.purposeMatch ? "PURP:OK" : `PURP:MISS(${r.predictedPurpose})`,
      r.shellMatch ? "SHELL:OK" : `SHELL:MISS(${r.isJsShell})`,
      r.exposureMatch ? "EXP:OK" : `EXP:MISS(${r.hasExposureAlert})`,
    ].join(" ");
    console.log(`- ${r.id.padEnd(22)} ${flags} | conf=${r.typeConfidence} runnerUp=${r.runnerUp} ev=${r.evidenceCount}`);
  }
  console.log(`\nSUMMARY: type=${s.typeAccuracy} | purpose=${s.purposeAccuracy} | jsShell=${s.shellAccuracy} | exposure=${s.exposureAccuracy}`);

  let liveResults = null;
  if (args.has("--live")) {
    console.log("\n=== Running Live Website Probe ===");
    liveResults = await runLiveSites();
    for (const r of liveResults) {
      if (r.error) console.log(`- ${r.id}: ERROR ${r.error}`);
      else console.log(`- ${r.id}: type=${r.predictedType} (${r.typeConfidence}) purpose=${r.predictedPurpose} jsShell=${r.isJsShell} ev=${r.evidenceCount}`);
    }
  }

  if (args.has("--write")) {
    const outPath = path.join(ROOT, "docs/benchmarks/P3_3_BENCHMARK_REPORT.md");
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, toMarkdown(offlineResults, liveResults), "utf8");
    console.log(`\nWrote report: ${outPath}`);
  }

  if (args.has("--assert")) {
    const failed = offlineResults.filter(
      (r) => !r.typeMatch || !r.purposeMatch || !r.shellMatch || !r.exposureMatch
    );
    if (failed.length > 0) {
      console.error(`Benchmark assertion failed on ${failed.length} fixture(s): ${failed.map((f) => f.id).join(", ")}`);
      process.exit(1);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
