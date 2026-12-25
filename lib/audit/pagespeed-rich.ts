// ═══════════════════════════════════════════════════════════════════════════════
// Rich PageSpeed Insights Collector (Mobile + Desktop, All 4 Lighthouse Categories)
//
// Preserves raw Lighthouse scores unchanged and explicitly marks failures as
// `available: false` — never fabricates metrics.
// ═══════════════════════════════════════════════════════════════════════════════

const PAGESPEED_API = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

export interface PsiOpportunity {
  id: string;
  title: string;
  displayValue: string | null;
  score: number | null;
}

export interface PsiStrategyResult {
  available: boolean;
  error?: string;
  strategy: "mobile" | "desktop";
  /** Raw Lighthouse category scores (0–100), unchanged */
  performanceScore: number | null;
  accessibilityScore: number | null;
  seoScore: number | null;
  bestPracticesScore: number | null;
  lcpSeconds: number | null;
  fcpSeconds: number | null;
  cls: number | null;
  tbtMs: number | null;
  speedIndexSeconds: number | null;
  ttfbSeconds: number | null;
  totalByteWeightKb: number | null;
  consoleErrorsCount: number | null;
  /** Up to 3 actual console error messages from Lighthouse (when available). */
  consoleErrorSamples?: string[];
  deprecatedApisCount: number | null;
  topOpportunities: PsiOpportunity[];
}

export interface PageSpeedRichData {
  mobile: PsiStrategyResult;
  desktop: PsiStrategyResult;
}

function unavailableStrategy(strategy: "mobile" | "desktop", error: string): PsiStrategyResult {
  return {
    available: false,
    error,
    strategy,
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
  };
}

function numVal(
  audits: Record<string, Record<string, unknown>> | undefined,
  key: string,
  divideBy = 1
): number | null {
  const raw = audits?.[key]?.numericValue;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  return Number((raw / divideBy).toFixed(divideBy === 1000 ? 3 : 2));
}

function itemCount(
  audits: Record<string, Record<string, unknown>> | undefined,
  key: string
): number | null {
  const audit = audits?.[key];
  if (!audit) return null;
  const items = (audit.details as { items?: unknown[] } | undefined)?.items;
  return Array.isArray(items) ? items.length : 0;
}

function extractConsoleErrors(
  audits: Record<string, Record<string, unknown>> | undefined
): string[] {
  const items = (audits?.["errors-in-console"]?.details as { items?: Array<Record<string, unknown>> } | undefined)?.items;
  if (!Array.isArray(items)) return [];
  const out: string[] = [];
  for (const item of items) {
    const desc = typeof item.description === "string"
      ? item.description.replace(/\s+/g, " ").trim()
      : "";
    if (desc && out.length < 3) {
      out.push(desc.slice(0, 160));
    }
  }
  return out;
}

function catScore(
  cats: Record<string, { score?: number | null }> | undefined,
  key: string
): number | null {
  const s = cats?.[key]?.score;
  return typeof s === "number" ? Math.round(s * 100) : null;
}

async function fetchStrategy(url: string, strategy: "mobile" | "desktop"): Promise<PsiStrategyResult> {
  const apiKey = process.env.PAGESPEED_API_KEY;
  const params = new URLSearchParams();
  params.set("url", url);
  params.set("strategy", strategy);
  params.append("category", "performance");
  params.append("category", "accessibility");
  params.append("category", "seo");
  params.append("category", "best-practices");
  if (apiKey) params.set("key", apiKey);

  let data: Record<string, unknown> | null = null;
  let lastError = "PageSpeed Insights unavailable";

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${PAGESPEED_API}?${params.toString()}`, {
        signal: AbortSignal.timeout(30_000),
      });
      if (res.ok) {
        data = await res.json() as Record<string, unknown>;
        break;
      }
      lastError = `PSI ${strategy} HTTP ${res.status}`;
      if ((res.status !== 429 && res.status < 500) || attempt === 1) {
        return unavailableStrategy(strategy, lastError);
      }
      await new Promise(r => setTimeout(r, 1200 * (attempt + 1)));
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Network error";
      if (attempt === 1) return unavailableStrategy(strategy, lastError);
      await new Promise(r => setTimeout(r, 1000));
    }
  }

  if (!data) return unavailableStrategy(strategy, lastError);

  try {
    const lh = data.lighthouseResult as {
      categories?: Record<string, { score?: number | null }>;
      audits?: Record<string, Record<string, unknown>>;
    } | undefined;
    const cats = lh?.categories;
    const audits = lh?.audits;

    const opportunityIds = [
      "render-blocking-resources",
      "unused-javascript",
      "unused-css-rules",
      "uses-optimized-images",
      "modern-image-formats",
      "uses-responsive-images",
      "uses-text-compression",
      "uses-long-cache-ttl",
    ];
    const topOpportunities: PsiOpportunity[] = opportunityIds
      .map(id => {
        const a = audits?.[id];
        if (!a) return null;
        const score = typeof a.score === "number" ? a.score : null;
        if (score !== null && score >= 0.9) return null;
        return {
          id,
          title: typeof a.title === "string" ? a.title : id,
          displayValue: typeof a.displayValue === "string" ? a.displayValue.replace(/\u00a0/g, " ") : null,
          score,
        };
      })
      .filter((x): x is PsiOpportunity => x !== null)
      .slice(0, 6);

    return {
      available: true,
      strategy,
      performanceScore: catScore(cats, "performance"),
      accessibilityScore: catScore(cats, "accessibility"),
      seoScore: catScore(cats, "seo"),
      bestPracticesScore: catScore(cats, "best-practices"),
      lcpSeconds: numVal(audits, "largest-contentful-paint", 1000),
      fcpSeconds: numVal(audits, "first-contentful-paint", 1000),
      cls: numVal(audits, "cumulative-layout-shift", 1),
      tbtMs: numVal(audits, "total-blocking-time", 1),
      speedIndexSeconds: numVal(audits, "speed-index", 1000),
      ttfbSeconds: numVal(audits, "server-response-time", 1000),
      totalByteWeightKb: numVal(audits, "total-byte-weight", 1024),
      consoleErrorsCount: itemCount(audits, "errors-in-console"),
      consoleErrorSamples: extractConsoleErrors(audits),
      deprecatedApisCount: itemCount(audits, "deprecations"),
      topOpportunities,
    };
  } catch (err) {
    return unavailableStrategy(strategy, err instanceof Error ? err.message : "Invalid PSI response");
  }
}

export async function fetchPageSpeedRich(url: string): Promise<PageSpeedRichData> {
  const [mobile, desktop] = await Promise.all([
    fetchStrategy(url, "mobile"),
    fetchStrategy(url, "desktop"),
  ]);
  return { mobile, desktop };
}
