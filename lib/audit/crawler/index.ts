// ═══════════════════════════════════════════════════════════════════════════════
// Multi-Page Crawler Engine (Sprint P2.1)
//
// Rules enforced (v3.1 §8.3):
//  - Priority order: seed -> nav -> sitemap -> internal link (then shallow depth)
//  - Same host only by default; normalizes URLs & drops parameter traps
//  - Respects robots.txt (Allow/Disallow)
//  - SSRF guard on EVERY URL and redirect hop
//  - Polite delay per host + backoff on 429/503
//  - Hard caps: maxPages, maxDepth, maxDurationMs, maxRedirects, maxJsRenders
//  - HTTP-first; headless browser fallback ONLY for JS shells
//  - One failed page NEVER aborts the crawl
// ═══════════════════════════════════════════════════════════════════════════════

import { assertSafeUrl, safeFetch } from "../../security/url-guard.ts";
import { detectJsShell } from "../js-shell.ts";
import { extractCrawledPage } from "./extractor.ts";
import { RobotsMatcher } from "./robots-matcher.ts";
import {
  isParameterTrap,
  isSameCrawlHost,
  normalizeCrawlUrl,
} from "./url-normalizer.ts";
import type {
  CrawlDiscoverySource,
  CrawlFetchResponse,
  CrawlHooks,
  CrawlOptions,
  CrawlResult,
  CrawledPageRecord,
} from "./types.ts";

export * from "./types.ts";
export {
  normalizeCrawlUrl,
  isSameCrawlHost,
  isParameterTrap,
  computeContentFingerprint,
} from "./url-normalizer.ts";
export { RobotsMatcher } from "./robots-matcher.ts";
export { extractCrawledPage } from "./extractor.ts";

interface QueueItem {
  url: string;
  depth: number;
  source: CrawlDiscoverySource;
  priority: number; // Lower = higher priority
}

const SOURCE_PRIORITY: Record<CrawlDiscoverySource, number> = {
  seed: 0,
  nav: 1,
  sitemap: 2,
  link: 3,
};

async function defaultFetchPage(
  url: string,
  options: { maxRedirects: number; maxBytes: number; timeoutMs: number; userAgent: string }
): Promise<CrawlFetchResponse> {
  const start = performance.now();
  const res = await safeFetch(url, {
    headers: {
      "User-Agent": options.userAgent,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    },
    maxRedirects: options.maxRedirects,
    maxBytes: options.maxBytes,
    timeoutMs: options.timeoutMs,
  });
  const ttfbMs = Math.round(performance.now() - start);
  return {
    finalUrl: res.finalUrl,
    status: res.status,
    contentType: res.headers.get("content-type") || "",
    body: res.body,
    redirectCount: res.redirectCount,
    redirectChain: res.redirectChain,
    ttfbMs,
    htmlSizeBytes: Buffer.byteLength(res.body, "utf8"),
  };
}

function failedPageRecord(
  url: string,
  depth: number,
  source: CrawlDiscoverySource,
  error: string,
  status: number | null = null
): CrawledPageRecord {
  return {
    url,
    finalUrl: url,
    status,
    depth,
    source,
    renderedWithBrowser: false,
    isJsShell: false,
    redirectCount: 0,
    redirectChain: [],
    ttfbMs: null,
    htmlSizeBytes: 0,
    contentType: null,
    title: null,
    metaDescription: null,
    h1: null,
    h1Count: 0,
    headingOrderIssues: 0,
    lang: null,
    canonical: null,
    robotsMeta: null,
    hasOpenGraph: false,
    hasViewport: false,
    bodyWordCount: 0,
    missingAltCount: 0,
    totalImages: 0,
    structuredDataCount: 0,
    invalidStructuredDataCount: 0,
    emptyAnchorCount: 0,
    mixedContentCount: 0,
    contentFingerprint: null,
    navLinks: [],
    internalLinks: [],
    externalLinks: [],
    error,
  };
}

export async function crawlWebsite(
  rawSeedUrl: string,
  options: CrawlOptions = {},
  hooks: CrawlHooks = {}
): Promise<CrawlResult> {
  const startMs = Date.now();
  const maxPages = Math.max(1, Math.min(500, options.maxPages ?? 25));
  const maxDepth = Math.max(0, Math.min(6, options.maxDepth ?? 3));
  const maxDurationMs = Math.max(1000, options.maxDurationMs ?? 120_000);
  const maxRedirects = Math.max(0, Math.min(10, options.maxRedirects ?? 5));
  const delayMs = Math.max(0, options.delayMs ?? 300);
  const maxJsRenders = Math.max(0, Math.min(100, options.maxJsRenders ?? Math.min(maxPages, 100)));
  const maxBytes = Math.max(10_000, options.maxBytes ?? 2 * 1024 * 1024);
  const respectRobots = options.respectRobots ?? true;
  const allowSubdomains = options.allowSubdomains ?? false;
  const userAgent = options.userAgent ?? "Mozilla/5.0 (compatible; SiteCheckBot/1.0; +https://sitecheck.ai)";

  const fetchFn = hooks.fetchFn ?? defaultFetchPage;
  const assertSafeFn = hooks.assertSafeFn ?? (async (u: string) => { await assertSafeUrl(u); });

  const seedUrl = normalizeCrawlUrl(rawSeedUrl, rawSeedUrl);
  if (!seedUrl) {
    throw new Error(`Invalid seed URL: ${rawSeedUrl}`);
  }
  await assertSafeFn(seedUrl);

  const parsedSeed = new URL(seedUrl);
  const origin = parsedSeed.origin;
  const seedHostname = parsedSeed.hostname;

  const limitations: string[] = [];
  let blockedByRobots = 0;
  let blockedUnsafe = 0;
  let pagesSkipped = 0;
  let pagesFailed = 0;
  let jsRendersUsed = 0;
  let timedOut = false;

  // ── 1. Load robots.txt (when enabled) ──────────────────────────────────────
  let robotsText: string | null = hooks.robotsTxt ?? null;
  if (respectRobots && hooks.robotsTxt === undefined) {
    try {
      const rRes = await fetchFn(`${origin}/robots.txt`, {
        maxRedirects: 2,
        maxBytes: 256 * 1024,
        timeoutMs: 5000,
        userAgent,
      });
      if (rRes.status >= 200 && rRes.status < 300) {
        robotsText = rRes.body;
      }
    } catch {
      // Missing/unreachable robots.txt -> proceed cautiously
    }
  }
  const robots = new RobotsMatcher(respectRobots ? robotsText : null);

  // ── 2. Priority queue & visited tracking ───────────────────────────────────
  const seen = new Set<string>();
  const queue: QueueItem[] = [];
  const pages: CrawledPageRecord[] = [];

  const enqueue = (rawHref: string, depth: number, source: CrawlDiscoverySource) => {
    const norm = normalizeCrawlUrl(rawHref, origin);
    if (!norm) return;
    if (seen.has(norm)) return;
    if (!isSameCrawlHost(norm, seedHostname, allowSubdomains)) return;
    if (depth > maxDepth) {
      pagesSkipped++;
      return;
    }
    if (isParameterTrap(norm)) {
      pagesSkipped++;
      return;
    }
    seen.add(norm);
    queue.push({ url: norm, depth, source, priority: SOURCE_PRIORITY[source] });
  };

  enqueue(seedUrl, 0, "seed");

  // Seed sitemap URLs if supplied (priority after nav links)
  for (const sUrl of options.sitemapUrls ?? []) {
    enqueue(sUrl, 1, "sitemap");
  }

  const pickNext = (): QueueItem | undefined => {
    if (queue.length === 0) return undefined;
    queue.sort((a, b) => a.priority - b.priority || a.depth - b.depth);
    return queue.shift();
  };

  // ── 3. Main crawl loop ─────────────────────────────────────────────────────
  let consecutiveRateLimits = 0;

  while (queue.length > 0 && pages.length < maxPages) {
    if (Date.now() - startMs >= maxDurationMs) {
      timedOut = true;
      limitations.push(`Crawl time budget reached (${Math.round(maxDurationMs / 1000)}s)`);
      break;
    }

    const item = pickNext();
    if (!item) break;

    // Enforce robots.txt
    if (respectRobots && !robots.isAllowed(item.url, "sitecheckbot")) {
      blockedByRobots++;
      continue;
    }

    // SSRF check on every single URL before fetching
    try {
      await assertSafeFn(item.url);
    } catch {
      blockedUnsafe++;
      continue;
    }

    // Polite rate delay between fetches (skip before very first page)
    if (pages.length > 0 && delayMs > 0) {
      const backoff = consecutiveRateLimits > 0 ? Math.min(3000, delayMs * (consecutiveRateLimits + 1)) : delayMs;
      await new Promise(r => setTimeout(r, backoff));
    }

    let pageRecord: CrawledPageRecord;
    try {
      const res = await fetchFn(item.url, {
        maxRedirects,
        maxBytes,
        timeoutMs: 12_000,
        userAgent,
      });

      if (res.status === 429 || res.status === 503) {
        consecutiveRateLimits++;
      } else {
        consecutiveRateLimits = 0;
      }

      // Skip non-HTML payloads cleanly (still record status for broken-link checks)
      const isHtml = !res.contentType || /text\/html|application\/xhtml\+xml/i.test(res.contentType);
      if (!isHtml) {
        pagesSkipped++;
        continue;
      }

      let html = res.body;
      let status = res.status;
      let finalUrl = res.finalUrl;
      let renderedWithBrowser = false;

      const shellCheck = detectJsShell(html);
      if (shellCheck.isJsShell && hooks.renderJsFn) {
        if (jsRendersUsed < maxJsRenders) {
          try {
            const rendered = await hooks.renderJsFn(item.url);
            if (rendered?.html) {
              html = rendered.html;
              status = rendered.status ?? status;
              finalUrl = rendered.finalUrl ?? finalUrl;
              renderedWithBrowser = true;
              jsRendersUsed++;
            }
          } catch {
            // Keep HTTP result and note limitation
          }
        } else {
          limitations.push(`JS render cap (${maxJsRenders}) reached; some client-rendered pages left raw`);
        }
      }

      if (status >= 400) {
        pagesFailed++;
      }

      pageRecord = extractCrawledPage({
        url: item.url,
        finalUrl,
        status,
        depth: item.depth,
        source: item.source,
        html,
        seedHostname,
        allowSubdomains,
        renderedWithBrowser,
        isJsShell: shellCheck.isJsShell,
        redirectCount: res.redirectCount,
        redirectChain: res.redirectChain,
        ttfbMs: res.ttfbMs,
        htmlSizeBytes: res.htmlSizeBytes,
        contentType: res.contentType,
      });

      // Enqueue discovered navigation links BEFORE body links
      for (const navTarget of pageRecord.navLinks) {
        enqueue(navTarget, item.depth + 1, "nav");
      }
      for (const linkTarget of pageRecord.internalLinks) {
        enqueue(linkTarget, item.depth + 1, "link");
      }
    } catch (err) {
      pagesFailed++;
      const message = err instanceof Error ? err.message : "Fetch failed";
      pageRecord = failedPageRecord(item.url, item.depth, item.source, message);
    }

    pages.push(pageRecord);

    if (hooks.onProgress) {
      await hooks.onProgress({
        discovered: seen.size,
        crawled: pages.length,
        failed: pagesFailed,
        limit: maxPages,
        currentUrl: item.url,
      });
    }
  }

  const truncated = queue.length > 0 || timedOut;
  if (queue.length > 0 && !timedOut) {
    limitations.push(`Crawl cap reached (${maxPages} of ${seen.size} discovered URLs crawled)`);
  }
  if (blockedByRobots > 0) {
    limitations.push(`${blockedByRobots} URL(s) skipped due to robots.txt`);
  }
  if (blockedUnsafe > 0) {
    limitations.push(`${blockedUnsafe} unsafe/private URL(s) blocked`);
  }

  return {
    seedUrl,
    origin,
    pagesDiscovered: seen.size,
    pagesCrawled: pages.length,
    pagesFailed,
    pagesSkipped,
    blockedByRobots,
    blockedUnsafe,
    jsRendersUsed,
    timedOut,
    truncated,
    limitations: Array.from(new Set(limitations)),
    durationMs: Date.now() - startMs,
    pages,
  };
}
