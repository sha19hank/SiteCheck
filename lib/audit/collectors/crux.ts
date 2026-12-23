// ═══════════════════════════════════════════════════════════════════════════════
// Google Chrome UX Report (CrUX) API Collector
//
// Free API using PAGESPEED_API_KEY. Returns real-user LCP/INP/CLS only when
// Google has sufficient traffic data; otherwise marks available = false.
// ═══════════════════════════════════════════════════════════════════════════════

import type { CruxMetric, CruxResult } from "./types.ts";

const CRUX_ENDPOINT = "https://chromeuxreport.googleapis.com/v1/records:queryRecord";

function unavailableCrux(reason: string): CruxResult {
  const empty: CruxMetric = { p75: null, category: null };
  return {
    available: false,
    error: reason,
    lcpMs: empty,
    inpMs: empty,
    cls: empty,
    formFactor: "PHONE",
  };
}

function classify(metric: "lcp" | "inp" | "cls", p75: number | null): CruxMetric["category"] {
  if (p75 === null) return null;
  if (metric === "lcp") return p75 <= 2500 ? "FAST" : p75 <= 4000 ? "AVERAGE" : "SLOW";
  if (metric === "inp") return p75 <= 200 ? "FAST" : p75 <= 500 ? "AVERAGE" : "SLOW";
  return p75 <= 0.1 ? "FAST" : p75 <= 0.25 ? "AVERAGE" : "SLOW";
}

export async function collectCrux(url: string): Promise<CruxResult> {
  const apiKey = process.env.PAGESPEED_API_KEY;
  if (!apiKey) {
    return unavailableCrux("PAGESPEED_API_KEY not configured");
  }

  let origin: string;
  try {
    origin = new URL(url).origin;
  } catch {
    return unavailableCrux("Invalid URL");
  }

  try {
    const res = await fetch(`${CRUX_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ origin, formFactor: "PHONE" }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return unavailableCrux(res.status === 404 ? "Insufficient real-user traffic data" : `CrUX HTTP ${res.status}`);
    }

    const data = await res.json() as {
      record?: {
        metrics?: Record<string, { percentiles?: { p75?: number | string } }>;
      };
    };

    const metrics = data.record?.metrics;
    if (!metrics) return unavailableCrux("No CrUX metrics returned");

    const toNum = (v: number | string | undefined): number | null => {
      if (typeof v === "number") return v;
      if (typeof v === "string") {
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      }
      return null;
    };

    const lcpVal = toNum(metrics.largest_contentful_paint?.percentiles?.p75);
    const inpVal = toNum(metrics.interaction_to_next_paint?.percentiles?.p75);
    const clsVal = toNum(metrics.cumulative_layout_shift?.percentiles?.p75);

    return {
      available: true,
      lcpMs: { p75: lcpVal, category: classify("lcp", lcpVal) },
      inpMs: { p75: inpVal, category: classify("inp", inpVal) },
      cls: { p75: clsVal, category: classify("cls", clsVal) },
      formFactor: "PHONE",
    };
  } catch (err) {
    return unavailableCrux(err instanceof Error ? err.message : "CrUX request failed");
  }
}
