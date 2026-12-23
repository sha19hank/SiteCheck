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

export async function collectDnsEmail(domain: string): Promise<DnsEmailResult> {
  const cleanDomain = domain.replace(/^www\./i, "").trim().toLowerCase();
  let spfRecord: string | null = null;
  let dmarcRecord: string | null = null;
  let anyResolved = false;

  try {
    const spfTxt = await dns.resolveTxt(cleanDomain);
    anyResolved = true;
    spfRecord = parseSpfRecord(spfTxt);
  } catch {
    // Missing TXT or NXDOMAIN — keep null
  }

  try {
    const dmarcTxt = await dns.resolveTxt(`_dmarc.${cleanDomain}`);
    anyResolved = true;
    dmarcRecord = parseDmarcRecord(dmarcTxt);
  } catch {
    // Missing _dmarc TXT — keep null
  }

  return {
    available: anyResolved || spfRecord !== null || dmarcRecord !== null,
    hasSpf: spfRecord !== null,
    spfRecord,
    hasDmarc: dmarcRecord !== null,
    dmarcRecord,
  };
}
