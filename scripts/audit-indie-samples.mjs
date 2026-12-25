// ═══════════════════════════════════════════════════════════════════════════════
// Multi-Site Generalization Audit Script (zero Supabase, never prints secrets)
//
// Runs the EXACT production pipeline across diverse real-world indie websites
// (different frameworks, hosting stacks, and site types) and saves PDFs +
// prints a structured accuracy/quality summary for honest review.
//
// Usage: node scripts/audit-indie-samples.mjs [url1 url2 ...]
// ═══════════════════════════════════════════════════════════════════════════════

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const envPath = path.join(ROOT, ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
    if (m && !(m[1] in process.env)) {
      process.env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, "");
    }
  }
}

const ts = require(path.join(ROOT, "node_modules", "typescript"));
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

const { runAudit } = loadTs(path.join(ROOT, "lib/audit/index.ts"));
const { renderUrlWithBrowser } = loadTs(path.join(ROOT, "lib/audit/scraper.ts"));
const { crawlWebsite } = loadTs(path.join(ROOT, "lib/audit/crawler/index.ts"));
const { evaluateSiteWideChecks, mergeSiteWideFindings } = loadTs(path.join(ROOT, "lib/audit/technical-health/index.ts"));
const { mergeActionableFindings } = loadTs(path.join(ROOT, "lib/audit/experience-engine/scores.ts"));
const { generateV3PDFReport } = loadTs(path.join(ROOT, "lib/pdf/v3-report-pdf.ts"));

const OUT_DIR = path.join(ROOT, "docs/benchmarks/indie-samples");
fs.mkdirSync(OUT_DIR, { recursive: true });

const DEFAULT_SITES = [
  "https://tally.so",            // Bootstrapped indie SaaS (Next.js)
  "https://plausible.io",        // Indie privacy-first SaaS (non-Next.js)
  "https://buttondown.com",      // Solo-founder newsletter SaaS
  "https://astro.build",         // Open-source web framework (Astro)
  "https://www.joshwcomeau.com", // Indie educator / blog / course site
  "https://excalidraw.com",      // Client-rendered SPA app (Vite/React canvas)
];

const urls = process.argv.slice(2).length > 0 ? process.argv.slice(2) : DEFAULT_SITES;
const results = [];

for (const url of urls) {
  const slug = url.replace(/^https?:\/\//, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
  console.log(`\n=== [${slug}] Auditing ${url} ===`);
  try {
    const record = await runAudit({ url });
    let th = record.technicalHealth;
    let pagesCrawled = 1;
    let pagesDiscovered = 1;
    let pages = [];

    try {
      const crawlRes = await crawlWebsite(
        url,
        { maxPages: 5, maxDepth: 2, maxDurationMs: 35_000, delayMs: 200, maxJsRenders: 2 },
        { renderJsFn: renderUrlWithBrowser }
      );
      pagesCrawled = crawlRes.pagesCrawled;
      pagesDiscovered = crawlRes.pagesDiscovered;
      if (crawlRes.pages.length > 0 && th) {
        const siteWide = evaluateSiteWideChecks(crawlRes.pages, {
          totalDiscovered: crawlRes.pagesDiscovered,
          framework: th.framework ?? null,
        });
        th = mergeSiteWideFindings(th, siteWide);
        pages = crawlRes.pages.map(p => ({
          url: p.url,
          status: p.status,
          depth: p.depth,
          title: p.title,
          wordCount: p.bodyWordCount,
          ttfbMs: p.ttfbMs,
        }));
      }
    } catch (crawlErr) {
      console.warn(`  Crawl warning: ${crawlErr?.message ?? crawlErr}`);
    }

    const wu = record.websiteUnderstanding;
    const expReport = wu?.experienceReport ?? null;
    const unified = mergeActionableFindings(th.findings, expReport, record.url, th.framework ?? null);
    const pdfBuf = await generateV3PDFReport({
      domain: record.domain,
      url: record.url,
      createdAt: new Date().toISOString(),
      pagesCrawled,
      pagesDiscovered,
      technicalHealth: th,
      psiRich: record.psiRich ?? null,
      cruxData: record.cruxData ?? null,
      understanding: wu
        ? {
            websiteType: wu.websiteType || "unknown",
            primaryGoal: wu.primaryGoal || "Unknown",
            targetAudience: wu.targetAudience || "General Audience",
            businessModel: wu.businessModel || "Unknown",
            primaryCTA: wu.conversion?.primaryCTA ?? null,
            journeySteps: Array.isArray(wu.userJourney?.steps)
              ? wu.userJourney.steps.map(s => s.label).filter(Boolean).slice(0, 6)
              : [],
            confidence: typeof wu.confidence === "number" ? wu.confidence : 0,
          }
        : null,
      experienceScores: record.scores
        ? {
            overall: record.scores.overall ?? 0,
            trust: record.scores.trust?.score ?? 0,
            clarity: record.scores.clarity?.score ?? 0,
            conversion: record.scores.conversion?.score ?? 0,
          }
        : null,
      experienceReport: expReport,
      pages,
      evidenceTotal: record.evidenceGraph?.metadata?.totalEvidence ?? 0,
      evidenceSample: Array.isArray(record.evidenceGraph?.evidence)
        ? record.evidenceGraph.evidence.slice(0, 30).map(e => ({
            id: String(e.id || ""),
            category: String(e.category || ""),
            title: String(e.title || ""),
            confidence: typeof e.confidence === "number" ? e.confidence : undefined,
          }))
        : [],
      engineVersion: "2.0.0",
    });

    const pdfPath = path.join(OUT_DIR, `${slug}.pdf`);
    fs.writeFileSync(pdfPath, pdfBuf);

    const summary = {
      url,
      domain: record.domain,
      brand: wu?.siteIdentity?.brandName ?? null,
      type: wu?.websiteType ?? "unknown",
      confidence: wu?.confidence ?? 0,
      purpose: wu?.primaryGoal ?? null,
      audience: wu?.targetAudience ?? null,
      cta: wu?.conversion?.primaryCTA ?? null,
      stack: th.framework?.label ?? "Web App",
      pages: `${pagesCrawled}/${pagesDiscovered}`,
      health: th.siteHealthScore.score,
      exp: record.scores?.overall ?? null,
      trust: record.scores?.trust?.score ?? null,
      clarity: record.scores?.clarity?.score ?? null,
      conv: record.scores?.conversion?.score ?? null,
      errors: th.counts.errors,
      warnings: th.counts.warnings,
      exposure: th.counts.exposureIssues,
      passed: th.counts.passed,
      unknown: th.counts.unknown,
      jsShell: Boolean(record.scrapeDiagnostics?.isJsShell),
      rawWords: record.scrapeDiagnostics?.scrapeSuccess ? record.scrapedData?.bodyWordCount : 0,
      h1: record.scrapedData?.h1s?.[0]?.slice(0, 70) ?? null,
      ttfb: th.findings.find(f => f.ruleId === "perf.ttfb")?.observation ?? null,
      exposureObs: th.findings.find(f => f.ruleId === "sec.exposed_secrets")?.observation ?? null,
      consoleObs: th.findings.find(f => f.ruleId === "psi.console_errors")?.observation ?? null,
      psiMobPerf: record.psiRich?.mobile?.performanceScore ?? null,
      psiOpps: (record.psiRich?.mobile?.topOpportunities ?? []).slice(0, 2).map(o => `${o.title}${o.displayValue ? ` (${o.displayValue})` : ""}`),
      crux: record.cruxData?.available ? `LCP ${record.cruxData.lcpMs.p75}ms / INP ${record.cruxData.inpMs.p75}ms / CLS ${record.cruxData.cls.p75}` : "unavailable",
      expProfile: expReport?.profile?.label ?? null,
      rootCauses: (expReport?.rootCauses ?? []).map(r => r.title),
      top3: unified.slice(0, 3).map(f => ({ ruleId: f.ruleId, level: f.level, domain: f.domain, title: f.title, obs: f.observation.slice(0, 140) })),
      samplePrompt: unified[0]?.fixPrompt?.slice(0, 260) ?? null,
      pdfPath,
    };
    results.push(summary);

    console.log(`  BRAND="${summary.brand}" | TYPE=${summary.type} (${summary.confidence}) | STACK=${summary.stack} | PAGES=${summary.pages}`);
    console.log(`  SCORES: Health=${summary.health} | Exp=${summary.exp} (Trust=${summary.trust}, Clarity=${summary.clarity}, Conv=${summary.conv}) | PSI_Mob=${summary.psiMobPerf}`);
    console.log(`  COUNTS: err=${summary.errors} warn=${summary.warnings} exp=${summary.exposure} pass=${summary.passed} na=${summary.unknown} | jsShell=${summary.jsShell}`);
    console.log(`  CTA="${summary.cta}" | H1="${summary.h1}"`);
    console.log(`  EXPOSURE: ${summary.exposureObs}`);
    console.log(`  TTFB: ${summary.ttfb}`);
    console.log(`  TOP3:`);
    for (const t of summary.top3) {
      console.log(`    - [${t.level}/${t.domain}] ${t.title} — ${t.obs}`);
    }
    if (summary.rootCauses.length > 0) {
      console.log(`  ROOT_CAUSES: ${summary.rootCauses.join(" | ")}`);
    }
  } catch (err) {
    console.error(`  FAILED ${url}: ${err?.message ?? err}`);
    results.push({ url, error: err?.message ?? String(err) });
  }
}

const jsonPath = path.join(OUT_DIR, "results.json");
fs.writeFileSync(jsonPath, JSON.stringify(results, null, 2));
console.log(`\nSaved JSON summary -> ${jsonPath}`);
