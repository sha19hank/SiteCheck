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

export async function collectDnsEmail(domain: string): Promise<DnsEmailResult> {
  const cleanDomain = domain.replace(/^www\./i, "").trim().toLowerCase();
  const spfRes = await resolveTxtWithRetry(cleanDomain);
  const dmarcRes = await resolveTxtWithRetry(`_dmarc.${cleanDomain}`);

  const spfRecord = spfRes.ok ? parseSpfRecord(spfRes.records) : null;
  const dmarcRecord = dmarcRes.ok ? parseDmarcRecord(dmarcRes.records) : null;

  return {
    available: spfRes.ok || dmarcRes.ok,
    hasSpf: spfRecord !== null,
    spfRecord,
    hasDmarc: dmarcRecord !== null,
    dmarcRecord,
  };
}
