// ═══════════════════════════════════════════════════════════════════════════════
// Multi-Page Site-Wide Check Evaluator (Sprint P2.2)
//
// Evaluates cross-page faults across compact CrawledPageRecord[] produced by
// the P2.1 crawler: broken links/pages, duplicates, orphans, depth, redirect
// chains, canonical issues, noindex linked pages, and empty anchors.
// ═══════════════════════════════════════════════════════════════════════════════

import type { CrawledPageRecord } from "../crawler/types.ts";
import { CHECK_RULE_VERSION } from "./types.ts";
import { enrichFixPrompt } from "./prompt-enricher.ts";
import { adaptTextForFramework, type FrameworkInfo } from "../framework-detect.ts";
import type { CheckCategory, CheckLevel, Finding, FindingStatus } from "./types.ts";

export interface SiteWideCheckOptions {
  /** Total URLs discovered by the crawler (used to skip incomplete inbound checks on partial crawls). */
  totalDiscovered?: number;
  /** Detected frontend framework for tailoring fix/fixPrompt wording. */
  framework?: FrameworkInfo | null;
}

export interface PageExplorerRow {
  url: string;
  finalUrl: string;
  status: number | null;
  depth: number;
  source: string;
  title: string | null;
  wordCount: number;
  ttfbMs: number | null;
  redirectCount: number;
  inboundCount: number;
  outboundCount: number;
  isOrphan: boolean;
  renderedWithBrowser: boolean;
  missingAltCount: number;
  emptyAnchorCount: number;
  error: string | null;
}

interface SiteRuleSpec {
  ruleId: string;
  category: CheckCategory;
  level: CheckLevel;
  title: string;
  threshold: string;
  whyItMatters: string;
  fix: string;
  fixPrompt: string;
  howToVerify: string;
}

function makeSiteFinding(
  spec: SiteRuleSpec,
  status: FindingStatus,
  observation: string,
  measuredValue: string | number | boolean | null,
  affectedUrls: string[],
  pagesEvaluated: number,
  promptDetails?: string[]
): Finding {
  const uniqueUrls = Array.from(new Set(affectedUrls)).slice(0, 50);
  return {
    id: `finding.${spec.ruleId}`,
    domain: "technical",
    category: spec.category,
    scope: "site",
    status,
    level: spec.level,
    title: spec.title,
    observation,
    measuredValue,
    threshold: spec.threshold,
    evidenceIds: [],
    affectedUrls: uniqueUrls,
    pagesEvaluated,
    pagesAffected: uniqueUrls.length,
    confidence: status === "unknown" ? 0 : 1,
    coverage: pagesEvaluated > 0 ? 1 : 0,
    whyItMatters: spec.whyItMatters,
    fix: spec.fix,
    fixPrompt: enrichFixPrompt({
      basePrompt: spec.fixPrompt,
      status,
      observation,
      measuredValue,
      threshold: spec.threshold,
      affectedUrls: uniqueUrls,
      details: promptDetails,
    }),
    howToVerify: spec.howToVerify,
    ruleId: spec.ruleId,
    ruleVersion: CHECK_RULE_VERSION,
  };
}

function groupByKey<T>(items: T[], getKey: (item: T) => string | null): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = getKey(item);
    if (!k) continue;
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

export function computeInboundCounts(pages: CrawledPageRecord[]): Map<string, Set<string>> {
  const inbound = new Map<string, Set<string>>();
  for (const p of pages) {
    if (!inbound.has(p.url)) inbound.set(p.url, new Set());
  }
  for (const page of pages) {
    for (const target of page.internalLinks) {
      if (target === page.url) continue;
      let set = inbound.get(target);
      if (!set) {
        set = new Set();
        inbound.set(target, set);
      }
      set.add(page.url);
    }
  }
  return inbound;
}

export function buildPageExplorerRows(pages: CrawledPageRecord[]): PageExplorerRow[] {
  const inbound = computeInboundCounts(pages);
  return pages.map(p => {
    const inboundCount = inbound.get(p.url)?.size ?? 0;
    const isOrphan = p.depth > 0 && p.source !== "seed" && inboundCount === 0;
    return {
      url: p.url,
      finalUrl: p.finalUrl,
      status: p.status,
      depth: p.depth,
      source: p.source,
      title: p.title,
      wordCount: p.bodyWordCount,
      ttfbMs: p.ttfbMs,
      redirectCount: p.redirectCount,
      inboundCount,
      outboundCount: p.internalLinks.length,
      isOrphan,
      renderedWithBrowser: p.renderedWithBrowser,
      missingAltCount: p.missingAltCount,
      emptyAnchorCount: p.emptyAnchorCount,
      error: p.error,
    };
  });
}

/**
 * Collapses pages that resolve to the same `finalUrl` or declare the same
 * `canonical` target so geo-redirects (e.g. `/pricing` -> `/in/pricing`) and
 * intentionally canonicalized aliases are never falsely flagged as duplicates.
 */
function deduplicateCanonicalPages(okPages: CrawledPageRecord[]): CrawledPageRecord[] {
  const seen = new Set<string>();
  const unique: CrawledPageRecord[] = [];
  for (const p of okPages) {
    const normFinal = (p.finalUrl || p.url).replace(/\/+$/, "").toLowerCase();
    const normCanon = p.canonical
      ? (() => {
          try { return new URL(p.canonical, p.finalUrl || p.url).toString().replace(/\/+$/, "").toLowerCase(); }
          catch { return p.canonical.trim().replace(/\/+$/, "").toLowerCase(); }
        })()
      : null;
    const key = normCanon || normFinal;
    if (seen.has(key) || seen.has(normFinal)) continue;
    seen.add(key);
    seen.add(normFinal);
    unique.push(p);
  }
  return unique;
}

export function evaluateSiteWideChecks(
  pages: CrawledPageRecord[],
  options: SiteWideCheckOptions = {}
): Finding[] {
  if (pages.length === 0) return [];
  const framework = options.framework ?? null;
  const totalDiscovered = Math.max(pages.length, options.totalDiscovered ?? pages.length);
  const isPartialCrawl = totalDiscovered > pages.length;

  const totalPages = pages.length;
  const okPages = pages.filter(p => p.status !== null && p.status >= 200 && p.status < 300);
  const uniqueOkPages = deduplicateCanonicalPages(okPages);
  const brokenPages = pages.filter(p => p.status === null || p.status >= 400);
  const pageByUrl = new Map(pages.map(p => [p.url, p]));
  const inbound = computeInboundCounts(pages);
  const findings: Finding[] = [];

  // 1. Broken crawled pages (4xx/5xx/fetch errors)
  findings.push(
    makeSiteFinding(
      {
        ruleId: "site.broken_internal_pages",
        category: "crawlability",
        level: "error",
        title: "Broken crawled pages (4xx / 5xx / failed)",
        threshold: "0 broken pages",
        whyItMatters: "Dead pages frustrate visitors, break conversion journeys, and waste crawl budget.",
        fix: "Restore missing pages, fix server errors, or add 301 redirects to the replacement URL.",
        fixPrompt: "Inspect the listed broken URLs in my app routing and either fix the underlying 4xx/5xx error or add permanent 301 redirects to the valid replacement pages.",
        howToVerify: "Re-crawl and verify every affected URL returns HTTP 200.",
      },
      brokenPages.length === 0 ? "pass" : "fail",
      brokenPages.length === 0
        ? `All ${totalPages} crawled page(s) responded without 4xx/5xx errors.`
        : `${brokenPages.length} of ${totalPages} crawled page(s) failed or returned 4xx/5xx.`,
      brokenPages.length,
      brokenPages.map(p => p.url),
      totalPages
    )
  );

  // 2. Broken internal links (source pages linking to a crawled 4xx/5xx page)
  const brokenUrlSet = new Set(brokenPages.map(p => p.url));
  const sourcesLinkingBroken: string[] = [];
  const brokenLinkDetails: string[] = [];
  for (const p of okPages) {
    const brokenTargets = p.internalLinks.filter(target => brokenUrlSet.has(target));
    if (brokenTargets.length > 0) {
      sourcesLinkingBroken.push(p.url);
      if (brokenLinkDetails.length < 5) {
        brokenLinkDetails.push(`${p.url} -> ${brokenTargets.slice(0, 2).join(", ")}`);
      }
    }
  }
  findings.push(
    makeSiteFinding(
      {
        ruleId: "site.broken_internal_links",
        category: "crawlability",
        level: "error",
        title: "Internal links pointing to broken pages",
        threshold: "0 internal links to 4xx/5xx pages",
        whyItMatters: "Clicking a dead internal link is an immediate dead end that damages visitor trust.",
        fix: "Update or remove the broken internal links on every source page.",
        fixPrompt: "Search my codebase for links pointing to broken routes listed in this report and update them to working paths or remove them.",
        howToVerify: "Re-crawl and confirm 0 pages link to 4xx/5xx URLs.",
      },
      sourcesLinkingBroken.length === 0 ? "pass" : "fail",
      sourcesLinkingBroken.length === 0
        ? "No crawled 2xx pages link to known broken internal pages."
        : `${sourcesLinkingBroken.length} page(s) contain internal links pointing to broken URLs.`,
      sourcesLinkingBroken.length,
      sourcesLinkingBroken,
      okPages.length,
      brokenLinkDetails
    )
  );

  // 3. Redirect chains (> 1 hop)
  const chainPages = pages.filter(p => p.redirectCount > 1);
  const chainDetails = chainPages.slice(0, 5).map(p => `${p.url} (${p.redirectCount} hops)`);
  findings.push(
    makeSiteFinding(
      {
        ruleId: "site.redirect_chains",
        category: "crawlability",
        level: "warning",
        title: "Multi-hop redirect chains",
        threshold: "<= 1 redirect hop per URL",
        whyItMatters: "Redirect chains add round-trip latency and slow down mobile page loads.",
        fix: "Point intermediate redirects straight to the final canonical URL.",
        fixPrompt: "Flatten multi-hop redirects in my routing/middleware/hosting config so every redirected URL reaches its final destination in a single 301 hop.",
        howToVerify: "Re-crawl and confirm redirectCount <= 1 for all URLs.",
      },
      chainPages.length === 0 ? "pass" : "warn",
      chainPages.length === 0
        ? "No multi-hop redirect chains detected."
        : `${chainPages.length} URL(s) went through more than 1 redirect hop.`,
      chainPages.length,
      chainPages.map(p => p.url),
      totalPages,
      chainDetails
    )
  );

  // 4. Internal links pointing through a redirect
  const redirectedSet = new Set(pages.filter(p => p.redirectCount >= 1).map(p => p.url));
  const redirectTargetMap = new Map(pages.filter(p => p.redirectCount >= 1).map(p => [p.url, p.finalUrl]));
  const pagesLinkingRedirects: string[] = [];
  const redirectLinkDetails: string[] = [];
  for (const p of okPages) {
    const hits = p.internalLinks.filter(target => redirectedSet.has(target));
    if (hits.length > 0) {
      pagesLinkingRedirects.push(p.url);
      if (redirectLinkDetails.length < 5) {
        const dest = redirectTargetMap.get(hits[0]) ?? "final URL";
        redirectLinkDetails.push(`${p.url} -> ${hits[0]} (redirects to ${dest})`);
      }
    }
  }
  findings.push(
    makeSiteFinding(
      {
        ruleId: "site.redirecting_internal_links",
        category: "crawlability",
        level: "notice",
        title: "Internal links pointing through redirects",
        threshold: "Link directly to final URLs",
        whyItMatters: "Direct links save an extra HTTP round-trip on every click.",
        fix: "Update internal href values to the final destination URL.",
        fixPrompt: "Update internal <Link>/<a> href targets that hit redirects so they point directly to the final canonical URL.",
        howToVerify: "Re-crawl and confirm internal links hit 200 directly.",
      },
      pagesLinkingRedirects.length === 0 ? "pass" : "warn",
      pagesLinkingRedirects.length === 0
        ? "No internal links hit redirecting URLs."
        : `${pagesLinkingRedirects.length} page(s) link to URLs that redirect${redirectLinkDetails[0] ? ` (e.g., ${redirectLinkDetails[0]})` : ""}.`,
      pagesLinkingRedirects.length,
      pagesLinkingRedirects,
      okPages.length,
      redirectLinkDetails
    )
  );

  // 5. Duplicate <title> tags (on canonical/finalUrl-deduplicated pages only)
  const titleGroups = groupByKey(uniqueOkPages, p => p.title?.trim().toLowerCase() || null);
  const dupTitleUrls: string[] = [];
  const dupTitleDetails: string[] = [];
  for (const group of titleGroups.values()) {
    if (group.length > 1) {
      dupTitleUrls.push(...group.map(p => p.url));
      const rawTitle = group[0].title?.trim().slice(0, 70) || "";
      if (rawTitle && dupTitleDetails.length < 5) {
        dupTitleDetails.push(`"${rawTitle}" (${group.length} pages)`);
      }
    }
  }
  findings.push(
    makeSiteFinding(
      {
        ruleId: "site.duplicate_titles",
        category: "on_page",
        level: "error",
        title: "Duplicate <title> tags across pages",
        threshold: "Unique <title> per canonical page",
        whyItMatters: "Duplicate titles make pages compete in search results and confuse visitors switching tabs.",
        fix: "Give each distinct page a unique, descriptive <title>.",
        fixPrompt: "Review the listed URLs sharing identical <title> tags and give each route unique metadata summarizing its specific content.",
        howToVerify: "Re-crawl and confirm 0 duplicate titles across distinct canonical pages.",
      },
      dupTitleUrls.length === 0 ? "pass" : "fail",
      dupTitleUrls.length === 0
        ? `Every distinct canonical page (${uniqueOkPages.length}) has a unique <title>.`
        : `${dupTitleUrls.length} canonical page(s) share duplicate <title> tags${dupTitleDetails[0] ? `: ${dupTitleDetails[0]}` : ""}.`,
      dupTitleUrls.length,
      dupTitleUrls,
      uniqueOkPages.length,
      dupTitleDetails
    )
  );

  // 6. Duplicate meta descriptions (on canonical/finalUrl-deduplicated pages only)
  const descGroups = groupByKey(uniqueOkPages, p => p.metaDescription?.trim().toLowerCase() || null);
  const dupDescUrls: string[] = [];
  const dupDescDetails: string[] = [];
  for (const group of descGroups.values()) {
    if (group.length > 1) {
      dupDescUrls.push(...group.map(p => p.url));
      const rawDesc = group[0].metaDescription?.trim().slice(0, 90) || "";
      if (rawDesc && dupDescDetails.length < 5) {
        dupDescDetails.push(`"${rawDesc}" (${group.length} pages)`);
      }
    }
  }
  findings.push(
    makeSiteFinding(
      {
        ruleId: "site.duplicate_descriptions",
        category: "on_page",
        level: "warning",
        title: "Duplicate meta descriptions across pages",
        threshold: "Unique meta description per canonical page",
        whyItMatters: "Repeated snippets lower search click-through clarity and hide what makes each page distinct.",
        fix: "Write a tailored 50–160 character meta description per page.",
        fixPrompt: "Replace duplicated meta descriptions on the listed pages with unique, concise descriptions specific to each route.",
        howToVerify: "Re-crawl and confirm 0 duplicate meta descriptions.",
      },
      dupDescUrls.length === 0 ? "pass" : "warn",
      dupDescUrls.length === 0
        ? "No duplicate meta descriptions detected across distinct canonical pages."
        : `${dupDescUrls.length} canonical page(s) share duplicate meta descriptions.`,
      dupDescUrls.length,
      dupDescUrls,
      uniqueOkPages.length,
      dupDescDetails
    )
  );

  // 7. Duplicate content fingerprints (on canonical/finalUrl-deduplicated pages only)
  const fpGroups = groupByKey(uniqueOkPages, p => p.contentFingerprint);
  const dupContentUrls: string[] = [];
  for (const group of fpGroups.values()) {
    if (group.length > 1) dupContentUrls.push(...group.map(p => p.url));
  }
  findings.push(
    makeSiteFinding(
      {
        ruleId: "site.duplicate_content",
        category: "on_page",
        level: "warning",
        title: "Duplicate page content detected",
        threshold: "Distinct content fingerprint per canonical URL",
        whyItMatters: "Identical pages dilute search indexing and often indicate unintended duplicate routes.",
        fix: "Consolidate duplicate routes with 301 redirects or explicit canonical tags.",
        fixPrompt: "Inspect the listed URLs with identical body content. Either differentiate them, redirect duplicates (301), or add canonical tags pointing to the primary URL.",
        howToVerify: "Re-crawl and confirm duplicate content count drops to 0.",
      },
      dupContentUrls.length === 0 ? "pass" : "warn",
      dupContentUrls.length === 0
        ? "No duplicate page bodies detected across distinct canonical pages."
        : `${dupContentUrls.length} canonical page(s) share identical normalized body content.`,
      dupContentUrls.length,
      dupContentUrls,
      uniqueOkPages.length
    )
  );

  // 8. Orphan pages (0 inbound internal links from any other crawled page)
  const orphanUrls = okPages
    .filter(p => p.source !== "seed" && p.depth > 0 && (inbound.get(p.url)?.size ?? 0) === 0)
    .map(p => p.url);
  findings.push(
    makeSiteFinding(
      {
        ruleId: "site.orphan_pages",
        category: "crawlability",
        level: "warning",
        title: "Orphan pages (no internal links pointing to them)",
        threshold: ">= 1 inbound internal link",
        whyItMatters: "Visitors and crawlers cannot easily discover pages that nothing on your site links to.",
        fix: "Link important orphan pages from navigation, related sections, or your footer; remove obsolete ones.",
        fixPrompt: "Add relevant internal links pointing to the listed orphan pages (or remove/redirect them if obsolete).",
        howToVerify: "Re-crawl and confirm every key page has at least 1 inbound internal link.",
      },
      orphanUrls.length === 0 ? "pass" : "warn",
      orphanUrls.length === 0
        ? "No orphan pages detected among crawled URLs."
        : `${orphanUrls.length} page(s) have 0 inbound internal links from other crawled pages.`,
      orphanUrls.length,
      orphanUrls,
      okPages.length
    )
  );

  // 9. Single inbound link (canonicalized, skipped on partial crawls so counts aren't misleading!)
  const canonicalByUrl = new Map<string, string>();
  for (const p of pages) {
    canonicalByUrl.set(p.url, (p.finalUrl || p.url).replace(/\/+$/, ""));
  }
  const canonicalInbound = new Map<string, Set<string>>();
  for (const p of okPages) {
    const srcCanon = canonicalByUrl.get(p.url) ?? p.url.replace(/\/+$/, "");
    for (const target of p.internalLinks) {
      const dstCanon = canonicalByUrl.get(target) ?? target.replace(/\/+$/, "");
      if (srcCanon === dstCanon) continue;
      let set = canonicalInbound.get(dstCanon);
      if (!set) { set = new Set(); canonicalInbound.set(dstCanon, set); }
      set.add(srcCanon);
    }
  }
  const singleInboundUrls = isPartialCrawl
    ? []
    : okPages
        .filter(p => {
          const c = canonicalByUrl.get(p.url) ?? p.url.replace(/\/+$/, "");
          return p.source !== "seed" && p.depth > 0 && (canonicalInbound.get(c)?.size ?? 0) === 1;
        })
        .map(p => p.url);
  findings.push(
    makeSiteFinding(
      {
        ruleId: "site.single_inbound_link",
        category: "crawlability",
        level: "notice",
        title: "Pages with only one inbound internal link",
        threshold: "Informational — strengthen key page linking",
        whyItMatters: "Key conversion or documentation pages buried behind a single link are easy for visitors to miss.",
        fix: "Add contextual links from high-traffic pages to important single-link pages.",
        fixPrompt: "Review the listed single-link pages and add helpful contextual internal links from related pages or footer navigation where relevant.",
        howToVerify: "Re-crawl and verify key pages have multiple inbound paths.",
      },
      isPartialCrawl ? "unknown" : (singleInboundUrls.length === 0 ? "pass" : "warn"),
      isPartialCrawl
        ? `Skipped on partial crawl (${pages.length} of ${totalDiscovered} discovered pages) — inbound link counts require a complete crawl.`
        : singleInboundUrls.length === 0
        ? "All non-seed pages have multiple inbound links."
        : `${singleInboundUrls.length} page(s) are linked from only 1 other crawled page.`,
      isPartialCrawl ? null : singleInboundUrls.length,
      singleInboundUrls,
      isPartialCrawl ? 0 : okPages.length
    )
  );

  // 10. Deep pages (click depth > 3)
  const deepUrls = okPages.filter(p => p.depth > 3).map(p => p.url);
  findings.push(
    makeSiteFinding(
      {
        ruleId: "site.deep_pages",
        category: "crawlability",
        level: "notice",
        title: "Pages more than 3 clicks from homepage",
        threshold: "depth <= 3",
        whyItMatters: "Pages buried deep in site navigation receive fewer visits and weaker crawl priority.",
        fix: "Surface important deep pages closer to top-level navigation or hub pages.",
        fixPrompt: "Flatten navigation for the listed deep URLs so important pages are reachable within 3 clicks from the homepage.",
        howToVerify: "Re-crawl and confirm key pages sit at depth <= 3.",
      },
      deepUrls.length === 0 ? "pass" : "warn",
      deepUrls.length === 0
        ? "All crawled pages are within 3 clicks of the homepage."
        : `${deepUrls.length} page(s) sit deeper than 3 clicks from the homepage.`,
      deepUrls.length,
      deepUrls,
      okPages.length
    )
  );

  // 11. Missing canonicals across site
  const missingCanonUrls = okPages.filter(p => !p.canonical).map(p => p.url);
  findings.push(
    makeSiteFinding(
      {
        ruleId: "site.missing_canonicals",
        category: "on_page",
        level: "notice",
        title: "Pages missing canonical link tag",
        threshold: "Self-referencing canonical on all 2xx pages",
        whyItMatters: "Missing canonicals increase the risk of duplicate query-parameter URLs being indexed separately.",
        fix: "Emit a canonical URL tag on every public page.",
        fixPrompt: adaptTextForFramework(
          "Add self-referencing canonical metadata (`alternates.canonical` in Next.js) to all public pages missing a canonical tag.",
          framework
        ),
        howToVerify: "Re-crawl and confirm all 2xx pages output a canonical link.",
      },
      missingCanonUrls.length === 0 ? "pass" : "warn",
      missingCanonUrls.length === 0
        ? "All crawled 2xx pages declare a canonical tag."
        : `${missingCanonUrls.length} of ${okPages.length} page(s) lack a canonical tag.`,
      missingCanonUrls.length,
      missingCanonUrls,
      okPages.length
    )
  );

  // 12. Broken canonical targets (unknown when 0 pages declare a canonical!)
  const pagesWithCanon = okPages.filter(p => Boolean(p.canonical));
  const brokenCanonUrls = pagesWithCanon
    .filter(p => {
      try {
        const resolved = new URL(p.canonical!, p.finalUrl).toString().replace(/\/$/, "");
        for (const [k, targetPage] of pageByUrl.entries()) {
          if (k.replace(/\/$/, "") === resolved && (targetPage.status === null || targetPage.status >= 400)) {
            return true;
          }
        }
      } catch {
        return true;
      }
      return false;
    })
    .map(p => p.url);
  findings.push(
    makeSiteFinding(
      {
        ruleId: "site.broken_canonicals",
        category: "crawlability",
        level: "error",
        title: "Canonical tag points to broken or invalid URL",
        threshold: "0 broken canonical targets",
        whyItMatters: "Pointing canonicals at a 404 or invalid URL breaks indexing for the affected page.",
        fix: "Point each canonical tag to a valid, indexable HTTP 200 URL.",
        fixPrompt: "Fix the canonical URL metadata on the listed pages so each points to a valid HTTP 200 URL.",
        howToVerify: "Re-crawl and verify every canonical target returns HTTP 200.",
      },
      pagesWithCanon.length === 0 ? "unknown" : (brokenCanonUrls.length === 0 ? "pass" : "fail"),
      pagesWithCanon.length === 0
        ? "Not applicable — no canonical tags declared on crawled pages to validate."
        : brokenCanonUrls.length === 0
        ? "No broken canonical targets found among crawled pages."
        : `${brokenCanonUrls.length} page(s) declare a broken or malformed canonical URL.`,
      pagesWithCanon.length === 0 ? null : brokenCanonUrls.length,
      brokenCanonUrls,
      pagesWithCanon.length
    )
  );

  // 13. Linked pages marked noindex
  const noindexLinkedUrls = okPages
    .filter(p => (inbound.get(p.url)?.size ?? 0) > 0 && Boolean(p.robotsMeta?.toLowerCase().includes("noindex")))
    .map(p => p.url);
  findings.push(
    makeSiteFinding(
      {
        ruleId: "site.noindex_linked_pages",
        category: "crawlability",
        level: "warning",
        title: "Internally linked pages marked noindex",
        threshold: "0 unintended noindex tags on linked pages",
        whyItMatters: "Linking prominently to pages blocked with `noindex` may accidentally keep key pages out of search.",
        fix: "Confirm whether `noindex` is intentional; remove it for public pages you want indexed.",
        fixPrompt: "Review the listed linked pages marked `noindex` and remove `noindex` on any public page that should be indexed.",
        howToVerify: "Re-crawl and check robots meta tags.",
      },
      noindexLinkedUrls.length === 0 ? "pass" : "warn",
      noindexLinkedUrls.length === 0
        ? "No internally linked 2xx pages are marked noindex."
        : `${noindexLinkedUrls.length} linked page(s) carry a noindex meta directive.`,
      noindexLinkedUrls.length,
      noindexLinkedUrls,
      okPages.length
    )
  );

  // 14. Empty anchor links (accessibility / internal linking)
  const emptyAnchorPages = okPages.filter(p => p.emptyAnchorCount > 0);
  const emptyAnchorUrls = emptyAnchorPages.map(p => p.url);
  const emptyAnchorDetails = emptyAnchorPages.slice(0, 5).map(p => {
    const sampleStr = p.emptyAnchorSamples && p.emptyAnchorSamples.length > 0
      ? ` — e.g. ${p.emptyAnchorSamples.slice(0, 2).join(", ")}`
      : "";
    return `${p.url} (${p.emptyAnchorCount} empty link(s)${sampleStr})`;
  });
  findings.push(
    makeSiteFinding(
      {
        ruleId: "site.empty_anchors",
        category: "accessibility",
        level: "warning",
        title: "Links with missing text or accessible name",
        threshold: "0 empty anchor tags",
        whyItMatters: "Links without text, aria-label, or image alt text are unreadable to screen readers and give search engines no anchor context.",
        fix: "Add descriptive anchor text, `aria-label`, or icon `alt` text to every clickable link.",
        fixPrompt: "Find `<a>` / `<Link>` elements containing only icons or empty wrappers and add descriptive `aria-label` or screen-reader text (`sr-only`).",
        howToVerify: "Re-crawl and verify emptyAnchorCount is 0.",
      },
      emptyAnchorUrls.length === 0 ? "pass" : "warn",
      emptyAnchorUrls.length === 0
        ? "All internal/external links on crawled pages have text or accessible names."
        : `${emptyAnchorUrls.length} page(s) contain link(s) with no text or accessible label.`,
      emptyAnchorUrls.length,
      emptyAnchorUrls,
      okPages.length,
      emptyAnchorDetails
    )
  );

  return findings;
}
