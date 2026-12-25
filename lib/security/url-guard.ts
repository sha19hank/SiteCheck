// ═══════════════════════════════════════════════════════════════════════════════
// URL & SSRF Guard
//
// Validates URLs before any server-side fetch or headless browser navigation.
// Blocks non-HTTP(S) schemes, non-standard ports, credentials, local/internal
// hostnames, and all private / loopback / link-local / metadata IP ranges.
// ═══════════════════════════════════════════════════════════════════════════════

import dns from "node:dns/promises";
import net from "node:net";

export interface UrlValidationOptions {
  /** Skip DNS lookup (useful for synchronous or unit tests of literal hosts/IPs) */
  skipDnsLookup?: boolean;
  /** Custom DNS resolver for deterministic testing */
  lookupFn?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
}

export class UnsafeUrlError extends Error {
  public readonly code: string;
  constructor(message: string, code = "UNSAFE_URL") {
    super(message);
    this.name = "UnsafeUrlError";
    this.code = code;
  }
}

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);
const ALLOWED_PORTS = new Set(["", "80", "443"]);

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
  "ip6-localhost",
  "ip6-loopback",
]);

const BLOCKED_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
];

/** Check if an IPv4 address string (dotted decimal) is in a private/special range. */
export function isBlockedIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some(p => !Number.isInteger(p) || p < 0 || p > 255)) {
    return true; // Fail closed on malformed IPv4
  }
  const [a, b, c] = parts;

  if (a === 0) return true;                                  // 0.0.0.0/8 ("this network")
  if (a === 10) return true;                                 // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true;         // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true;                                // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true;                   // 169.254.0.0/16 (link-local + cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true;          // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 0 && c === 0) return true;          // 192.0.0.0/24 (IETF protocol assignments)
  if (a === 192 && b === 0 && c === 2) return true;          // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true;                   // 192.168.0.0/16 (RFC1918)
  if (a === 198 && (b === 18 || b === 19)) return true;      // 198.18.0.0/15 (benchmarking)
  if (a === 198 && b === 51 && c === 100) return true;       // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true;        // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true;                                 // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved)

  return false;
}

/** Expand an IPv6 address into 8 16-bit numeric groups for reliable checking. */
function expandIPv6(rawIp: string): number[] | null {
  const ip = rawIp.split("%")[0].toLowerCase(); // strip zone ID if present

  // Handle embedded dotted-quad IPv4 suffix (e.g., ::ffff:127.0.0.1)
  const lastColon = ip.lastIndexOf(":");
  let working = ip;
  if (ip.includes(".") && lastColon !== -1) {
    const v4Part = ip.slice(lastColon + 1);
    const v4 = v4Part.split(".").map(Number);
    if (v4.length !== 4 || v4.some(p => !Number.isInteger(p) || p < 0 || p > 255)) {
      return null;
    }
    const g1 = ((v4[0] << 8) | v4[1]).toString(16);
    const g2 = ((v4[2] << 8) | v4[3]).toString(16);
    working = `${ip.slice(0, lastColon + 1)}${g1}:${g2}`;
  }

  const halves = working.split("::");
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(":").filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":").filter(Boolean) : [];

  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) return null;
  if (missing < 0) return null;

  const groups = [
    ...left,
    ...Array(halves.length === 2 ? missing : 0).fill("0"),
    ...right,
  ];
  if (groups.length !== 8) return null;

  const nums = groups.map(g => {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return NaN;
    return parseInt(g, 16);
  });
  return nums.some(Number.isNaN) ? null : nums;
}

/** Check if an IPv6 address is in a private, loopback, link-local, or IPv4-mapped blocked range. */
export function isBlockedIPv6(ip: string): boolean {
  const groups = expandIPv6(ip);
  if (!groups) return true; // Fail closed on malformed IPv6

  const isAllZero = groups.every(g => g === 0);
  if (isAllZero) return true; // :: (unspecified)

  const isLoopback = groups.slice(0, 7).every(g => g === 0) && groups[7] === 1;
  if (isLoopback) return true; // ::1

  // IPv4-mapped (::ffff:0:0/96) or IPv4-compatible (::/96)
  const isV4Mapped =
    groups.slice(0, 5).every(g => g === 0) && (groups[5] === 0xffff || groups[5] === 0);
  if (isV4Mapped) {
    const a = (groups[6] >> 8) & 0xff;
    const b = groups[6] & 0xff;
    const c = (groups[7] >> 8) & 0xff;
    const d = groups[7] & 0xff;
    return isBlockedIPv4(`${a}.${b}.${c}.${d}`);
  }

  // Unique Local Addresses fc00::/7
  if ((groups[0] & 0xfe00) === 0xfc00) return true;

  // Link-Local fe80::/10
  if ((groups[0] & 0xffc0) === 0xfe80) return true;

  // Site-Local (deprecated) fec0::/10
  if ((groups[0] & 0xffc0) === 0xfec0) return true;

  // Multicast ff00::/8
  if ((groups[0] & 0xff00) === 0xff00) return true;

  // Documentation 2001:db8::/32
  if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true;

  // 6to4 (2002::/16) — check embedded IPv4
  if (groups[0] === 0x2002) {
    const a = (groups[1] >> 8) & 0xff;
    const b = groups[1] & 0xff;
    const c = (groups[2] >> 8) & 0xff;
    const d = groups[2] & 0xff;
    if (isBlockedIPv4(`${a}.${b}.${c}.${d}`)) return true;
  }

  return false;
}

export function isBlockedIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return isBlockedIPv4(ip);
  if (family === 6) return isBlockedIPv6(ip);
  return true; // Unknown IP format — fail closed
}

/**
 * Synchronously validates the URL syntax, scheme, port, credentials, and hostname/literal IP.
 * Does NOT perform DNS lookup — use `assertSafeUrl` for full validation before fetching.
 */
export function validateUrlSyntax(rawUrl: string): URL {
  if (!rawUrl || typeof rawUrl !== "string") {
    throw new UnsafeUrlError("URL is required", "INVALID_URL");
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new UnsafeUrlError("Please enter a valid website URL", "INVALID_URL");
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    throw new UnsafeUrlError("Only HTTP and HTTPS URLs are allowed", "BLOCKED_PROTOCOL");
  }

  if (parsed.username || parsed.password) {
    throw new UnsafeUrlError("URLs containing credentials are not allowed", "BLOCKED_CREDENTIALS");
  }

  if (!ALLOWED_PORTS.has(parsed.port)) {
    throw new UnsafeUrlError("Only standard HTTP/HTTPS ports (80, 443) are allowed", "BLOCKED_PORT");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    throw new UnsafeUrlError("URL must include a hostname", "INVALID_URL");
  }

  if (BLOCKED_HOSTNAMES.has(hostname) || BLOCKED_SUFFIXES.some(s => hostname.endsWith(s))) {
    throw new UnsafeUrlError("Private or internal URLs cannot be audited", "BLOCKED_HOST");
  }

  // Literal IP (IPv4 or IPv6)
  if (net.isIP(hostname) !== 0) {
    if (isBlockedIp(hostname)) {
      throw new UnsafeUrlError("Private or reserved IP addresses cannot be audited", "BLOCKED_IP");
    }
  } else {
    // Reject sneaky numeric/hex/octal IPv4 encodings (e.g., 2130706433, 0x7f000001, 0177.0.0.1)
    if (/^(0x[0-9a-f]+|\d+)$/i.test(hostname)) {
      throw new UnsafeUrlError("Numeric IP encodings are not allowed", "BLOCKED_IP");
    }
    if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname) || /^0\d*\./.test(hostname)) {
      throw new UnsafeUrlError("Malformed or obfuscated IP addresses are not allowed", "BLOCKED_IP");
    }
  }

  return parsed;
}

/**
 * Full SSRF validation: validates syntax AND resolves DNS to ensure every
 * returned IP address is public and routable.
 */
export async function assertSafeUrl(
  rawUrl: string,
  options: UrlValidationOptions = {}
): Promise<{ url: URL; resolvedIps: string[] }> {
  const parsed = validateUrlSyntax(rawUrl);
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (net.isIP(hostname) !== 0) {
    return { url: parsed, resolvedIps: [hostname] };
  }

  if (options.skipDnsLookup) {
    return { url: parsed, resolvedIps: [] };
  }

  const lookup = options.lookupFn
    ?? ((host: string) => dns.lookup(host, { all: true, verbatim: true }));

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await lookup(hostname);
  } catch {
    throw new UnsafeUrlError(`Could not resolve hostname: ${hostname}`, "DNS_FAILED");
  }

  if (!addresses || addresses.length === 0) {
    throw new UnsafeUrlError(`Hostname resolved to no addresses: ${hostname}`, "DNS_FAILED");
  }

  for (const entry of addresses) {
    if (isBlockedIp(entry.address)) {
      throw new UnsafeUrlError(
        "Hostname resolves to a private or reserved IP address",
        "BLOCKED_IP"
      );
    }
  }

  return {
    url: parsed,
    resolvedIps: addresses.map(a => a.address),
  };
}

export interface SafeFetchOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxRedirects?: number;
  maxBytes?: number;
  method?: "GET" | "HEAD";
  validationOptions?: UrlValidationOptions;
}

export interface SafeFetchResult {
  finalUrl: string;
  status: number;
  headers: Headers;
  body: string;
  redirectCount: number;
  redirectChain: string[];
  truncated: boolean;
  /** Time to first response headers of the final (non-redirect) hop in ms. */
  finalHopTtfbMs?: number;
}

/**
 * Performs an HTTP(S) fetch with SSRF validation on the initial URL and EVERY
 * redirect hop, plus strict timeout and response-size caps.
 */
export async function safeFetch(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<SafeFetchResult> {
  const {
    headers = {},
    timeoutMs = 10_000,
    maxRedirects = 5,
    maxBytes = 2 * 1024 * 1024, // 2 MB cap
    method = "GET",
    validationOptions = {},
  } = options;

  let currentUrl = rawUrl;
  const redirectChain: string[] = [];
  const deadline = Date.now() + timeoutMs;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const { url } = await assertSafeUrl(currentUrl, validationOptions);
    const remainingMs = Math.max(500, deadline - Date.now());
    if (Date.now() >= deadline) {
      throw new UnsafeUrlError("Request timed out", "TIMEOUT");
    }

    const hopStart = performance.now();
    const res = await fetch(url.toString(), {
      method,
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(remainingMs),
    });
    const finalHopTtfbMs = Math.round(performance.now() - hopStart);

    const isRedirect = res.status >= 300 && res.status < 400;
    const location = res.headers.get("location");

    if (isRedirect && location) {
      if (hop === maxRedirects) {
        throw new UnsafeUrlError(`Too many redirects (max ${maxRedirects})`, "TOO_MANY_REDIRECTS");
      }
      const nextUrl = new URL(location, url).toString();
      if (redirectChain.includes(nextUrl)) {
        throw new UnsafeUrlError("Redirect loop detected", "REDIRECT_LOOP");
      }
      redirectChain.push(url.toString());
      currentUrl = nextUrl;
      continue;
    }

    let body = "";
    let truncated = false;

    if (method !== "HEAD" && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8", { fatal: false });
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > maxBytes) {
          const allowed = value.byteLength - (received - maxBytes);
          if (allowed > 0) {
            body += decoder.decode(value.slice(0, allowed), { stream: false });
          }
          truncated = true;
          try { await reader.cancel(); } catch { /* ignore */ }
          break;
        }
        body += decoder.decode(value, { stream: true });
      }
      if (!truncated) body += decoder.decode();
    }

    return {
      finalUrl: url.toString(),
      status: res.status,
      headers: res.headers,
      body,
      redirectCount: redirectChain.length,
      redirectChain,
      truncated,
      finalHopTtfbMs,
    };
  }

  throw new UnsafeUrlError("Too many redirects", "TOO_MANY_REDIRECTS");
}
