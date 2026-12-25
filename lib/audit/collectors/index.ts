// ═══════════════════════════════════════════════════════════════════════════════
// Site Collectors Orchestrator (Sprint P1.2)
//
// Runs every collector independently in parallel so no single failure ever
// fails the overall website audit.
// ═══════════════════════════════════════════════════════════════════════════════

import { collectHeaders, collectTlsCert } from "./headers-tls.ts";
import { collectDnsEmail } from "./dns-email.ts";
import { collectRobotsSitemap } from "./robots-sitemap.ts";
import { collectExposureScan } from "./exposure-scan.ts";
import { collectCrux } from "./crux.ts";
import { extractPageMetaSignals } from "./page-meta.ts";
import { detectFramework } from "../framework-detect.ts";
import type { SiteCollectorsBundle } from "./types.ts";

export * from "./types.ts";
export { collectHeaders, collectTlsCert, inspectCookieFlags } from "./headers-tls.ts";
export { collectDnsEmail, parseSpfRecord, parseDmarcRecord } from "./dns-email.ts";
export { collectRobotsSitemap, parseRobotsTxt } from "./robots-sitemap.ts";
export { collectExposureScan, scanContentForExposures, extractSourceMapReference, isSameSiteScriptHost, isSharedHostingSubdomain } from "./exposure-scan.ts";
export { collectCrux } from "./crux.ts";
export { extractPageMetaSignals } from "./page-meta.ts";

export async function runSiteCollectors(
  url: string,
  domain: string
): Promise<SiteCollectorsBundle> {
  const [headerPack, tls, dnsEmail, robotsSitemap, crux] = await Promise.all([
    collectHeaders(url),
    collectTlsCert(url),
    collectDnsEmail(domain),
    collectRobotsSitemap(url),
    collectCrux(url),
  ]);

  const pageMeta = headerPack.htmlBody
    ? extractPageMetaSignals(headerPack.htmlBody, headerPack.headers.finalUrl || url)
    : null;

  const framework = detectFramework({
    html: headerPack.htmlBody,
    scriptUrls: pageMeta?.scriptUrls ?? [],
    poweredByHeader: headerPack.headers.poweredByHeader,
  });

  const exposure = await collectExposureScan(
    headerPack.headers.finalUrl || url,
    headerPack.htmlBody,
    pageMeta?.scriptUrls ?? [],
    pageMeta?.mixedContentUrls ?? []
  );

  return {
    headers: headerPack.headers,
    tls,
    dnsEmail,
    robotsSitemap,
    exposure,
    crux,
    pageMeta,
    framework,
  };
}
