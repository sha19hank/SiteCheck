// ═══════════════════════════════════════════════════════════════════════════════
// Page HTML Metadata & On-Page Signals Extractor (pure function)
//
// Extracts the exact extra SEO, accessibility, heading, Open Graph, script,
// and mixed-content signals needed by the Technical Health Check Registry.
// ═══════════════════════════════════════════════════════════════════════════════

import * as cheerio from "cheerio";
import type { PageMetaSignals } from "./types.ts";

export function extractPageMetaSignals(html: string, pageUrl: string): PageMetaSignals {
  const $ = cheerio.load(html || "");
  const isHttpsPage = pageUrl.startsWith("https://");

  const lang = $("html").attr("lang")?.trim() || null;
  const canonical = $('link[rel="canonical"]').attr("href")?.trim() || null;
  const robotsMeta = $('meta[name="robots"]').attr("content")?.trim() || null;
  const title = $("title").first().text().trim() || null;
  const metaDescription = $('meta[name="description"]').attr("content")?.trim() || null;
  const hasViewport = $('meta[name="viewport"]').length > 0;

  const openGraphTags: string[] = [];
  $('meta[property^="og:"]').each((_, el) => {
    const prop = $(el).attr("property");
    if (prop) openGraphTags.push(prop);
  });

  // Images alt-text check
  let totalImages = 0;
  let missingAltCount = 0;
  $("img").each((_, el) => {
    totalImages++;
    const alt = $(el).attr("alt");
    const role = $(el).attr("role");
    const ariaHidden = $(el).attr("aria-hidden");
    if (alt === undefined && role !== "presentation" && ariaHidden !== "true") {
      missingAltCount++;
    }
  });

  // Heading hierarchy order check (e.g., jumping H1 -> H3)
  let prevLevel = 0;
  let headingOrderIssues = 0;
  $("h1, h2, h3, h4, h5, h6").each((_, el) => {
    const level = Number(el.tagName.slice(1));
    if (prevLevel > 0 && level > prevLevel + 1) {
      headingOrderIssues++;
    }
    prevLevel = level;
  });

  const h1Count = $("h1").length;
  const h2Count = $("h2").length;
  const h3Count = $("h3").length;
  const h1Texts: string[] = [];
  $("h1").each((_, el) => {
    const t = $(el).text().replace(/\s+/g, " ").trim();
    if (t && h1Texts.length < 5) h1Texts.push(t.slice(0, 100));
  });

  // JSON-LD validity check
  let structuredDataCount = 0;
  let invalidStructuredDataCount = 0;
  $("script[type='application/ld+json']").each((_, el) => {
    const raw = ($(el).html() || "").trim();
    if (!raw) return;
    structuredDataCount++;
    try {
      JSON.parse(raw);
    } catch {
      invalidStructuredDataCount++;
    }
  });

  // Script URLs (for passive exposure scanning — includes modulepreload/preload scripts)
  const scriptUrls: string[] = [];
  $("script[src]").each((_, el) => {
    const src = $(el).attr("src")?.trim();
    if (src) scriptUrls.push(src);
  });
  $('link[rel="modulepreload"][href], link[rel="preload"][as="script"][href]').each((_, el) => {
    const href = $(el).attr("href")?.trim();
    if (href && /\.m?js(\?|$|#)/i.test(href)) scriptUrls.push(href);
  });

  // Mixed content detection (HTTP subresources on HTTPS pages)
  const mixedContentUrls: string[] = [];
  if (isHttpsPage) {
    $("img[src], script[src], link[href], iframe[src]").each((_, el) => {
      const ref = ($(el).attr("src") || $(el).attr("href") || "").trim();
      if (ref.toLowerCase().startsWith("http://")) {
        mixedContentUrls.push(ref);
      }
    });
  }

  // Link counts
  let origin = "";
  try { origin = new URL(pageUrl).origin; } catch { origin = ""; }
  let internalLinksCount = 0;
  let externalLinksCount = 0;
  $("a[href]").each((_, el) => {
    const href = ($(el).attr("href") || "").trim();
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
    if (href.startsWith("/") || (origin && href.startsWith(origin))) internalLinksCount++;
    else if (/^https?:\/\//i.test(href)) externalLinksCount++;
  });

  $("script, style, noscript, svg").remove();
  const text = $("body").text().replace(/\s+/g, " ").trim();
  const bodyWordCount = text ? text.split(/\s+/).filter(Boolean).length : 0;

  return {
    lang,
    canonical,
    robotsMeta,
    hasOpenGraph: openGraphTags.length > 0,
    openGraphTags: Array.from(new Set(openGraphTags)),
    missingAltCount,
    totalImages,
    headingOrderIssues,
    h1Count,
    h2Count,
    h3Count,
    h1Texts,
    title,
    metaDescription,
    hasViewport,
    bodyWordCount,
    structuredDataCount,
    invalidStructuredDataCount,
    internalLinksCount,
    externalLinksCount,
    scriptUrls: Array.from(new Set(scriptUrls)),
    mixedContentUrls: Array.from(new Set(mixedContentUrls)),
  };
}
