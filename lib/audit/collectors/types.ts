// ═══════════════════════════════════════════════════════════════════════════════
// Site Collector Types (Sprint P1.2)
// ═══════════════════════════════════════════════════════════════════════════════

export interface SecurityHeadersResult {
  available: boolean;
  error?: string;
  isHttps: boolean;
  statusCode: number | null;
  finalUrl: string;
  hsts: string | null;
  csp: string | null;
  xContentTypeOptions: string | null;
  referrerPolicy: string | null;
  xFrameOptions: string | null;
  contentEncoding: string | null;
  cacheControl: string | null;
  accessControlAllowOrigin: string | null;
  accessControlAllowCredentials: string | null;
  serverHeader: string | null;
  poweredByHeader: string | null;
  cookieIssues: string[];
  htmlSizeBytes: number;
  ttfbMs: number | null;
  /** TTFB of the initial hop only (excluding follow-up redirect latency). */
  initialHopTtfbMs?: number | null;
  /** Original requested URL before any redirects. */
  initialUrl?: string;
  redirectCount: number;
}

export interface TlsCertResult {
  available: boolean;
  error?: string;
  valid: boolean | null;
  issuer: string | null;
  validTo: string | null;
  daysUntilExpiry: number | null;
  protocol: string | null;
}

export interface DnsEmailResult {
  available: boolean;
  error?: string;
  hasSpf: boolean;
  spfRecord: string | null;
  hasDmarc: boolean;
  dmarcRecord: string | null;
}

export interface RobotsSitemapResult {
  available: boolean;
  error?: string;
  hasRobotsTxt: boolean;
  blocksRoot: boolean;
  blockedAiCrawlers: string[];
  sitemapUrls: string[];
  hasSitemapXml: boolean;
  sitemapUrlCount: number | null;
  isSitemapIndex?: boolean;
  hasLlmsTxt: boolean;
}

export interface ExposureFinding {
  kind:
    | "stripe_live_secret"
    | "openai_key"
    | "anthropic_key"
    | "github_token"
    | "aws_access_key"
    | "razorpay_live_key_secret"
    | "supabase_service_role_jwt"
    | "private_pem_key"
    | "google_api_key";
  label: string;
  /** Redacted preview ONLY — raw secret value is NEVER stored or returned. */
  redactedPreview: string;
  sourceUrl: string;
  confidence: "high" | "medium";
}

export interface ExposureScanResult {
  available: boolean;
  error?: string;
  secretHits: ExposureFinding[];
  publicSourceMaps: string[];
  mixedContentUrls: string[];
  scriptsScanned: number;
  thirdPartyScriptsSkipped?: number;
}

export interface CruxMetric {
  p75: number | null;
  category: "FAST" | "AVERAGE" | "SLOW" | null;
}

export interface CruxResult {
  available: boolean;
  error?: string;
  lcpMs: CruxMetric;
  inpMs: CruxMetric;
  cls: CruxMetric;
  formFactor: "PHONE" | "DESKTOP" | "ALL_FORM_FACTORS";
}

export interface PageMetaSignals {
  lang: string | null;
  canonical: string | null;
  robotsMeta: string | null;
  hasOpenGraph: boolean;
  openGraphTags: string[];
  missingAltCount: number;
  totalImages: number;
  headingOrderIssues: number;
  h1Count: number;
  h2Count: number;
  h3Count: number;
  h1Texts?: string[];
  title: string | null;
  metaDescription: string | null;
  hasViewport: boolean;
  bodyWordCount: number;
  structuredDataCount: number;
  invalidStructuredDataCount: number;
  internalLinksCount: number;
  externalLinksCount: number;
  scriptUrls: string[];
  mixedContentUrls: string[];
}

import type { FrameworkInfo } from "../framework-detect.ts";

export interface SiteCollectorsBundle {
  headers: SecurityHeadersResult;
  tls: TlsCertResult;
  dnsEmail: DnsEmailResult;
  robotsSitemap: RobotsSitemapResult;
  exposure: ExposureScanResult;
  crux: CruxResult;
  pageMeta: PageMetaSignals | null;
  framework?: FrameworkInfo;
}
