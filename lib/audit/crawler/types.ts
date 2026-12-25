// ═══════════════════════════════════════════════════════════════════════════════
// Multi-Page Crawler Contracts (Sprint P2.1)
//
// Designed for compact storage (~1–3 KB/page, NO raw HTML persisted) so
// Supabase Free (500 MB) holds tens of thousands of crawled page records.
// ═══════════════════════════════════════════════════════════════════════════════

export type CrawlDiscoverySource = "seed" | "nav" | "sitemap" | "link";

export interface CrawlOptions {
  /** Hard cap on pages crawled (Starter=25, Pro=100, Agency=500) */
  maxPages?: number;
  /** Maximum click depth from seed page */
  maxDepth?: number;
  /** Maximum total wall-clock crawl budget (ms) */
  maxDurationMs?: number;
  /** Max redirects per single page request */
  maxRedirects?: number;
  /** Polite delay between requests to the same host (ms) */
  delayMs?: number;
  /** Hard cap on headless browser renders during a crawl */
  maxJsRenders?: number;
  /** Maximum bytes read per HTML response */
  maxBytes?: number;
  /** Respect robots.txt rules */
  respectRobots?: boolean;
  /** Allow subdomains of the seed host */
  allowSubdomains?: boolean;
  /** Optional pre-discovered sitemap URLs */
  sitemapUrls?: string[];
  /** Custom User-Agent */
  userAgent?: string;
}

export interface CrawlProgressEvent {
  discovered: number;
  crawled: number;
  failed: number;
  limit: number;
  currentUrl: string;
}

export interface CrawlFetchResponse {
  finalUrl: string;
  status: number;
  contentType: string;
  body: string;
  redirectCount: number;
  redirectChain: string[];
  ttfbMs: number;
  htmlSizeBytes: number;
}

export interface CrawlHooks {
  onProgress?: (event: CrawlProgressEvent) => Promise<void> | void;
  /** Injectable fetch function for deterministic unit testing */
  fetchFn?: (url: string, options: { maxRedirects: number; maxBytes: number; timeoutMs: number; userAgent: string }) => Promise<CrawlFetchResponse>;
  /** Injectable JS renderer for client-rendered shells */
  renderJsFn?: (url: string) => Promise<{ html: string; status?: number; finalUrl?: string } | null>;
  /** Injectable robots.txt text override for tests */
  robotsTxt?: string | null;
  /** Injectable URL safety check for tests */
  assertSafeFn?: (url: string) => Promise<void>;
}

export interface CrawledPageRecord {
  url: string;
  finalUrl: string;
  status: number | null;
  depth: number;
  source: CrawlDiscoverySource;
  renderedWithBrowser: boolean;
  isJsShell: boolean;
  redirectCount: number;
  redirectChain: string[];
  ttfbMs: number | null;
  htmlSizeBytes: number;
  contentType: string | null;
  title: string | null;
  metaDescription: string | null;
  h1: string | null;
  h1Count: number;
  headingOrderIssues: number;
  lang: string | null;
  canonical: string | null;
  robotsMeta: string | null;
  hasOpenGraph: boolean;
  hasViewport: boolean;
  bodyWordCount: number;
  missingAltCount: number;
  totalImages: number;
  structuredDataCount: number;
  invalidStructuredDataCount: number;
  emptyAnchorCount: number;
  /** Up to 3 sample empty link hrefs for developer proof (optional for compatibility). */
  emptyAnchorSamples?: string[];
  mixedContentCount: number;
  /** Lightweight SHA-256 prefix hash of normalized body text for duplicate detection */
  contentFingerprint: string | null;
  /** Normalized internal link targets discovered on this page (capped) */
  internalLinks: string[];
  /** Navigation link targets (higher crawl priority) */
  navLinks: string[];
  /** Outbound external HTTP(S) links (capped) */
  externalLinks: string[];
  error: string | null;
}

export interface CrawlResult {
  seedUrl: string;
  origin: string;
  pagesDiscovered: number;
  pagesCrawled: number;
  pagesFailed: number;
  pagesSkipped: number;
  blockedByRobots: number;
  blockedUnsafe: number;
  jsRendersUsed: number;
  timedOut: boolean;
  truncated: boolean;
  limitations: string[];
  durationMs: number;
  pages: CrawledPageRecord[];
}
