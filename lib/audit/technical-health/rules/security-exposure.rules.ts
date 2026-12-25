// ═══════════════════════════════════════════════════════════════════════════════
// Security & Passive Public Exposure Rules (Vibe-Coder Hook)
//
// Strictly passive & read-only checks. Raw secret values are NEVER included.
// Labelled everywhere as basic passive configuration & exposure checks,
// never as a penetration test or full security audit.
// ═══════════════════════════════════════════════════════════════════════════════

import { CHECK_RULE_VERSION } from "../types.ts";
import type { CheckDefinition } from "../types.ts";

export const SECURITY_EXPOSURE_RULES: CheckDefinition[] = [
  {
    ruleId: "sec.exposed_secrets",
    ruleVersion: CHECK_RULE_VERSION,
    category: "security_exposure",
    scope: "site",
    level: "error",
    title: "Potential secret or private key exposed in public client code",
    threshold: "0 secret patterns in HTML or client JS bundles",
    whyItMatters:
      "API secret keys or Supabase service_role JWTs shipped to the browser let anyone impersonate your backend, spend your API quota, or bypass database security.",
    fix: "Rotate the exposed key immediately, move it to server-only environment variables (no NEXT_PUBLIC_ / VITE_ prefix), and call the service from a backend route.",
    fixPrompt:
      "Find where private API keys or service_role credentials are referenced in client-side code. Remove them from any NEXT_PUBLIC_/VITE_ variables, move those calls into server-only API routes, and remind me which keys to rotate.",
    howToVerify: "Rebuild and re-scan the site. Zero secret signatures should remain in public HTML or JS bundles.",
    evaluate: ({ collectors }) => {
      if (!collectors.exposure.available) {
        return { status: "unknown", observation: "Public exposure scan could not run.", measuredValue: null };
      }
      const hits = collectors.exposure.secretHits;
      if (hits.length === 0) {
        const scanned = collectors.exposure.scriptsScanned;
        const skipped = collectors.exposure.thirdPartyScriptsSkipped ?? 0;
        const skippedNote = skipped > 0 ? `; ${skipped} third-party script(s) skipped` : "";
        const note = `Scanned HTML and ${scanned} same-site JS bundle(s)${skippedNote}; no known secret patterns detected.`;
        return {
          status: "pass",
          observation: note,
          measuredValue: 0,
        };
      }
      const highHits = hits.filter(h => h.confidence === "high");
      const mediumHits = hits.filter(h => h.confidence !== "high");
      if (highHits.length === 0 && mediumHits.length > 0) {
        const summary = mediumHits.map(h => `${h.kind} (${h.redactedPreview})`).join(", ");
        return {
          status: "warn",
          levelOverride: "notice",
          observation: `Found ${mediumHits.length} public client API key signature(s) (redacted): ${summary}. These keys are often public by design — verify HTTP referrer & API restrictions are enabled in your cloud console.`,
          measuredValue: mediumHits.length,
          affectedUrls: Array.from(new Set(mediumHits.map(h => h.sourceUrl))),
          promptDetails: mediumHits.slice(0, 6).map(h => `${h.kind}: ${h.redactedPreview} in ${h.sourceUrl} (verify referrer restrictions)`),
          evidenceIds: mediumHits.map(h => `exposure.${h.kind}`),
        };
      }
      const summary = highHits.map(h => `${h.kind} (${h.redactedPreview})`).join(", ");
      return {
        status: "fail",
        observation: `Detected ${highHits.length} potential exposed secret pattern(s) (redacted): ${summary}.`,
        measuredValue: highHits.length,
        affectedUrls: Array.from(new Set(highHits.map(h => h.sourceUrl))),
        promptDetails: highHits.slice(0, 6).map(h => `${h.kind}: ${h.redactedPreview} in ${h.sourceUrl}`),
        evidenceIds: highHits.map(h => `exposure.${h.kind}`),
      };
    },
  },
  {
    ruleId: "sec.public_source_maps",
    ruleVersion: CHECK_RULE_VERSION,
    category: "security_exposure",
    scope: "site",
    level: "warning",
    title: "Public JavaScript source maps (.js.map) accessible",
    threshold: "0 publicly reachable production source maps",
    whyItMatters:
      "Public source maps expose your original unminified source code, comments, internal route names, and business logic to anyone.",
    fix: "Disable production browser source maps (or upload them privately to your error tracker instead of serving them publicly).",
    fixPrompt:
      "Disable public production source maps in my framework config (e.g., productionBrowserSourceMaps: false in next.config or build.sourcemap: false in vite.config) and verify .map files are not deployed publicly.",
    howToVerify: "Request the referenced .js.map URL and confirm it returns 404 or 403.",
    evaluate: ({ collectors }) => {
      if (!collectors.exposure.available) {
        return { status: "unknown", observation: "Exposure scan unavailable.", measuredValue: null };
      }
      const maps = collectors.exposure.publicSourceMaps;
      if (maps.length === 0) {
        return { status: "pass", observation: "No publicly reachable source maps found on scanned bundles.", measuredValue: 0 };
      }
      return {
        status: "warn",
        observation: `${maps.length} public source map file(s) responded with HTTP 2xx.`,
        measuredValue: maps.length,
        affectedUrls: maps,
      };
    },
  },
  {
    ruleId: "sec.https_enabled",
    ruleVersion: CHECK_RULE_VERSION,
    category: "security_exposure",
    scope: "site",
    level: "error",
    title: "Site served over HTTPS",
    threshold: "Final URL uses https://",
    whyItMatters:
      "HTTP traffic can be read or altered in transit, browsers mark it Not Secure, and search rankings suffer.",
    fix: "Enable HTTPS/TLS at your host or CDN and add a permanent 301 redirect from http:// to https://.",
    fixPrompt:
      "Ensure all HTTP traffic redirects permanently (301) to HTTPS and update canonical links and internal URLs to use https://.",
    howToVerify: "Open the http:// URL and confirm it redirects cleanly to https://.",
    evaluate: ({ collectors }) => {
      if (!collectors.headers.available) {
        return { status: "unknown", observation: "Could not verify final protocol.", measuredValue: null };
      }
      return collectors.headers.isHttps
        ? { status: "pass", observation: "Final URL is served over HTTPS.", measuredValue: true }
        : { status: "fail", observation: `Site resolved to insecure HTTP: ${collectors.headers.finalUrl}`, measuredValue: false, affectedUrls: [collectors.headers.finalUrl] };
    },
  },
  {
    ruleId: "sec.tls_valid_expiry",
    ruleVersion: CHECK_RULE_VERSION,
    category: "security_exposure",
    scope: "site",
    level: "warning",
    title: "TLS certificate valid and not expiring soon",
    threshold: "Valid certificate with > 14 days remaining",
    whyItMatters:
      "An expired or invalid TLS certificate displays a full-screen browser warning that stops visitors immediately.",
    fix: "Enable automatic certificate renewal (e.g., Let's Encrypt / host-managed TLS) and verify the full certificate chain.",
    fixPrompt:
      "Check my hosting TLS certificate configuration and ensure automatic renewal is enabled so the certificate always has more than 14 days remaining.",
    howToVerify: "Re-scan and confirm valid TLS with more than 14 days left.",
    evaluate: ({ collectors }) => {
      const tls = collectors.tls;
      if (!tls.available || tls.daysUntilExpiry === null) {
        return { status: "unknown", observation: tls.error || "TLS certificate details unavailable.", measuredValue: null };
      }
      if (!tls.valid || tls.daysUntilExpiry <= 0) {
        return { status: "fail", observation: `TLS certificate is invalid or expired (${tls.daysUntilExpiry} days remaining).`, measuredValue: tls.daysUntilExpiry };
      }
      if (tls.daysUntilExpiry <= 14) {
        return { status: "warn", observation: `TLS certificate expires in ${tls.daysUntilExpiry} day(s).`, measuredValue: tls.daysUntilExpiry };
      }
      return { status: "pass", observation: `TLS certificate valid (${tls.daysUntilExpiry} days remaining, issuer: ${tls.issuer || "unknown"}).`, measuredValue: tls.daysUntilExpiry };
    },
  },
  {
    ruleId: "sec.mixed_content",
    ruleVersion: CHECK_RULE_VERSION,
    category: "security_exposure",
    scope: "page",
    level: "error",
    title: "Mixed HTTP content on HTTPS page",
    threshold: "0 insecure http:// subresources",
    whyItMatters:
      "Loading scripts, stylesheets, or images over http:// inside an https:// page weakens transport security and triggers browser blocking.",
    fix: "Update all http:// asset URLs to https:// (or relative paths).",
    fixPrompt:
      "Find all hardcoded http:// image, script, stylesheet, and iframe URLs in my templates/components and update them to https:// or relative paths.",
    howToVerify: "Check browser DevTools Console and re-scan for 0 mixed-content URLs.",
    evaluate: ({ collectors, url }) => {
      if (!collectors.headers.available) {
        return { status: "unknown", observation: "Page could not be inspected for mixed content.", measuredValue: null };
      }
      const list = collectors.exposure.mixedContentUrls;
      if (list.length === 0) {
        return { status: "pass", observation: "No mixed http:// subresources found.", measuredValue: 0, pagesEvaluated: 1, pagesAffected: 0 };
      }
      return {
        status: "fail",
        observation: `Found ${list.length} insecure http:// subresource(s) on an HTTPS page.`,
        measuredValue: list.length,
        affectedUrls: [url],
        promptDetails: list.slice(0, 6),
        pagesEvaluated: 1,
        pagesAffected: 1,
      };
    },
  },
  {
    ruleId: "sec.hsts",
    ruleVersion: CHECK_RULE_VERSION,
    category: "security_exposure",
    scope: "site",
    level: "notice",
    title: "Strict-Transport-Security (HSTS) header",
    threshold: "Header present on HTTPS responses",
    whyItMatters:
      "HSTS tells browsers to always connect via HTTPS, protecting repeat visitors from protocol downgrade attacks.",
    fix: "Add `Strict-Transport-Security: max-age=31536000; includeSubDomains` to production HTTP responses.",
    fixPrompt:
      "Add the response header `Strict-Transport-Security: max-age=31536000; includeSubDomains` to my production web config (e.g., next.config headers or middleware).",
    howToVerify: "Inspect response headers via curl -I and confirm strict-transport-security is present.",
    evaluate: ({ collectors }) => {
      if (!collectors.headers.available) return { status: "unknown", observation: "Response headers unavailable.", measuredValue: null };
      if (!collectors.headers.isHttps) return { status: "unknown", observation: "HSTS applies only to HTTPS responses.", measuredValue: null };
      return collectors.headers.hsts
        ? { status: "pass", observation: `HSTS header set: ${collectors.headers.hsts}`, measuredValue: true }
        : { status: "warn", observation: "Missing Strict-Transport-Security header.", measuredValue: false };
    },
  },
  {
    ruleId: "sec.csp",
    ruleVersion: CHECK_RULE_VERSION,
    category: "security_exposure",
    scope: "site",
    level: "notice",
    title: "Content-Security-Policy (CSP) header",
    threshold: "CSP header present",
    whyItMatters:
      "CSP restricts which scripts, frames, and origins can load, reducing the blast radius of XSS vulnerabilities.",
    fix: "Start with a Content-Security-Policy-Report-Only policy, then enforce a strict CSP for scripts, styles, and frame-ancestors.",
    fixPrompt:
      "Help me draft a practical Content-Security-Policy header for my app (starting in Report-Only mode) that allows only my required scripts, fonts, styles, and API origins.",
    howToVerify: "Confirm Content-Security-Policy header appears in responses without breaking app scripts.",
    evaluate: ({ collectors }) => {
      if (!collectors.headers.available) return { status: "unknown", observation: "Response headers unavailable.", measuredValue: null };
      return collectors.headers.csp
        ? { status: "pass", observation: "Content-Security-Policy header is configured.", measuredValue: true }
        : { status: "warn", observation: "No Content-Security-Policy header found.", measuredValue: false };
    },
  },
  {
    ruleId: "sec.x_content_type_options",
    ruleVersion: CHECK_RULE_VERSION,
    category: "security_exposure",
    scope: "site",
    level: "notice",
    title: "X-Content-Type-Options header",
    threshold: "nosniff",
    whyItMatters:
      "Prevents browsers from MIME-sniffing responses into executable scripts.",
    fix: "Set `X-Content-Type-Options: nosniff` on all responses.",
    fixPrompt:
      "Add the response header `X-Content-Type-Options: nosniff` globally in my app configuration.",
    howToVerify: "Check response headers for `x-content-type-options: nosniff`.",
    evaluate: ({ collectors }) => {
      if (!collectors.headers.available) return { status: "unknown", observation: "Response headers unavailable.", measuredValue: null };
      const val = collectors.headers.xContentTypeOptions?.toLowerCase();
      return val === "nosniff"
        ? { status: "pass", observation: "X-Content-Type-Options is set to nosniff.", measuredValue: val }
        : { status: "warn", observation: `X-Content-Type-Options is ${val || "missing"} (expected nosniff).`, measuredValue: val || null };
    },
  },
  {
    ruleId: "sec.referrer_policy",
    ruleVersion: CHECK_RULE_VERSION,
    category: "security_exposure",
    scope: "site",
    level: "notice",
    title: "Referrer-Policy header",
    threshold: "Header present",
    whyItMatters:
      "Limits how much URL path/query detail is leaked to third-party sites when visitors click outbound links.",
    fix: "Set `Referrer-Policy: strict-origin-when-cross-origin` on responses.",
    fixPrompt:
      "Add the response header `Referrer-Policy: strict-origin-when-cross-origin` globally in my app configuration.",
    howToVerify: "Check response headers for `referrer-policy`.",
    evaluate: ({ collectors }) => {
      if (!collectors.headers.available) return { status: "unknown", observation: "Response headers unavailable.", measuredValue: null };
      return collectors.headers.referrerPolicy
        ? { status: "pass", observation: `Referrer-Policy set: ${collectors.headers.referrerPolicy}`, measuredValue: collectors.headers.referrerPolicy }
        : { status: "warn", observation: "Missing Referrer-Policy header.", measuredValue: null };
    },
  },
  {
    ruleId: "sec.frame_protection",
    ruleVersion: CHECK_RULE_VERSION,
    category: "security_exposure",
    scope: "site",
    level: "notice",
    title: "Clickjacking protection (X-Frame-Options / frame-ancestors)",
    threshold: "X-Frame-Options or CSP frame-ancestors set",
    whyItMatters:
      "Prevents malicious sites from embedding your app in a hidden iframe to trick visitors into clicking buttons.",
    fix: "Add `X-Frame-Options: DENY` (or `SAMEORIGIN`) or CSP `frame-ancestors 'none'`.",
    fixPrompt:
      "Add clickjacking protection by setting `X-Frame-Options: SAMEORIGIN` and/or CSP `frame-ancestors 'self'` in my app headers config.",
    howToVerify: "Inspect response headers for x-frame-options or CSP frame-ancestors.",
    evaluate: ({ collectors }) => {
      if (!collectors.headers.available) return { status: "unknown", observation: "Response headers unavailable.", measuredValue: null };
      const hasXfo = Boolean(collectors.headers.xFrameOptions);
      const hasFa = Boolean(collectors.headers.csp?.toLowerCase().includes("frame-ancestors"));
      return hasXfo || hasFa
        ? { status: "pass", observation: "Clickjacking protection header is present.", measuredValue: true }
        : { status: "warn", observation: "Neither X-Frame-Options nor CSP frame-ancestors is configured.", measuredValue: false };
    },
  },
  {
    ruleId: "sec.cors_wildcard_credentials",
    ruleVersion: CHECK_RULE_VERSION,
    category: "security_exposure",
    scope: "site",
    level: "warning",
    title: "Permissive CORS wildcard with credentials",
    threshold: "No Access-Control-Allow-Origin: * combined with Allow-Credentials: true",
    whyItMatters:
      "Overly permissive CORS configurations can expose authenticated responses to untrusted third-party origins.",
    fix: "Replace wildcard `*` with an explicit allowlist of trusted origins.",
    fixPrompt:
      "Audit my CORS headers and replace `Access-Control-Allow-Origin: *` with an explicit origin allowlist when credentials are allowed.",
    howToVerify: "Inspect response headers and confirm wildcard CORS is not paired with credentials.",
    evaluate: ({ collectors }) => {
      if (!collectors.headers.available) return { status: "unknown", observation: "Response headers unavailable.", measuredValue: null };
      const origin = collectors.headers.accessControlAllowOrigin?.trim();
      const creds = collectors.headers.accessControlAllowCredentials?.trim().toLowerCase();
      if (origin === "*" && creds === "true") {
        return { status: "fail", observation: "Access-Control-Allow-Origin: * combined with Allow-Credentials: true.", measuredValue: true };
      }
      return { status: "pass", observation: "No unsafe CORS wildcard + credentials combination detected.", measuredValue: false };
    },
  },
  {
    ruleId: "sec.cookie_flags",
    ruleVersion: CHECK_RULE_VERSION,
    category: "security_exposure",
    scope: "site",
    level: "warning",
    title: "Cookie security flags (Secure, HttpOnly, SameSite)",
    threshold: "No cookies missing Secure/HttpOnly/SameSite",
    whyItMatters:
      "Cookies missing HttpOnly, Secure, or SameSite attributes increase exposure to session theft via XSS, interception, or CSRF.",
    fix: "Set `Secure; HttpOnly; SameSite=Lax` (or `Strict`) on session and sensitive cookies.",
    fixPrompt:
      "Review all Set-Cookie calls in my backend/auth handlers and add `Secure`, `HttpOnly`, and `SameSite=Lax` flags where appropriate.",
    howToVerify: "Inspect Set-Cookie response headers after login or initial page load.",
    evaluate: ({ collectors, url }) => {
      if (!collectors.headers.available) return { status: "unknown", observation: "Response headers unavailable.", measuredValue: null };
      const issues = collectors.headers.cookieIssues;
      if (issues.length === 0) {
        return { status: "pass", observation: "No insecure Set-Cookie flags detected on the initial response.", measuredValue: 0 };
      }
      return {
        status: "warn",
        observation: `Cookie flag issue(s): ${issues.slice(0, 4).join("; ")}`,
        measuredValue: issues.length,
        affectedUrls: [url],
        promptDetails: issues.slice(0, 6),
      };
    },
  },
];
