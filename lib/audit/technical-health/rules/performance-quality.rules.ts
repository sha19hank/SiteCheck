// ═══════════════════════════════════════════════════════════════════════════════
// Performance, Lighthouse Quality & Email Trust Rules
// ═══════════════════════════════════════════════════════════════════════════════

import { CHECK_RULE_VERSION } from "../types.ts";
import type { CheckDefinition } from "../types.ts";
import { isSharedHostingSubdomain } from "../../collectors/exposure-scan.ts";

export const PERFORMANCE_QUALITY_RULES: CheckDefinition[] = [
  {
    ruleId: "perf.ttfb",
    ruleVersion: CHECK_RULE_VERSION,
    category: "performance",
    scope: "page",
    level: "warning",
    title: "Server response time (TTFB)",
    threshold: "<= 800 ms",
    whyItMatters: "Slow server responses delay everything that follows on both mobile and desktop.",
    fix: "Add CDN edge caching, optimize database queries, or reduce serverless cold-start work.",
    fixPrompt: "Profile the server render path for this route and reduce TTFB below 800ms via caching, static generation, or faster DB queries.",
    howToVerify: "Re-scan and confirm TTFB <= 800ms.",
    evaluate: ({ collectors, url }) => {
      const ttfb = collectors.headers.ttfbMs;
      if (!collectors.headers.available || ttfb === null) return { status: "unknown", observation: "TTFB not measured.", measuredValue: null };
      const hops = collectors.headers.redirectCount;
      const totalWithRedirects = collectors.headers.initialHopTtfbMs;
      const hopNote = hops > 0 && totalWithRedirects && totalWithRedirects > ttfb
        ? ` (${totalWithRedirects} ms total incl. ${hops} redirect hop(s))`
        : "";
      if (ttfb <= 800) return { status: "pass", observation: `Final-hop TTFB measured at ${ttfb} ms${hopNote}.`, measuredValue: ttfb, pagesEvaluated: 1, pagesAffected: 0 };
      return { status: "warn", observation: `Final-hop TTFB measured at ${ttfb} ms${hopNote} (target <= 800 ms).`, measuredValue: ttfb, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "perf.html_size",
    ruleVersion: CHECK_RULE_VERSION,
    category: "performance",
    scope: "page",
    level: "warning",
    title: "HTML payload size",
    threshold: "<= 250 KB uncompressed",
    whyItMatters: "Oversized HTML documents slow down download and parsing on mobile devices.",
    fix: "Remove inline base64 assets, bloated serialized state, or unnecessary server payloads.",
    fixPrompt: "Inspect the rendered HTML payload size and move large inline JSON/SVG/base64 data out of the initial HTML document.",
    howToVerify: "Confirm HTML document size is <= 250 KB.",
    evaluate: ({ collectors, url }) => {
      if (!collectors.headers.available) return { status: "unknown", observation: "HTML size unavailable.", measuredValue: null };
      const kb = Math.round(collectors.headers.htmlSizeBytes / 1024);
      return kb <= 250
        ? { status: "pass", observation: `HTML size is ${kb} KB.`, measuredValue: kb, pagesEvaluated: 1, pagesAffected: 0 }
        : { status: "warn", observation: `HTML document is ${kb} KB (recommended <= 250 KB).`, measuredValue: kb, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "perf.compression",
    ruleVersion: CHECK_RULE_VERSION,
    category: "performance",
    scope: "page",
    level: "warning",
    title: "HTTP text compression enabled",
    threshold: "gzip, br, or zstd",
    whyItMatters: "Compression typically cuts HTML, CSS, and JS transfer sizes by 60–80%.",
    fix: "Enable Brotli (`br`) or `gzip` compression at your host/CDN.",
    fixPrompt: "Enable Brotli or gzip compression for text responses in my hosting/server configuration.",
    howToVerify: "Check response header `content-encoding`.",
    evaluate: ({ collectors, url }) => {
      if (!collectors.headers.available) return { status: "unknown", observation: "Headers unavailable.", measuredValue: null };
      const enc = collectors.headers.contentEncoding?.toLowerCase() || "";
      if (/(br|gzip|zstd|deflate)/.test(enc)) {
        return { status: "pass", observation: `Compression active: ${enc}.`, measuredValue: enc, pagesEvaluated: 1, pagesAffected: 0 };
      }
      return { status: "warn", observation: "No Content-Encoding compression header detected.", measuredValue: null, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "perf.cache_control",
    ruleVersion: CHECK_RULE_VERSION,
    category: "performance",
    scope: "page",
    level: "notice",
    title: "Cache-Control header configured",
    threshold: "Header present",
    whyItMatters: "Explicit caching directives help CDNs and browsers serve repeat visits faster.",
    fix: "Set appropriate `Cache-Control` headers for static pages and hashed assets.",
    fixPrompt: "Configure explicit `Cache-Control` headers for static marketing pages and immutable hashed assets.",
    howToVerify: "Inspect response header `cache-control`.",
    evaluate: ({ collectors }) => {
      if (!collectors.headers.available) return { status: "unknown", observation: "Headers unavailable.", measuredValue: null };
      return collectors.headers.cacheControl
        ? { status: "pass", observation: `Cache-Control: ${collectors.headers.cacheControl}`, measuredValue: collectors.headers.cacheControl }
        : { status: "warn", observation: "No Cache-Control header present.", measuredValue: null };
    },
  },
  {
    ruleId: "psi.mobile_performance",
    ruleVersion: CHECK_RULE_VERSION,
    category: "performance",
    scope: "page",
    level: "warning",
    title: "Lighthouse Mobile Performance score",
    threshold: ">= 75 / 100 (Good >= 90)",
    whyItMatters: "Mobile visitors make up the majority of traffic; slow mobile pages lose users before content appears.",
    fix: "Address top Lighthouse opportunities (hero image optimization, unused JS, render-blocking CSS).",
    fixPrompt: "Optimize this page for mobile Lighthouse performance focusing on LCP, unused JavaScript, and render-blocking resources.",
    howToVerify: "Re-run PageSpeed Insights mobile check and verify score >= 75.",
    evaluate: ({ psi, url }) => {
      const score = psi?.mobile.performanceScore;
      if (!psi?.mobile.available || score === null || score === undefined) {
        return { status: "unknown", observation: psi?.mobile.error || "PSI mobile performance not measured.", measuredValue: null };
      }
      if (score >= 75) return { status: "pass", observation: `Lighthouse mobile performance: ${score}/100.`, measuredValue: score, pagesEvaluated: 1, pagesAffected: 0 };
      const oppDetails = (psi.mobile.topOpportunities ?? [])
        .slice(0, 5)
        .map(o => (o.displayValue ? `${o.title} (${o.displayValue})` : o.title));
      return {
        status: score < 50 ? "fail" : "warn",
        observation: `Lighthouse mobile performance: ${score}/100 (target >= 75).`,
        measuredValue: score,
        affectedUrls: [url],
        promptDetails: oppDetails,
        pagesEvaluated: 1,
        pagesAffected: 1,
      };
    },
  },
  {
    ruleId: "psi.mobile_lcp",
    ruleVersion: CHECK_RULE_VERSION,
    category: "performance",
    scope: "page",
    level: "warning",
    title: "Mobile Largest Contentful Paint (LCP)",
    threshold: "<= 2.5s",
    whyItMatters: "LCP measures how fast the main visible hero element renders.",
    fix: "Preload the hero image, compress to WebP/AVIF, and reduce render-blocking resources.",
    fixPrompt: "Improve mobile LCP to <= 2.5s by preloading the hero element, using optimized image formats, and deferring non-critical JS/CSS.",
    howToVerify: "Re-run PageSpeed Insights and verify LCP <= 2.5s.",
    evaluate: ({ psi, url }) => {
      const lcp = psi?.mobile.lcpSeconds;
      if (!psi?.mobile.available || lcp === null || lcp === undefined) {
        return { status: "unknown", observation: "Mobile LCP not measured.", measuredValue: null };
      }
      if (lcp <= 2.5) return { status: "pass", observation: `Mobile LCP: ${lcp}s.`, measuredValue: lcp, pagesEvaluated: 1, pagesAffected: 0 };
      return { status: lcp > 4.0 ? "fail" : "warn", observation: `Mobile LCP: ${lcp}s (target <= 2.5s).`, measuredValue: lcp, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "psi.mobile_cls",
    ruleVersion: CHECK_RULE_VERSION,
    category: "performance",
    scope: "page",
    level: "warning",
    title: "Mobile Cumulative Layout Shift (CLS)",
    threshold: "<= 0.10",
    whyItMatters: "Shifting layouts frustrate visitors and cause accidental mis-clicks.",
    fix: "Set explicit width/height or aspect-ratio on images, embeds, and webfont fallbacks.",
    fixPrompt: "Eliminate layout shifts (CLS <= 0.1) by reserving explicit dimensions/aspect-ratios for images, banners, and dynamically loaded elements.",
    howToVerify: "Re-run PageSpeed Insights and verify CLS <= 0.10.",
    evaluate: ({ psi, url }) => {
      const cls = psi?.mobile.cls;
      if (!psi?.mobile.available || cls === null || cls === undefined) {
        return { status: "unknown", observation: "Mobile CLS not measured.", measuredValue: null };
      }
      if (cls <= 0.1) return { status: "pass", observation: `Mobile CLS: ${cls}.`, measuredValue: cls, pagesEvaluated: 1, pagesAffected: 0 };
      return { status: cls > 0.25 ? "fail" : "warn", observation: `Mobile CLS: ${cls} (target <= 0.10).`, measuredValue: cls, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "psi.mobile_tbt",
    ruleVersion: CHECK_RULE_VERSION,
    category: "performance",
    scope: "page",
    level: "warning",
    title: "Mobile Total Blocking Time (TBT)",
    threshold: "<= 200 ms",
    whyItMatters: "High TBT indicates heavy JavaScript blocking taps and scrolls.",
    fix: "Code-split heavy bundles, remove unused packages, and defer third-party scripts.",
    fixPrompt: "Reduce Total Blocking Time below 200ms by lazy-loading non-critical components and trimming heavy client-side JavaScript.",
    howToVerify: "Re-run PageSpeed Insights and verify TBT <= 200 ms.",
    evaluate: ({ psi, url }) => {
      const tbt = psi?.mobile.tbtMs;
      if (!psi?.mobile.available || tbt === null || tbt === undefined) {
        return { status: "unknown", observation: "Mobile TBT not measured.", measuredValue: null };
      }
      if (tbt <= 200) return { status: "pass", observation: `Mobile TBT: ${Math.round(tbt)} ms.`, measuredValue: Math.round(tbt), pagesEvaluated: 1, pagesAffected: 0 };
      return { status: tbt > 600 ? "fail" : "warn", observation: `Mobile TBT: ${Math.round(tbt)} ms (target <= 200 ms).`, measuredValue: Math.round(tbt), affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "psi.accessibility",
    ruleVersion: CHECK_RULE_VERSION,
    category: "accessibility",
    scope: "page",
    level: "warning",
    title: "Lighthouse Accessibility score",
    threshold: ">= 90 / 100",
    whyItMatters: "Accessibility barriers exclude real users and often hurt contrast, form usability, and SEO.",
    fix: "Resolve Lighthouse contrast, missing label, button name, and ARIA issues.",
    fixPrompt: "Audit and fix Lighthouse accessibility failures on this page: color contrast, form labels, accessible button/link names, and landmark structure.",
    howToVerify: "Re-run Lighthouse Accessibility and verify score >= 90.",
    evaluate: ({ psi, url }) => {
      const score = psi?.mobile.accessibilityScore;
      if (!psi?.mobile.available || score === null || score === undefined) {
        return { status: "unknown", observation: "Lighthouse Accessibility not measured.", measuredValue: null };
      }
      return score >= 90
        ? { status: "pass", observation: `Lighthouse Accessibility: ${score}/100.`, measuredValue: score, pagesEvaluated: 1, pagesAffected: 0 }
        : { status: "warn", observation: `Lighthouse Accessibility: ${score}/100 (target >= 90).`, measuredValue: score, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "psi.seo",
    ruleVersion: CHECK_RULE_VERSION,
    category: "seo",
    scope: "page",
    level: "warning",
    title: "Lighthouse SEO score",
    threshold: ">= 90 / 100",
    whyItMatters: "Reflects core crawlability and metadata hygiene checks verified by Lighthouse.",
    fix: "Fix the failing Lighthouse SEO audits (links, metadata, robots, legibility).",
    fixPrompt: "Fix all failing Lighthouse SEO audits for this page (meta tags, crawlable links, descriptive anchor text, tap targets).",
    howToVerify: "Re-run Lighthouse SEO and verify score >= 90.",
    evaluate: ({ psi, url }) => {
      const score = psi?.mobile.seoScore;
      if (!psi?.mobile.available || score === null || score === undefined) {
        return { status: "unknown", observation: "Lighthouse SEO not measured.", measuredValue: null };
      }
      return score >= 90
        ? { status: "pass", observation: `Lighthouse SEO: ${score}/100.`, measuredValue: score, pagesEvaluated: 1, pagesAffected: 0 }
        : { status: "warn", observation: `Lighthouse SEO: ${score}/100 (target >= 90).`, measuredValue: score, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "psi.best_practices",
    ruleVersion: CHECK_RULE_VERSION,
    category: "best_practices",
    scope: "page",
    level: "warning",
    title: "Lighthouse Best Practices score",
    threshold: ">= 90 / 100",
    whyItMatters: "Flags runtime console errors, deprecated APIs, and image aspect issues.",
    fix: "Resolve browser console errors and remove deprecated API usage flagged by Lighthouse.",
    fixPrompt: "Fix Lighthouse Best Practices issues on this page including console errors, deprecated APIs, and broken image aspect ratios.",
    howToVerify: "Re-run Lighthouse Best Practices and verify score >= 90.",
    evaluate: ({ psi, url }) => {
      const score = psi?.mobile.bestPracticesScore;
      if (!psi?.mobile.available || score === null || score === undefined) {
        return { status: "unknown", observation: "Lighthouse Best Practices not measured.", measuredValue: null };
      }
      return score >= 90
        ? { status: "pass", observation: `Lighthouse Best Practices: ${score}/100.`, measuredValue: score, pagesEvaluated: 1, pagesAffected: 0 }
        : { status: "warn", observation: `Lighthouse Best Practices: ${score}/100 (target >= 90).`, measuredValue: score, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "psi.console_errors",
    ruleVersion: CHECK_RULE_VERSION,
    category: "best_practices",
    scope: "page",
    level: "warning",
    title: "No runtime browser console errors",
    threshold: "0 console errors",
    whyItMatters: "Runtime JavaScript errors often break buttons, forms, analytics, or hydration silently.",
    fix: "Inspect console errors in DevTools and fix uncaught exceptions or failed network assets.",
    fixPrompt: "Check for uncaught runtime errors, hydration mismatches, or 404 assets logged in the browser console on initial page load and fix them.",
    howToVerify: "Load the page in DevTools and verify 0 console errors.",
    evaluate: ({ psi, url }) => {
      const count = psi?.mobile.consoleErrorsCount;
      if (!psi?.mobile.available || count === null || count === undefined) {
        return { status: "unknown", observation: "Console error count not measured.", measuredValue: null };
      }
      if (count === 0) {
        return { status: "pass", observation: "0 console errors recorded by Lighthouse.", measuredValue: 0, pagesEvaluated: 1, pagesAffected: 0 };
      }
      const samples = psi.mobile.consoleErrorSamples ?? [];
      return {
        status: "warn",
        observation: `${count} console error(s) recorded by Lighthouse${samples[0] ? `: "${samples[0]}"` : ""}.`,
        measuredValue: count,
        affectedUrls: [url],
        promptDetails: samples.slice(0, 3),
        pagesEvaluated: 1,
        pagesAffected: 1,
      };
    },
  },
  {
    ruleId: "email.spf",
    ruleVersion: CHECK_RULE_VERSION,
    category: "email_trust",
    scope: "site",
    level: "warning",
    title: "DNS SPF record present",
    threshold: "`v=spf1` TXT record on domain",
    whyItMatters: "Without SPF, transactional emails from your domain are more likely to land in spam or be spoofed.",
    fix: "Add a TXT record starting with `v=spf1` authorizing your email provider.",
    fixPrompt: "Draft the exact DNS TXT SPF record (`v=spf1 ... ~all`) for my email provider (e.g., Resend / Google Workspace).",
    howToVerify: "Run `nslookup -type=TXT yourdomain.com` and verify `v=spf1`.",
    evaluate: ({ collectors, domain }) => {
      if (isSharedHostingSubdomain(domain)) {
        return { status: "unknown", observation: `Not applicable on shared hosting subdomain (${domain}) — you do not control root DNS records.`, measuredValue: null };
      }
      if (!collectors.dnsEmail.available) return { status: "unknown", observation: "DNS TXT lookup unavailable.", measuredValue: null };
      return collectors.dnsEmail.hasSpf
        ? { status: "pass", observation: `SPF record found: ${collectors.dnsEmail.spfRecord}`, measuredValue: true }
        : { status: "warn", observation: "No SPF (v=spf1) TXT record found on domain.", measuredValue: false };
    },
  },
  {
    ruleId: "email.dmarc",
    ruleVersion: CHECK_RULE_VERSION,
    category: "email_trust",
    scope: "site",
    level: "notice",
    title: "DNS DMARC record present",
    threshold: "`v=DMARC1` TXT record on `_dmarc.<domain>`",
    whyItMatters: "DMARC tells receiving mail servers how to handle spoofed emails claiming to come from your domain.",
    fix: "Add a `_dmarc` TXT record starting with `v=DMARC1; p=none; rua=mailto:dmarc@yourdomain.com`.",
    fixPrompt: "Draft the exact `_dmarc` DNS TXT record to enable DMARC monitoring safely without blocking legitimate emails.",
    howToVerify: "Run `nslookup -type=TXT _dmarc.yourdomain.com` and verify `v=DMARC1`.",
    evaluate: ({ collectors, domain }) => {
      if (isSharedHostingSubdomain(domain)) {
        return { status: "unknown", observation: `Not applicable on shared hosting subdomain (${domain}) — you do not control root DNS records.`, measuredValue: null };
      }
      if (!collectors.dnsEmail.available) return { status: "unknown", observation: "DNS DMARC lookup unavailable.", measuredValue: null };
      return collectors.dnsEmail.hasDmarc
        ? { status: "pass", observation: `DMARC record found: ${collectors.dnsEmail.dmarcRecord}`, measuredValue: true }
        : { status: "warn", observation: "No DMARC (v=DMARC1) record found at _dmarc subdomain.", measuredValue: false };
    },
  },
];
