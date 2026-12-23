// ═══════════════════════════════════════════════════════════════════════════════
// URL Normalization, Host Scoping & Trap Guards (pure functions)
// ═══════════════════════════════════════════════════════════════════════════════

import crypto from "node:crypto";

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "mkt_tok",
  "ref",
  "ref_src",
  "s_kwcid",
  "_hsenc",
  "_hsmi",
]);

const SKIP_EXTENSIONS = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?|pdf|zip|tar|gz|rar|7z|mp4|webm|mov|avi|mp3|wav|ogg|woff2?|ttf|eot|otf|css|js|mjs|map|json|xml|rss|atom|csv|txt|exe|dmg)$/i;

/**
 * Normalizes a candidate URL relative to a base URL.
 * Returns null if the link is non-HTTP(S), malformed, or points to a static asset.
 */
export function normalizeCrawlUrl(rawHref: string, baseUrl: string): string | null {
  if (!rawHref) return null;
  const trimmed = rawHref.trim();
  if (
    !trimmed ||
    trimmed.startsWith("#") ||
    /^(?:mailto|tel|javascript|data|blob|ftp):/i.test(trimmed)
  ) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, baseUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  // Strip fragment
  parsed.hash = "";

  // Lowercase host, drop default ports
  parsed.hostname = parsed.hostname.toLowerCase();
  if (
    (parsed.protocol === "http:" && parsed.port === "80") ||
    (parsed.protocol === "https:" && parsed.port === "443")
  ) {
    parsed.port = "";
  }

  // Skip obvious static asset downloads/media
  if (SKIP_EXTENSIONS.test(parsed.pathname)) {
    return null;
  }

  // Remove known tracking params and sort remaining query parameters deterministically
  const keysToDelete: string[] = [];
  for (const key of parsed.searchParams.keys()) {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_") || TRACKING_PARAMS.has(lower)) {
      keysToDelete.push(key);
    }
  }
  for (const k of keysToDelete) parsed.searchParams.delete(k);
  parsed.searchParams.sort();

  // Collapse duplicate slashes in path and trim trailing slash (except root "/")
  parsed.pathname = parsed.pathname.replace(/\/{2,}/g, "/");
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.slice(0, -1);
  }

  return parsed.toString();
}

/**
 * Checks whether `candidateUrl` belongs to the allowed crawl host.
 */
export function isSameCrawlHost(
  candidateUrl: string,
  seedHostname: string,
  allowSubdomains = false
): boolean {
  try {
    const host = new URL(candidateUrl).hostname.toLowerCase().replace(/^www\./, "");
    const seed = seedHostname.toLowerCase().replace(/^www\./, "");
    if (host === seed) return true;
    return allowSubdomains && host.endsWith(`.${seed}`);
  } catch {
    return false;
  }
}

/**
 * Guards against infinite crawler traps (deep repeating paths or faceted query explosions).
 */
export function isParameterTrap(url: string, maxQueryParams = 4, maxPathSegments = 10): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return true;
  }

  if (url.length > 500) return true;

  let paramCount = 0;
  for (const _ of parsed.searchParams.keys()) {
    paramCount++;
    if (paramCount > maxQueryParams) return true;
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length > maxPathSegments) return true;

  // Detect repeating path segments like /a/b/a/b/a/b
  const counts = new Map<string, number>();
  for (const seg of segments) {
    const c = (counts.get(seg) ?? 0) + 1;
    if (c >= 3) return true;
    counts.set(seg, c);
  }

  // Detect calendar/pagination traps (e.g., ?page=15 or /2029/12/31)
  const pageParam = parsed.searchParams.get("page");
  if (pageParam && Number(pageParam) > 5) return true;

  return false;
}

/**
 * Computes a short deterministic fingerprint of normalized visible body text
 * for duplicate and near-duplicate detection in P2.2.
 */
export function computeContentFingerprint(visibleText: string): string | null {
  const normalized = visibleText.toLowerCase().replace(/\s+/g, " ").trim();
  if (normalized.length < 40) return null;
  return crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 16);
}
