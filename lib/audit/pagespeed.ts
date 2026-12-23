import type { PageSpeedData } from "@/types";

const PAGESPEED_API = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

export async function fetchPageSpeed(url: string): Promise<PageSpeedData> {
  const apiKey = process.env.PAGESPEED_API_KEY;
  const params = new URLSearchParams({
    url,
    strategy: "mobile",
    category: "performance",
    ...(apiKey ? { key: apiKey } : {}),
  });

  let data: Record<string, unknown> | null = null;
  let lastError = "PageSpeed Insights unavailable";

  // 1 initial attempt + 1 retry for transient 429/5xx/network errors
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${PAGESPEED_API}?${params}`, {
        signal: AbortSignal.timeout(25000),
      });

      if (res.ok) {
        data = await res.json() as Record<string, unknown>;
        break;
      }

      lastError = `PSI HTTP ${res.status}`;
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt === 1) {
        return unavailablePageSpeedData(lastError);
      }
      await new Promise(r => setTimeout(r, 1200 * (attempt + 1)));
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Network error";
      if (attempt === 1) {
        return unavailablePageSpeedData(lastError);
      }
      await new Promise(r => setTimeout(r, 1000));
    }
  }

  if (!data) {
    return unavailablePageSpeedData(lastError);
  }

  try {
    const cats = (data.lighthouseResult as Record<string, unknown>)?.categories as Record<string, unknown>;
    const rawAudits = (data.lighthouseResult as Record<string, unknown>)?.audits as Record<string, Record<string, unknown>> | undefined;

    const perfScoreRaw = (cats?.performance as Record<string, unknown>)?.score;
    const performanceScore = typeof perfScoreRaw === "number" ? perfScoreRaw : 0;
    const lcp  = getNumericValue(rawAudits, "largest-contentful-paint", 0);
    const fcp  = getNumericValue(rawAudits, "first-contentful-paint", 0);
    const cls  = getNumericValue(rawAudits, "cumulative-layout-shift", 0);
    const si   = getNumericValue(rawAudits, "speed-index", 0);
    const ttfb = getNumericValue(rawAudits, "server-response-time", 0);

    const imageAudit = rawAudits?.["uses-optimized-images"];
    const imageOptimizationScore = typeof imageAudit?.score === "number"
      ? (imageAudit.score as number)
      : 0;

    const renderBlocking = rawAudits?.["render-blocking-resources"];
    const renderBlockingResources = (renderBlocking?.details as Record<string, unknown[]> | undefined)?.items?.length ?? 0;

    return {
      performanceScore,
      mobileScore: performanceScore,
      lcp,
      fcp,
      cls,
      speedIndex: si,
      ttfb,
      hasImages: Boolean(imageAudit),
      imageOptimizationScore,
      renderBlockingResources,
      passed: true,
      unavailable: false,
    };
  } catch (err) {
    return unavailablePageSpeedData(err instanceof Error ? err.message : "Invalid PSI payload");
  }
}

function getNumericValue(
  audits: Record<string, Record<string, unknown>> | undefined,
  key: string,
  fallback: number
): number {
  if (!audits?.[key]) return fallback;
  const raw = audits[key].numericValue;
  if (typeof raw !== "number") return fallback;
  // LCP, FCP, SI, TTFB come in ms — convert to seconds
  if (key !== "cumulative-layout-shift") return raw / 1000;
  return raw;
}

function unavailablePageSpeedData(errorReason: string): PageSpeedData {
  // Never fabricate measurements when PSI fails — mark explicitly unavailable.
  return {
    performanceScore: 0,
    mobileScore: 0,
    lcp: 0,
    fcp: 0,
    cls: 0,
    speedIndex: 0,
    ttfb: 0,
    hasImages: false,
    imageOptimizationScore: 0,
    renderBlockingResources: 0,
    passed: false,
    unavailable: true,
    errorReason,
  };
}
