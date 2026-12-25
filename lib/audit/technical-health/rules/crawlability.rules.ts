// ═══════════════════════════════════════════════════════════════════════════════
// Crawlability & AI Search Rules
// ═══════════════════════════════════════════════════════════════════════════════

import { CHECK_RULE_VERSION } from "../types.ts";
import type { CheckDefinition } from "../types.ts";

export const CRAWLABILITY_RULES: CheckDefinition[] = [
  {
    ruleId: "crawl.http_status",
    ruleVersion: CHECK_RULE_VERSION,
    category: "crawlability",
    scope: "page",
    level: "error",
    title: "Page returns healthy HTTP status",
    threshold: "HTTP 200–299",
    whyItMatters: "4xx and 5xx responses stop visitors and search engines from seeing your page.",
    fix: "Fix the underlying route error, server crash, or broken link target so the page returns HTTP 200.",
    fixPrompt: "Diagnose why this route returns a non-2xx HTTP status code and fix it so visitors receive HTTP 200.",
    howToVerify: "Request the URL with curl -I and confirm HTTP 200.",
    evaluate: ({ collectors, url }) => {
      const code = collectors.headers.statusCode;
      if (!collectors.headers.available || code === null) {
        return { status: "unknown", observation: "HTTP status could not be collected.", measuredValue: null };
      }
      if (code >= 200 && code < 300) {
        return { status: "pass", observation: `HTTP ${code} OK.`, measuredValue: code, pagesEvaluated: 1, pagesAffected: 0 };
      }
      return { status: "fail", observation: `Page returned HTTP ${code}.`, measuredValue: code, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "crawl.redirect_chain",
    ruleVersion: CHECK_RULE_VERSION,
    category: "crawlability",
    scope: "page",
    level: "warning",
    title: "No unnecessary redirect chains",
    threshold: "<= 1 redirect hop",
    whyItMatters: "Multiple redirects add latency on mobile networks and dilute crawl efficiency.",
    fix: "Point links and redirects directly to the final canonical URL in a single hop.",
    fixPrompt: "Update redirect rules and canonical links so the homepage resolves in at most one redirect hop directly to the final HTTPS URL.",
    howToVerify: "Run curl -IL on the URL and confirm 0 or 1 redirect hop.",
    evaluate: ({ collectors, url }) => {
      if (!collectors.headers.available) return { status: "unknown", observation: "Redirect count unavailable.", measuredValue: null };
      const count = collectors.headers.redirectCount;
      if (count <= 1) {
        return { status: "pass", observation: `${count} redirect hop(s).`, measuredValue: count, pagesEvaluated: 1, pagesAffected: 0 };
      }
      return { status: "warn", observation: `URL went through ${count} redirects before settling.`, measuredValue: count, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "crawl.robots_txt_present",
    ruleVersion: CHECK_RULE_VERSION,
    category: "crawlability",
    scope: "site",
    level: "notice",
    title: "robots.txt file present",
    threshold: "Accessible at /robots.txt",
    whyItMatters: "robots.txt guides search engines on what to crawl and links to your XML sitemap.",
    fix: "Publish a valid /robots.txt file referencing your sitemap URL.",
    fixPrompt: "Create a /robots.txt file (or app/robots.ts in Next.js) allowing public pages, disallowing private API/admin routes, and linking to /sitemap.xml.",
    howToVerify: "Visit /robots.txt and confirm HTTP 200 with valid directives.",
    evaluate: ({ collectors }) => {
      if (!collectors.robotsSitemap.available) return { status: "unknown", observation: "robots.txt check unavailable.", measuredValue: null };
      return collectors.robotsSitemap.hasRobotsTxt
        ? { status: "pass", observation: "robots.txt is present.", measuredValue: true }
        : { status: "warn", observation: "No robots.txt file found at the site root.", measuredValue: false };
    },
  },
  {
    ruleId: "crawl.robots_not_blocking_root",
    ruleVersion: CHECK_RULE_VERSION,
    category: "crawlability",
    scope: "site",
    level: "error",
    title: "robots.txt does not block entire site",
    threshold: "No `Disallow: /` for User-agent: *",
    whyItMatters: "Blocking all crawlers in robots.txt prevents search engines from indexing your site at all.",
    fix: "Remove `Disallow: /` from the `User-agent: *` block in production robots.txt.",
    fixPrompt: "Check my robots.txt / robots.ts file and remove `Disallow: /` for `User-agent: *` in production so search engines can index public pages.",
    howToVerify: "Inspect /robots.txt and confirm public pages are allowed.",
    evaluate: ({ collectors }) => {
      if (!collectors.robotsSitemap.available) return { status: "unknown", observation: "robots.txt check unavailable.", measuredValue: null };
      if (!collectors.robotsSitemap.hasRobotsTxt) return { status: "unknown", observation: "Not applicable — no robots.txt file present.", measuredValue: null };
      return collectors.robotsSitemap.blocksRoot
        ? { status: "fail", observation: "robots.txt contains `Disallow: /` for User-agent: *.", measuredValue: true }
        : { status: "pass", observation: "robots.txt does not block the entire site.", measuredValue: false };
    },
  },
  {
    ruleId: "crawl.sitemap_present",
    ruleVersion: CHECK_RULE_VERSION,
    category: "crawlability",
    scope: "site",
    level: "warning",
    title: "XML sitemap available",
    threshold: "Valid XML sitemap reachable",
    whyItMatters: "Sitemaps help search engines discover new and updated pages reliably.",
    fix: "Generate an XML sitemap at /sitemap.xml and list it in robots.txt.",
    fixPrompt: "Add automatic XML sitemap generation (e.g., app/sitemap.ts in Next.js) including all public marketing and documentation routes, and reference it in robots.txt.",
    howToVerify: "Visit /sitemap.xml and confirm valid <urlset> or <sitemapindex> XML.",
    evaluate: ({ collectors }) => {
      if (!collectors.robotsSitemap.available) return { status: "unknown", observation: "Sitemap check unavailable.", measuredValue: null };
      if (collectors.robotsSitemap.hasSitemapXml) {
        const count = collectors.robotsSitemap.sitemapUrlCount ?? 0;
        const obs = collectors.robotsSitemap.isSitemapIndex
          ? `XML sitemap index found referencing ${count} child sitemap file(s).`
          : `XML sitemap found with ~${count} URL(s).`;
        return {
          status: "pass",
          observation: obs,
          measuredValue: count,
        };
      }
      return { status: "warn", observation: "No valid XML sitemap found.", measuredValue: 0 };
    },
  },
  {
    ruleId: "ai.crawlers_allowed",
    ruleVersion: CHECK_RULE_VERSION,
    category: "ai_search",
    scope: "site",
    level: "notice",
    title: "AI search crawler access in robots.txt",
    threshold: "Informational — review blocked AI crawlers",
    whyItMatters: "Blocking AI crawlers may reduce visibility in AI-assisted search answers (this may be intentional depending on your policy).",
    fix: "Review blocked AI user-agents in robots.txt and decide which should be allowed.",
    fixPrompt: "Review the AI crawler rules in my robots.txt and confirm whether GPTBot, ClaudeBot, PerplexityBot, and Google-Extended should be allowed or blocked.",
    howToVerify: "Inspect /robots.txt directives for AI user-agents.",
    evaluate: ({ collectors }) => {
      if (!collectors.robotsSitemap.available) return { status: "unknown", observation: "robots.txt unavailable.", measuredValue: null };
      const blocked = collectors.robotsSitemap.blockedAiCrawlers;
      if (blocked.length === 0) {
        return { status: "pass", observation: "No major AI crawlers explicitly blocked via `Disallow: /`.", measuredValue: 0 };
      }
      return { status: "warn", observation: `AI crawlers blocked in robots.txt: ${blocked.join(", ")}.`, measuredValue: blocked.length };
    },
  },
  {
    ruleId: "ai.llms_txt",
    ruleVersion: CHECK_RULE_VERSION,
    category: "ai_search",
    scope: "site",
    level: "notice",
    title: "llms.txt presence (informational)",
    threshold: "Optional /llms.txt file",
    whyItMatters: "An optional /llms.txt file gives AI tools a concise map of your product docs and key pages.",
    fix: "Optionally add a short markdown /llms.txt summarizing your site and key URLs.",
    fixPrompt: "Create a concise public/llms.txt file summarizing what my product does and linking to the homepage, pricing, docs, and key guides.",
    howToVerify: "Open /llms.txt and confirm HTTP 200.",
    evaluate: ({ collectors }) => {
      if (!collectors.robotsSitemap.available) return { status: "unknown", observation: "llms.txt check unavailable.", measuredValue: null };
      return collectors.robotsSitemap.hasLlmsTxt
        ? { status: "pass", observation: "/llms.txt is present.", measuredValue: true }
        : { status: "warn", observation: "No /llms.txt found (optional informational signal).", measuredValue: false };
    },
  },
];
