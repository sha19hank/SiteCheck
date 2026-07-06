import { SiteFacts, CoverageFacts } from "../types";
import { createFact } from "../utils/fact";
import { ScrapedData, ScrapeDiagnostics } from "@/types";
import { normalizeUrl, normalizeDomain } from "../normalizers";

export function buildSiteFacts(url: string, domain: string, scrapedData: ScrapedData): SiteFacts {
  const normUrl = normalizeUrl(url);
  const normDomain = normalizeDomain(domain);
  
  return {
    url: createFact(normUrl, "input", normUrl, "raw"),
    domain: createFact(normDomain, "input", normUrl, "raw")
  };
}
