import { PageFact } from "../types";
import { createFact } from "../utils/fact";
import { ScrapedData, ScrapeDiagnostics } from "@/types";
import { normalizeUrl, normalizePath } from "../normalizers";

export function buildPageFact(url: string, scrapedData: ScrapedData, diagnostics: ScrapeDiagnostics): PageFact {
  const normUrl = normalizeUrl(url);
  const path = normalizePath(normUrl);
  
  const componentsPresent: string[] = [];
  if (scrapedData.hasContactForm) componentsPresent.push("ContactForm");
  if (scrapedData.hasPricing) componentsPresent.push("PricingTable");
  if (scrapedData.hasTestimonials) componentsPresent.push("Testimonials");
  if (scrapedData.hasSocialLinks) componentsPresent.push("SocialLinks");
  if (scrapedData.hasFooter) componentsPresent.push("Footer");
  if (scrapedData.navLinks.length > 0) componentsPresent.push("Navigation");
  if (scrapedData.ctaCount > 0) componentsPresent.push("Buttons");
  if (scrapedData.imageCount > 0) componentsPresent.push("Images");

  return {
    id: `page_${Buffer.from(normUrl).toString("base64").substring(0, 8)}`,
    url: createFact(normUrl, "scraper", normUrl, "raw"),
    path: createFact(path, "scraper", normUrl, "derived"),
    depth: createFact(path === "/" ? 0 : path.split("/").length - 1, "scraper", normUrl, "derived"),
    title: createFact(scrapedData.title, "rendered_dom", normUrl, "raw", { selector: "title" }),
    status: createFact(diagnostics.httpStatus, "scraper", normUrl, "raw"),
    pageType: createFact(scrapedData.pageType, "scraper", normUrl, "raw"),
    metadata: {
      description: createFact(scrapedData.metaDescription, "rendered_dom", normUrl, "raw", { selector: "meta[name='description']" }),
      keywords: createFact([], "scraper", normUrl, "derived"), // Not scraped yet
      openGraph: createFact(null, "scraper", normUrl, "derived") // Not scraped yet
    },
    componentsPresent: createFact(componentsPresent, "scraper", normUrl, "derived"),
    contentMetrics: {
      wordCount: createFact(scrapedData.bodyWordCount, "rendered_dom", normUrl, "raw"),
      imageCount: createFact(scrapedData.imageCount, "rendered_dom", normUrl, "raw"),
      headingCount: createFact(scrapedData.h1s.length + scrapedData.h2s.length + scrapedData.h3s.length, "rendered_dom", normUrl, "derived"),
      h2Count: createFact(scrapedData.h2s.length, "rendered_dom", normUrl, "raw"),
      h3Count: createFact(scrapedData.h3s.length, "rendered_dom", normUrl, "raw"),
      internalLinkCount: createFact(scrapedData.internalLinks, "rendered_dom", normUrl, "raw"),
    },
    technicalMetrics: {
      hasViewport: createFact(scrapedData.hasViewport, "rendered_dom", normUrl, "raw", { selector: "meta[name='viewport']" }),
      structuredData: createFact(scrapedData.structuredDataTypes, "json_ld", normUrl, "raw")
    },
    signals: {
      hasPrivacyPolicy: createFact(Boolean(scrapedData.hasPrivacyPolicy), "rendered_dom", normUrl, "derived"),
      hasTrustBadges: createFact(Boolean(scrapedData.hasTrustBadges), "rendered_dom", normUrl, "derived"),
      hasAboutPage: createFact(Boolean(scrapedData.hasAboutPage), "rendered_dom", normUrl, "derived"),
      hasPhone: createFact(Boolean(scrapedData.hasPhone), "rendered_dom", normUrl, "derived"),
      hasAddress: createFact(Boolean(scrapedData.hasAddress), "rendered_dom", normUrl, "derived"),
      hasEmail: createFact(Boolean(scrapedData.hasEmail), "rendered_dom", normUrl, "derived"),
    },
  };
}
