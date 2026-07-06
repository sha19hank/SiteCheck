import { StructuralFacts } from "./types";
import { ScrapedData, ScrapeDiagnostics, PageSpeedData } from "@/types";
import { normalizeUrl } from "./normalizers";
import { buildSiteFacts } from "./builders/site-builder";
import { buildCoverageFacts } from "./builders/coverage-builder";
import { buildPageFact } from "./builders/page-builder";
import { buildComponentInventory } from "./builders/component-builder";
import { buildPerformanceFacts } from "./builders/performance-builder";
import { validateStructuralFacts } from "./validators";

export function parseStructuralFacts(
  url: string,
  domain: string,
  scrapedData: ScrapedData,
  diagnostics: ScrapeDiagnostics,
  pageSpeed: PageSpeedData
): StructuralFacts {
  // 1. Normalize core inputs if needed (builders use normalizers internally too)
  const normUrl = normalizeUrl(url);

  // 2. Extract facts via independent builders
  const siteFacts = buildSiteFacts(url, domain, scrapedData);
  const coverageFacts = buildCoverageFacts(normUrl, diagnostics);
  const pageFact = buildPageFact(normUrl, scrapedData, diagnostics);
  const componentsFacts = buildComponentInventory(normUrl, scrapedData);
  const performanceFacts = buildPerformanceFacts(normUrl, pageSpeed);

  // 3. Assemble structural representation
  const rawFacts: StructuralFacts = {
    site: siteFacts,
    crawl: coverageFacts,
    pages: {
      [normUrl]: pageFact
    },
    components: componentsFacts,
    performance: performanceFacts
  };

  // 4. Validate and enforce deterministic constraints
  return validateStructuralFacts(rawFacts);
}
