import { ComponentInventory, ComponentFact } from "../types";
import { createFact } from "../utils/fact";
import { ScrapedData } from "@/types";

export function buildComponentInventory(url: string, scrapedData: ScrapedData): ComponentInventory {
  return {
    buttons: createFact(
      { count: scrapedData.ctaCount, locations: [], ids: [], details: { texts: scrapedData.ctaTexts } },
      "rendered_dom", url, "raw"
    ),
    forms: createFact(
      { count: scrapedData.hasContactForm ? 1 : 0, locations: [], ids: [], details: { fieldCount: scrapedData.formFieldCount } },
      "rendered_dom", url, "derived"
    ),
    images: createFact(
      { count: scrapedData.imageCount, locations: [], ids: [] },
      "rendered_dom", url, "raw"
    ),
    navigation: createFact(
      { count: scrapedData.navLinks.length > 0 ? 1 : 0, locations: [], ids: [], details: { links: scrapedData.navLinks } },
      "rendered_dom", url, "derived"
    ),
    footers: createFact(
      { count: scrapedData.hasFooter ? 1 : 0, locations: [], ids: [] },
      "rendered_dom", url, "derived"
    ),
    testimonials: createFact(
      { count: scrapedData.hasTestimonials ? 1 : 0, locations: [], ids: [] },
      "rendered_dom", url, "derived"
    ),
    pricing: createFact(
      { count: scrapedData.hasPricing ? 1 : 0, locations: [], ids: [] },
      "rendered_dom", url, "derived"
    ),
    socialLinks: createFact(
      { count: scrapedData.hasSocialLinks ? 1 : 0, locations: [], ids: [], details: { links: scrapedData.socialLinks } },
      "rendered_dom", url, "derived"
    )
  };
}
