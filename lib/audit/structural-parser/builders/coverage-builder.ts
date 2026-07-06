import { CoverageFacts } from "../types";
import { createFact } from "../utils/fact";
import { ScrapeDiagnostics } from "@/types";

export function buildCoverageFacts(url: string, diagnostics: ScrapeDiagnostics): CoverageFacts {
  const limitations: string[] = [];
  
  if (diagnostics.failureReasonCode === "TIMEOUT") limitations.push("TIMEOUT");
  if (diagnostics.failureReasonCode === "CLOUDFLARE_CHALLENGE") limitations.push("CLOUDFLARE_CHALLENGE");
  if (diagnostics.failureReasonCode === "CAPTCHA") limitations.push("CAPTCHA");
  if (diagnostics.failureReasonCode === "ACCESS_DENIED") limitations.push("ACCESS_DENIED");
  
  // Single-page scraper currently, so counts are derived deterministically
  const pagesVisited = diagnostics.scrapeSuccess ? 1 : 0;
  const pagesFailed = diagnostics.scrapeSuccess ? 0 : 1;
  const coveragePercentage = diagnostics.scrapeSuccess ? 100 : 0;
  
  return {
    pagesDiscovered: createFact(1, "scraper", url, "derived"),
    pagesVisited: createFact(pagesVisited, "scraper", url, "derived"),
    pagesFailed: createFact(pagesFailed, "scraper", url, "derived"),
    blockedPages: createFact(diagnostics.accessDeniedDetected ? 1 : 0, "scraper", url, "derived"),
    redirects: createFact(diagnostics.redirectCount, "scraper", url, "raw"),
    coveragePercentage: createFact(coveragePercentage, "scraper", url, "derived"),
    limitations: createFact(limitations, "scraper", url, "derived")
  };
}
