// ═══════════════════════════════════════════════════════════════════════════════
// DNS Email Trust Collector (SPF & DMARC)
// ═══════════════════════════════════════════════════════════════════════════════

import dns from "node:dns/promises";
import type { DnsEmailResult } from "./types.ts";

export function parseSpfRecord(txtRecords: string[][]): string | null {
  for (const parts of txtRecords) {
    const joined = parts.join("").trim();
    if (/^v=spf1\b/i.test(joined)) return joined;
  }
  return null;
}

export function parseDmarcRecord(txtRecords: string[][]): string | null {
  for (const parts of txtRecords) {
    const joined = parts.join("").trim();
    if (/^v=DMARC1\b/i.test(joined)) return joined;
  }
  return null;
}

async function resolveTxtWithRetry(hostname: string, attempts = 2): Promise<{ ok: boolean; records: string[][] }> {
  for (let i = 0; i < attempts; i++) {
    try {
      const records = await dns.resolveTxt(hostname);
      return { ok: true, records };
    } catch (err) {
      const code = (err as { code?: string })?.code;
      // Permanent negative responses — don't retry
      if (code === "ENODATA" || code === "ENOTFOUND") {
        return { ok: true, records: [] };
      }
      if (i < attempts - 1) {
        await new Promise(r => setTimeout(r, 250));
      }
    }
  }
  return { ok: false, records: [] };
}

/**
 * Free DNS-over-HTTPS fallback (Cloudflare 1.1.1.1 JSON API) for domains with
 * large TXT record sets where Node UDP `resolveTxt` intermittently drops/truncates.
 */
async function resolveTxtViaDoH(hostname: string): Promise<{ ok: boolean; records: string[][] }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=TXT`,
      {
        headers: { Accept: "application/dns-json" },
        signal: controller.signal,
      }
    );
    if (!res.ok) return { ok: false, records: [] };
    const data = (await res.json()) as { Answer?: Array<{ type?: number; data?: string }> };
    const answers = Array.isArray(data.Answer) ? data.Answer : [];
    const records: string[][] = answers
      .filter(a => a.type === 16 && typeof a.data === "string")
      .map(a => {
        // Cloudflare returns quoted TXT chunks like `"v=spf1 ..." " include:..."`
        const raw = a.data!;
        const parts = raw.match(/"([^"\\]*(?:\\.[^"\\]*)*)"/g);
        return parts ? parts.map(p => p.slice(1, -1)) : [raw];
      });
    return { ok: true, records };
  } catch {
    return { ok: false, records: [] };
  } finally {
    clearTimeout(timer);
  }
}

export async function collectDnsEmail(domain: string): Promise<DnsEmailResult> {
  const cleanDomain = domain.replace(/^www\./i, "").trim().toLowerCase();
  const spfRes = await resolveTxtWithRetry(cleanDomain);
  let spfRecord = spfRes.ok ? parseSpfRecord(spfRes.records) : null;
  let spfOk = spfRes.ok;

  // Fallback to DoH if UDP lookup failed OR unexpectedly returned no SPF record
  if (!spfRecord) {
    const doh = await resolveTxtViaDoH(cleanDomain);
    if (doh.ok) {
      spfOk = true;
      spfRecord = parseSpfRecord(doh.records);
    }
  }

  const dmarcRes = await resolveTxtWithRetry(`_dmarc.${cleanDomain}`);
  let dmarcRecord = dmarcRes.ok ? parseDmarcRecord(dmarcRes.records) : null;
  let dmarcOk = dmarcRes.ok;
  if (!dmarcRecord) {
    const doh = await resolveTxtViaDoH(`_dmarc.${cleanDomain}`);
    if (doh.ok) {
      dmarcOk = true;
      dmarcRecord = parseDmarcRecord(doh.records);
    }
  }

  return {
    available: spfOk || dmarcOk,
    hasSpf: spfRecord !== null,
    spfRecord,
    hasDmarc: dmarcRecord !== null,
    dmarcRecord,
  };
}
