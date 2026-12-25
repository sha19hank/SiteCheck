// ═══════════════════════════════════════════════════════════════════════════════
// Response Headers & TLS Certificate Collector
//
// Strictly passive & SSRF-protected. Never follows unsafe redirects.
// ═══════════════════════════════════════════════════════════════════════════════

import tls from "node:tls";
import { assertSafeUrl, safeFetch } from "../../security/url-guard.ts";
import type { SecurityHeadersResult, TlsCertResult } from "./types.ts";

export function inspectCookieFlags(setCookieHeaders: string[], isHttps: boolean): string[] {
  const issues: string[] = [];
  for (const raw of setCookieHeaders) {
    const name = raw.split("=")[0]?.trim() || "cookie";
    const lower = raw.toLowerCase();
    if (isHttps && !lower.includes("secure")) {
      issues.push(`${name}: missing Secure flag`);
    }
    if (!lower.includes("httponly")) {
      issues.push(`${name}: missing HttpOnly flag`);
    }
    if (!lower.includes("samesite=")) {
      issues.push(`${name}: missing SameSite attribute`);
    }
  }
  return issues;
}

export async function collectHeaders(url: string): Promise<{
  headers: SecurityHeadersResult;
  htmlBody: string;
}> {
  const start = performance.now();
  try {
    const res = await safeFetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; SiteCheckBot/1.0; +https://sitecheck.ai)",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Encoding": "gzip, deflate, br",
      },
      timeoutMs: 10_000,
      maxRedirects: 5,
      maxBytes: 2 * 1024 * 1024,
    });
    const totalMs = Math.round(performance.now() - start);
    const ttfbMs = typeof res.finalHopTtfbMs === "number" ? res.finalHopTtfbMs : totalMs;
    const isHttps = res.finalUrl.startsWith("https://");

    const getSetCookies = (): string[] => {
      const h = res.headers as Headers & { getSetCookie?: () => string[] };
      if (typeof h.getSetCookie === "function") return h.getSetCookie();
      const single = res.headers.get("set-cookie");
      return single ? [single] : [];
    };

    return {
      headers: {
        available: true,
        isHttps,
        statusCode: res.status,
        finalUrl: res.finalUrl,
        hsts: res.headers.get("strict-transport-security"),
        csp: res.headers.get("content-security-policy"),
        xContentTypeOptions: res.headers.get("x-content-type-options"),
        referrerPolicy: res.headers.get("referrer-policy"),
        xFrameOptions: res.headers.get("x-frame-options"),
        contentEncoding: res.headers.get("content-encoding"),
        cacheControl: res.headers.get("cache-control"),
        accessControlAllowOrigin: res.headers.get("access-control-allow-origin"),
        accessControlAllowCredentials: res.headers.get("access-control-allow-credentials"),
        serverHeader: res.headers.get("server"),
        poweredByHeader: res.headers.get("x-powered-by"),
        cookieIssues: inspectCookieFlags(getSetCookies(), isHttps),
        htmlSizeBytes: Buffer.byteLength(res.body, "utf8"),
        ttfbMs,
        initialHopTtfbMs: res.redirectCount > 0 ? totalMs : ttfbMs,
        initialUrl: url,
        redirectCount: res.redirectCount,
      },
      htmlBody: res.body,
    };
  } catch (err) {
    return {
      headers: {
        available: false,
        error: err instanceof Error ? err.message : "Header collection failed",
        isHttps: url.startsWith("https://"),
        statusCode: null,
        finalUrl: url,
        hsts: null,
        csp: null,
        xContentTypeOptions: null,
        referrerPolicy: null,
        xFrameOptions: null,
        contentEncoding: null,
        cacheControl: null,
        accessControlAllowOrigin: null,
        accessControlAllowCredentials: null,
        serverHeader: null,
        poweredByHeader: null,
        cookieIssues: [],
        htmlSizeBytes: 0,
        ttfbMs: null,
        redirectCount: 0,
      },
      htmlBody: "",
    };
  }
}

export async function collectTlsCert(rawUrl: string): Promise<TlsCertResult> {
  try {
    const { url, resolvedIps } = await assertSafeUrl(rawUrl);
    if (url.protocol !== "https:") {
      return {
        available: true,
        valid: false,
        issuer: null,
        validTo: null,
        daysUntilExpiry: null,
        protocol: null,
      };
    }

    const host = url.hostname;
    const connectIp = resolvedIps[0] || host;

    return await new Promise<TlsCertResult>((resolve) => {
      const socket = tls.connect(
        {
          host: connectIp,
          port: 443,
          servername: host,
          rejectUnauthorized: false,
          timeout: 6000,
        },
        () => {
          const cert = socket.getPeerCertificate();
          const authorized = socket.authorized;
          const protocol = socket.getProtocol();
          socket.end();

          if (!cert || !cert.valid_to) {
            resolve({
              available: false,
              error: "No peer certificate returned",
              valid: authorized,
              issuer: null,
              validTo: null,
              daysUntilExpiry: null,
              protocol,
            });
            return;
          }

          const expiryMs = Date.parse(cert.valid_to);
          const daysUntilExpiry = Number.isNaN(expiryMs)
            ? null
            : Math.floor((expiryMs - Date.now()) / (1000 * 60 * 60 * 24));

          const rawIssuer = cert.issuer?.O || cert.issuer?.CN || null;
          const issuer = Array.isArray(rawIssuer) ? rawIssuer.join(", ") : rawIssuer;

          resolve({
            available: true,
            valid: authorized && (daysUntilExpiry === null || daysUntilExpiry > 0),
            issuer,
            validTo: Number.isNaN(expiryMs) ? cert.valid_to : new Date(expiryMs).toISOString(),
            daysUntilExpiry,
            protocol,
          });
        }
      );

      socket.on("timeout", () => {
        socket.destroy();
        resolve({
          available: false,
          error: "TLS handshake timed out",
          valid: null,
          issuer: null,
          validTo: null,
          daysUntilExpiry: null,
          protocol: null,
        });
      });

      socket.on("error", (err) => {
        socket.destroy();
        resolve({
          available: false,
          error: err.message,
          valid: null,
          issuer: null,
          validTo: null,
          daysUntilExpiry: null,
          protocol: null,
        });
      });
    });
  } catch (err) {
    return {
      available: false,
      error: err instanceof Error ? err.message : "TLS check failed",
      valid: null,
      issuer: null,
      validTo: null,
      daysUntilExpiry: null,
      protocol: null,
    };
  }
}
