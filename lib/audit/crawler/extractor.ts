// ═══════════════════════════════════════════════════════════════════════════════
// Compact Page Record Extractor (pure function — NO raw HTML retained)
// ═══════════════════════════════════════════════════════════════════════════════

import * as cheerio from "cheerio";
import {
  computeContentFingerprint,
  isSameCrawlHost,
  normalizeCrawlUrl,
} from "./url-normalizer.ts";
import type { CrawlDiscoverySource, CrawledPageRecord } from "./types.ts";

export interface ExtractPageInput {
  url: string;
  finalUrl: string;
  status: number | null;
  depth: number;
  source: CrawlDiscoverySource;
  html: string;
  seedHostname: string;
  allowSubdomains?: boolean;
  renderedWithBrowser?: boolean;
  isJsShell?: boolean;
  redirectCount?: number;
  redirectChain?: string[];
  ttfbMs?: number | null;
  htmlSizeBytes?: number;
  contentType?: string | null;
  error?: string | null;
}

export function extractCrawledPage(input: ExtractPageInput): CrawledPageRecord {
  const $ = cheerio.load(input.html || "");
  const isHttpsPage = input.finalUrl.startsWith("https://");

  const lang = $("html").attr("lang")?.trim() || null;
  const canonical = $('link[rel="canonical"]').attr("href")?.trim() || null;
  const robotsMeta = $('meta[name="robots"]').attr("content")?.trim() || null;
  const title = $("title").first().text().trim() || null;
  const metaDescription = $('meta[name="description"]').attr("content")?.trim() || null;
  const hasViewport = $('meta[name="viewport"]').length > 0;
  const hasOpenGraph = $('meta[property^="og:"]').length > 0;

  const h1Count = $("h1").length;
  const h1 = $("h1").first().text().replace(/\s+/g, " ").trim().slice(0, 180) || null;

  let prevLevel = 0;
  let headingOrderIssues = 0;
  $("h1, h2, h3, h4, h5, h6").each((_, el) => {
    const level = Number(el.tagName.slice(1));
    if (prevLevel > 0 && level > prevLevel + 1) headingOrderIssues++;
    prevLevel = level;
  });

  let totalImages = 0;
  let missingAltCount = 0;
  $("img").each((_, el) => {
    totalImages++;
    const alt = $(el).attr("alt");
    if (alt === undefined && $(el).attr("role") !== "presentation" && $(el).attr("aria-hidden") !== "true") {
      missingAltCount++;
    }
  });

  let structuredDataCount = 0;
  let invalidStructuredDataCount = 0;
  $("script[type='application/ld+json']").each((_, el) => {
    const raw = ($(el).html() || "").trim();
    if (!raw) return;
    structuredDataCount++;
    try { JSON.parse(raw); } catch { invalidStructuredDataCount++; }
  });

  let mixedContentCount = 0;
  if (isHttpsPage) {
    $("img[src], script[src], link[href], iframe[src]").each((_, el) => {
      const ref = ($(el).attr("src") || $(el).attr("href") || "").trim().toLowerCase();
      if (ref.startsWith("http://")) mixedContentCount++;
    });
  }

  const navLinkSet = new Set<string>();
  const internalLinkSet = new Set<string>();
  const externalLinkSet = new Set<string>();
  let emptyAnchorCount = 0;
  const emptyAnchorSamples: string[] = [];

  $("a[href]").each((_, el) => {
    const rawHref = ($(el).attr("href") || "").trim();
    const isDecorative =
      $(el).attr("aria-hidden") === "true" || $(el).attr("tabindex") === "-1";
    const anchorText = $(el).text().replace(/\s+/g, " ").trim();
    const hasAriaOrImgAlt =
      Boolean($(el).attr("aria-label")?.trim()) ||
      Boolean($(el).attr("aria-labelledby")?.trim()) ||
      Boolean($(el).attr("title")?.trim()) ||
      Boolean($(el).find("img[alt]").attr("alt")?.trim()) ||
      Boolean($(el).find("svg[aria-label]").attr("aria-label")?.trim()) ||
      Boolean($(el).find("svg title").first().text().trim());
    if (!isDecorative && !anchorText && !hasAriaOrImgAlt && rawHref && !rawHref.startsWith("#")) {
      emptyAnchorCount++;
      if (emptyAnchorSamples.length < 3) {
        emptyAnchorSamples.push(rawHref.slice(0, 100));
      }
    }

    const norm = normalizeCrawlUrl(rawHref, input.finalUrl);
    if (!norm) return;

    if (isSameCrawlHost(norm, input.seedHostname, input.allowSubdomains)) {
      internalLinkSet.add(norm);
      if ($(el).closest("nav, header, [role='navigation']").length > 0) {
        navLinkSet.add(norm);
      }
    } else {
      externalLinkSet.add(norm);
    }
  });

  $("script, style, noscript, svg").remove();
  const visibleText = $("body").text().replace(/\s+/g, " ").trim();
  const bodyWordCount = visibleText ? visibleText.split(/\s+/).filter(Boolean).length : 0;
  const contentFingerprint = computeContentFingerprint(visibleText);

  return {
    url: input.url,
    finalUrl: input.finalUrl,
    status: input.status,
    depth: input.depth,
    source: input.source,
    renderedWithBrowser: input.renderedWithBrowser ?? false,
    isJsShell: input.isJsShell ?? false,
    redirectCount: input.redirectCount ?? 0,
    redirectChain: input.redirectChain ?? [],
    ttfbMs: input.ttfbMs ?? null,
    htmlSizeBytes: input.htmlSizeBytes ?? Buffer.byteLength(input.html || "", "utf8"),
    contentType: input.contentType ?? null,
    title,
    metaDescription,
    h1,
    h1Count,
    headingOrderIssues,
    lang,
    canonical,
    robotsMeta,
    hasOpenGraph,
    hasViewport,
    bodyWordCount,
    missingAltCount,
    totalImages,
    structuredDataCount,
    invalidStructuredDataCount,
    emptyAnchorCount,
    emptyAnchorSamples,
    mixedContentCount,
    contentFingerprint,
    navLinks: Array.from(navLinkSet).slice(0, 50),
    internalLinks: Array.from(internalLinkSet).slice(0, 150),
    externalLinks: Array.from(externalLinkSet).slice(0, 50),
    error: input.error ?? null,
  };
}
