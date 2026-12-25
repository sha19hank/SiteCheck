// ═══════════════════════════════════════════════════════════════════════════════
// Live Sample PDF Generator (zero Supabase, never prints secrets)
//
// Runs the EXACT production pipeline:
//   runAudit() -> crawlWebsite() -> evaluateSiteWideChecks() -> generateV3PDFReport()
// Saves PDFs into docs/benchmarks/pdfs/
// ═══════════════════════════════════════════════════════════════════════════════

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// Load .env.local so PAGESPEED_API_KEY / CrUX work (never prints values)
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
const { generateV3PDFReport } = loadTs(path.join(ROOT, "lib/pdf/v3-report-pdf.ts"));

const OUT_DIR = path.join(ROOT, "docs/benchmarks/pdfs");
fs.mkdirSync(OUT_DIR, { recursive: true });

const targets = [
  { url: "https://stripe.com", file: "stripe-com-p54.pdf", pageLimit: 25 },
  { url: "https://karyakram-web.onrender.com", file: "karyakram-p54.pdf", pageLimit: 5 },
];

for (const t of targets) {
  console.log(`\n=== Auditing ${t.url} (pageLimit=${t.pageLimit}) ===`);
  const record = await runAudit({ url: t.url });
  let th = record.technicalHealth;
  let pagesCrawled = 1;
  let pagesDiscovered = 1;
  let pages = [];

  try {
    const crawlRes = await crawlWebsite(
      t.url,
      {
        maxPages: t.pageLimit,
        maxDepth: 2,
        maxDurationMs: 45_000,
        delayMs: 200,
        maxJsRenders: 3,
      },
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
  } catch (err) {
    console.warn("Multi-page crawl warning:", err?.message ?? err);
  }

  const wu = record.websiteUnderstanding;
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
    experienceReport: wu?.experienceReport ?? null,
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

  const outPath = path.join(OUT_DIR, t.file);
  fs.writeFileSync(outPath, pdfBuf);
  console.log(`SAVED: ${outPath} (${Math.round(pdfBuf.length / 1024)} KB)`);
  console.log(
    `SUMMARY: health=${th.siteHealthScore.score} | exp=${record.scores?.overall} (trust=${record.scores?.trust?.score}, clarity=${record.scores?.clarity?.score}, conv=${record.scores?.conversion?.score}) | stack=${th.framework?.label || "Web App"} | pages=${pagesCrawled}/${pagesDiscovered} | type=${wu?.websiteType} (${wu?.confidence}) | brand=${wu?.siteIdentity?.brandName}`
  );
  console.log(`TTFB: ${th.findings.find(f => f.ruleId === "perf.ttfb")?.observation}`);
  console.log(`CONSOLE: ${th.findings.find(f => f.ruleId === "psi.console_errors")?.observation}`);
  console.log(`THIN: ${th.findings.find(f => f.ruleId === "onpage.thin_content")?.observation}`);
  console.log(`SPF: ${th.findings.find(f => f.ruleId === "email.spf")?.status} (${th.findings.find(f => f.ruleId === "email.spf")?.observation})`);
  const secretsF = th.findings.find(f => f.ruleId === "sec.exposed_secrets");
  const oppCount = record.psiRich?.mobile?.topOpportunities?.length ?? 0;
  console.log(`EXPOSURE: ${secretsF?.observation}`);
  console.log(`PSI_OPPS(mobile): ${oppCount}${(record.psiRich?.mobile?.topOpportunities ?? []).slice(0, 3).map(o => `\n  - ${o.title}${o.displayValue ? ` (${o.displayValue})` : ""}`).join("")}`);
  const sampleActionable = th.findings.find(f => f.ruleId === "site.duplicate_titles" && f.status === "fail")
    || th.findings.find(f => f.ruleId === "psi.mobile_performance" && (f.status === "fail" || f.status === "warn"))
    || th.findings.find(f => f.status === "fail" || f.status === "warn");
  if (sampleActionable) {
    console.log(`SAMPLE_FIX_PROMPT (${sampleActionable.ruleId}):\n${sampleActionable.fixPrompt}`);
  }
}
