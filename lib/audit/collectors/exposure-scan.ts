// ═══════════════════════════════════════════════════════════════════════════════
// Passive Public Exposure Scanner (for Indie SaaS / Vibe-Coded Sites)
//
// Strictly READ-ONLY and PASSIVE: scans ONLY the public HTML and same-origin
// JS bundles that the site intentionally serves to every visitor.
//
// SAFETY RULE: Raw secret values are NEVER stored, logged, or returned.
// Every match is immediately redacted to a safe prefix + mask (e.g., "sk_live_***").
//
// This is NOT a penetration test or active security audit.
// ═══════════════════════════════════════════════════════════════════════════════

import { safeFetch } from "../../security/url-guard.ts";
import type { ExposureFinding, ExposureScanResult } from "./types.ts";

interface SecretPattern {
  kind: ExposureFinding["kind"];
  label: string;
  regex: RegExp;
  confidence: "high" | "medium";
  redacted: (match: string) => string;
}

const SECRET_PATTERNS: SecretPattern[] = [
  {
    kind: "stripe_live_secret",
    label: "Stripe live secret key exposed in public client code",
    regex: /\bsk_live_[A-Za-z0-9]{20,}/g,
    confidence: "high",
    redacted: () => "sk_live_****",
  },
  {
    kind: "anthropic_key",
    label: "Anthropic API key exposed in public client code",
    regex: /\bsk-ant-[A-Za-z0-9\-_]{20,}/g,
    confidence: "high",
    redacted: () => "sk-ant-****",
  },
  {
    kind: "openai_key",
    label: "OpenAI API key exposed in public client code",
    regex: /\bsk-(?:proj-)?[A-Za-z0-9\-_]{32,}/g,
    confidence: "high",
    redacted: (m) => (m.startsWith("sk-proj-") ? "sk-proj-****" : "sk-****"),
  },
  {
    kind: "github_token",
    label: "GitHub personal access token exposed in public client code",
    regex: /\b(?:ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{24,}/g,
    confidence: "high",
    redacted: (m) => `${m.slice(0, 4)}_****`,
  },
  {
    kind: "aws_access_key",
    label: "AWS access key ID exposed in public client code",
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
    confidence: "high",
    redacted: () => "AKIA****",
  },
  {
    kind: "razorpay_live_key_secret",
    label: "Razorpay live secret indicator in public client code",
    regex: /RAZORPAY_KEY_SECRET["']?\s*[:=]\s*["'][A-Za-z0-9]{12,}/g,
    confidence: "high",
    redacted: () => "RAZORPAY_KEY_SECRET=****",
  },
  {
    kind: "private_pem_key",
    label: "Private cryptographic key header exposed in public client code",
    regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
    confidence: "high",
    redacted: () => "-----BEGIN **** PRIVATE KEY-----",
  },
  {
    kind: "google_api_key",
    label: "Google API key visible in public client code (verify HTTP referrer restrictions)",
    regex: /\bAIza[0-9A-Za-z\-_]{35}\b/g,
    confidence: "medium",
    redacted: () => "AIza****",
  },
];

const JWT_REGEX = /\beyJ[A-Za-z0-9\-_]{10,}\.[A-Za-z0-9\-_]{10,}\.[A-Za-z0-9\-_]{10,}\b/g;

function decodeJwtRole(token: string): string | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const payloadJson = Buffer.from(parts[1], "base64url").toString("utf8");
    const payload = JSON.parse(payloadJson) as { role?: string };
    return typeof payload.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

/**
 * Pure helper: scans a single text/JS payload and returns strictly REDACTED findings.
 */
export function scanContentForExposures(content: string, sourceUrl: string): ExposureFinding[] {
  if (!content) return [];
  const findings: ExposureFinding[] = [];
  const seen = new Set<string>();

  for (const pattern of SECRET_PATTERNS) {
    pattern.regex.lastIndex = 0;
    const match = pattern.regex.exec(content);
    if (match) {
      const key = `${pattern.kind}:${sourceUrl}`;
      if (!seen.has(key)) {
        seen.add(key);
        findings.push({
          kind: pattern.kind,
          label: pattern.label,
          redactedPreview: pattern.redacted(match[0]),
          sourceUrl,
          confidence: pattern.confidence,
        });
      }
    }
  }

  // Specifically detect Supabase `service_role` JWTs (anon keys are public by design, service_role is CRITICAL)
  JWT_REGEX.lastIndex = 0;
  let jwtMatch: RegExpExecArray | null;
  let checked = 0;
  while ((jwtMatch = JWT_REGEX.exec(content)) !== null && checked < 25) {
    checked++;
    const role = decodeJwtRole(jwtMatch[0]);
    if (role === "service_role") {
      const key = `supabase_service_role_jwt:${sourceUrl}`;
      if (!seen.has(key)) {
        seen.add(key);
        findings.push({
          kind: "supabase_service_role_jwt",
          label: "Supabase service_role JWT exposed in public client bundle",
          redactedPreview: "eyJ****(role:service_role)",
          sourceUrl,
          confidence: "high",
        });
      }
    }
  }

  return findings;
}

/**
 * Pure helper: checks whether a JS bundle references a sourceMappingURL.
 */
export function extractSourceMapReference(jsBody: string, scriptUrl: string): string | null {
  const match = jsBody.match(/\/\/[#@]\s*sourceMappingURL=([^\s]+)/);
  if (!match || !match[1]) return null;
  const ref = match[1].trim();
  if (ref.startsWith("data:")) return null;
  try {
    return new URL(ref, scriptUrl).toString();
  } catch {
    return null;
  }
}

const MULTI_PART_TLDS = new Set([
  "co.uk", "org.uk", "gov.uk", "ac.uk", "me.uk",
  "co.in", "net.in", "org.in", "gov.in", "ac.in",
  "com.au", "net.au", "org.au", "edu.au", "gov.au",
  "co.jp", "co.nz", "com.br", "co.za", "com.sg",
  "com.mx", "co.kr", "com.cn", "com.hk",
]);

/**
 * Multi-tenant hosting/CDN suffixes where sibling subdomains belong to
 * completely different customers and must NOT be treated as same-site.
 */
const SHARED_TENANT_SUFFIXES = new Set([
  "onrender.com",
  "vercel.app",
  "netlify.app",
  "github.io",
  "pages.dev",
  "web.app",
  "firebaseapp.com",
  "herokuapp.com",
  "workers.dev",
  "cloudfront.net",
  "amazonaws.com",
  "railway.app",
  "fly.dev",
  "azurewebsites.net",
  "glitch.me",
  "replit.app",
  "lovable.app",
  "bolt.host",
  "appspot.com",
  "supabase.co",
  "shopify.com",
  "myshopify.com",
  "wixsite.com",
  "webflow.io",
]);

function splitDomain(hostname: string): { registrable: string; label: string; tld: string } | null {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const parts = host.split(".").filter(Boolean);
  if (parts.length < 2) return null;
  const last2 = parts.slice(-2).join(".");
  if (MULTI_PART_TLDS.has(last2) && parts.length >= 3) {
    return {
      registrable: parts.slice(-3).join("."),
      label: parts[parts.length - 3],
      tld: last2,
    };
  }
  return {
    registrable: last2,
    label: parts[parts.length - 2],
    tld: parts[parts.length - 1],
  };
}

/**
 * Pure helper: returns true when `hostnameOrUrl` sits on a shared multi-tenant
 * hosting subdomain (e.g., `myapp.onrender.com`, `foo.vercel.app`) where the
 * site owner does NOT control root domain DNS records (SPF / DMARC).
 */
export function isSharedHostingSubdomain(hostnameOrUrl: string): boolean {
  let host = hostnameOrUrl.trim().toLowerCase();
  try {
    if (host.includes("://")) host = new URL(host).hostname.toLowerCase();
  } catch {
    return false;
  }
  host = host.replace(/\.$/, "");
  const parts = host.split(".").filter(Boolean);
  if (parts.length < 3) return false;
  const domain = splitDomain(host);
  if (!domain) return false;
  return SHARED_TENANT_SUFFIXES.has(domain.registrable);
}

/**
 * Pure helper: decides whether a referenced JS bundle belongs to the same site
 * (exact origin, subdomain of same non-shared eTLD+1, or brand-matched CDN such
 * as `b.stripecdn.com` for `stripe.com` / `github.githubassets.com` for `github.com`).
 */
export function isSameSiteScriptHost(scriptUrl: string, pageUrl: string): boolean {
  let scriptParsed: URL;
  let pageParsed: URL;
  try {
    scriptParsed = new URL(scriptUrl, pageUrl);
    pageParsed = new URL(pageUrl);
  } catch {
    return false;
  }

  if (scriptParsed.protocol !== "https:" && scriptParsed.protocol !== "http:") {
    return false;
  }

  // 1. Exact origin match (strictly via URL.origin, never prefix matching)
  if (scriptParsed.origin === pageParsed.origin) {
    return true;
  }

  const pageDomain = splitDomain(pageParsed.hostname);
  const scriptDomain = splitDomain(scriptParsed.hostname);
  if (!pageDomain || !scriptDomain) return false;

  // Never trust sibling subdomains on shared multi-tenant hosts (e.g., *.onrender.com)
  if (SHARED_TENANT_SUFFIXES.has(pageDomain.registrable)) {
    return false;
  }

  // 2. Same registrable eTLD+1 (e.g., assets.stripe.com for stripe.com)
  if (scriptDomain.registrable === pageDomain.registrable) {
    return true;
  }

  // 3. Brand-matched first-party CDN domain (e.g., b.stripecdn.com, github.githubassets.com)
  if (pageDomain.label.length >= 4 && scriptDomain.tld === pageDomain.tld) {
    const allowedCdnLabels = new Set([
      `${pageDomain.label}cdn`,
      `${pageDomain.label}-cdn`,
      `${pageDomain.label}static`,
      `${pageDomain.label}-static`,
      `${pageDomain.label}assets`,
      `${pageDomain.label}-assets`,
    ]);
    if (allowedCdnLabels.has(scriptDomain.label)) {
      return true;
    }
  }

  return false;
}

export async function collectExposureScan(
  pageUrl: string,
  htmlBody: string,
  scriptUrls: string[],
  mixedContentUrls: string[]
): Promise<ExposureScanResult> {
  const secretHits: ExposureFinding[] = scanContentForExposures(htmlBody, pageUrl);
  const publicSourceMaps: string[] = [];
  let scriptsScanned = 0;

  try {
    new URL(pageUrl);
  } catch {
    return {
      available: true,
      secretHits,
      publicSourceMaps,
      mixedContentUrls,
      scriptsScanned,
      thirdPartyScriptsSkipped: 0,
    };
  }

  // Resolve and deduplicate script URLs, then split into same-site vs third-party
  const resolvedScripts = Array.from(
    new Set(
      scriptUrls
        .map(raw => {
          try { return new URL(raw, pageUrl).toString(); } catch { return null; }
        })
        .filter((u): u is string => Boolean(u))
    )
  );

  const sameSiteAll: string[] = [];
  let thirdPartyScriptsSkipped = 0;
  for (const u of resolvedScripts) {
    if (isSameSiteScriptHost(u, pageUrl)) sameSiteAll.push(u);
    else thirdPartyScriptsSkipped++;
  }

  // Inspect up to 5 same-site JS bundles (passive, SSRF-guarded, capped at 1 MB each)
  const bundlesToScan = sameSiteAll.slice(0, 5);

  for (const scriptUrl of bundlesToScan) {
    try {
      const res = await safeFetch(scriptUrl, {
        timeoutMs: 6000,
        maxRedirects: 2,
        maxBytes: 1024 * 1024, // 1 MB per bundle cap
      });
      if (res.status < 200 || res.status >= 300) continue;
      scriptsScanned++;

      const hits = scanContentForExposures(res.body, scriptUrl);
      secretHits.push(...hits);

      const mapUrl = extractSourceMapReference(res.body, scriptUrl);
      if (mapUrl && isSameSiteScriptHost(mapUrl, pageUrl)) {
        try {
          const mapRes = await safeFetch(mapUrl, {
            method: "HEAD",
            timeoutMs: 4000,
            maxRedirects: 1,
            maxBytes: 1024,
          });
          if (mapRes.status >= 200 && mapRes.status < 300) {
            publicSourceMaps.push(mapUrl);
          }
        } catch {
          // Ignore unreachable source maps
        }
      }
    } catch {
      // Non-fatal
    }
  }

  return {
    available: true,
    secretHits,
    publicSourceMaps: Array.from(new Set(publicSourceMaps)),
    mixedContentUrls: Array.from(new Set(mixedContentUrls)).slice(0, 20),
    scriptsScanned,
    thirdPartyScriptsSkipped,
  };
}
