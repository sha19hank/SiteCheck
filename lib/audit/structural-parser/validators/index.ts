import { StructuralFacts } from "../types";

export function validateStructuralFacts(facts: StructuralFacts): StructuralFacts {
  if (!facts) {
    throw new Error("StructuralFacts object is null or undefined");
  }

  // Ensure arrays are initialized even if empty
  if (!Array.isArray(facts.crawl.limitations.value)) {
    facts.crawl.limitations.value = [];
  }

  // Prevent negative counts
  if (facts.crawl.pagesDiscovered.value < 0) facts.crawl.pagesDiscovered.value = 0;
  if (facts.crawl.pagesVisited.value < 0) facts.crawl.pagesVisited.value = 0;
  if (facts.crawl.pagesFailed.value < 0) facts.crawl.pagesFailed.value = 0;
  if (facts.crawl.blockedPages.value < 0) facts.crawl.blockedPages.value = 0;
  
  if (facts.crawl.coveragePercentage.value < 0) facts.crawl.coveragePercentage.value = 0;
  if (facts.crawl.coveragePercentage.value > 100) facts.crawl.coveragePercentage.value = 100;

  // Validate pages object
  for (const url in facts.pages) {
    const page = facts.pages[url];
    if (page.contentMetrics.wordCount.value < 0) page.contentMetrics.wordCount.value = 0;
    if (page.contentMetrics.imageCount.value < 0) page.contentMetrics.imageCount.value = 0;
    if (page.contentMetrics.headingCount.value < 0) page.contentMetrics.headingCount.value = 0;
  }

  // Validate component inventory
  const components = ["buttons", "forms", "images", "navigation", "footers", "testimonials", "pricing", "socialLinks"] as const;
  for (const key of components) {
    if (facts.components[key].value.count < 0) {
      facts.components[key].value.count = 0;
    }
    if (!Array.isArray(facts.components[key].value.locations)) {
      facts.components[key].value.locations = [];
    }
    if (!Array.isArray(facts.components[key].value.ids)) {
      facts.components[key].value.ids = [];
    }
  }

  return facts;
}
