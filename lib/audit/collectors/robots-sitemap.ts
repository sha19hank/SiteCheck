// ═══════════════════════════════════════════════════════════════════════════════
// robots.txt, sitemap.xml & llms.txt Collector
// ═══════════════════════════════════════════════════════════════════════════════

import { safeFetch } from "../../security/url-guard.ts";
import type { RobotsSitemapResult } from "./types.ts";

const AI_CRAWLERS = [
  "gptbot",
  "chatgpt-user",
  "oai-searchbot",
  "claudebot",
  "anthropic-ai",
  "perplexitybot",
  "google-extended",
  "ccbot",
];

export function parseRobotsTxt(content: string): {
  blocksRoot: boolean;
  blockedAiCrawlers: string[];
  sitemapUrls: string[];
} {
  const lines = content.split(/\r?\n/);
  let currentAgents: string[] = [];
  let inRules = false;
  let blocksRoot = false;
  const blockedAi = new Set<string>();
  const sitemapUrls: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;

    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;

    const directive = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (directive === "sitemap" && value) {
      sitemapUrls.push(value);
      continue;
    }

    if (directive === "user-agent") {
      if (inRules) {
        currentAgents = [];
        inRules = false;
      }
      currentAgents.push(value.toLowerCase());
      continue;
    }

    if (directive === "disallow") {
      inRules = true;
      if (value === "/") {
        for (const agent of currentAgents) {
          if (agent === "*") blocksRoot = true;
          if (AI_CRAWLERS.includes(agent)) blockedAi.add(agent);
        }
      }
    } else if (directive === "allow") {
      inRules = true;
    }
  }

  return {
    blocksRoot,
    blockedAiCrawlers: Array.from(blockedAi),
    sitemapUrls: Array.from(new Set(sitemapUrls)),
  };
}

export async function collectRobotsSitemap(siteUrl: string): Promise<RobotsSitemapResult> {
  let origin: string;
  try {
    origin = new URL(siteUrl).origin;
  } catch (err) {
    return {
      available: false,
      error: err instanceof Error ? err.message : "Invalid site URL",
      hasRobotsTxt: false,
      blocksRoot: false,
      blockedAiCrawlers: [],
      sitemapUrls: [],
      hasSitemapXml: false,
      sitemapUrlCount: null,
      hasLlmsTxt: false,
    };
  }

  let hasRobotsTxt = false;
  let blocksRoot = false;
  let blockedAiCrawlers: string[] = [];
  let sitemapUrls: string[] = [];

  try {
    const res = await safeFetch(`${origin}/robots.txt`, {
      timeoutMs: 6000,
      maxRedirects: 3,
      maxBytes: 256 * 1024,
    });
    if (res.status >= 200 && res.status < 300 && res.body.trim().length > 0) {
      hasRobotsTxt = true;
      const parsed = parseRobotsTxt(res.body);
      blocksRoot = parsed.blocksRoot;
      blockedAiCrawlers = parsed.blockedAiCrawlers;
      sitemapUrls = parsed.sitemapUrls;
    }
  } catch {
    // Non-fatal
  }

  let hasSitemapXml = false;
  let sitemapUrlCount: number | null = null;
  let isSitemapIndex = false;
  const candidateSitemap = sitemapUrls[0] || `${origin}/sitemap.xml`;

  try {
    const res = await safeFetch(candidateSitemap, {
      timeoutMs: 7000,
      maxRedirects: 3,
      maxBytes: 1024 * 1024,
    });
    if (res.status >= 200 && res.status < 300 && /<(urlset|sitemapindex)\b/i.test(res.body)) {
      hasSitemapXml = true;
      isSitemapIndex = /<sitemapindex\b/i.test(res.body);
      const matches = res.body.match(/<loc>/gi);
      sitemapUrlCount = matches ? matches.length : 0;
    }
  } catch {
    // Non-fatal
  }

  let hasLlmsTxt = false;
  try {
    const res = await safeFetch(`${origin}/llms.txt`, {
      timeoutMs: 5000,
      maxRedirects: 2,
      maxBytes: 64 * 1024,
    });
    if (res.status >= 200 && res.status < 300 && res.body.trim().length > 20) {
      hasLlmsTxt = true;
    }
  } catch {
    // Non-fatal
  }

  return {
    available: true,
    hasRobotsTxt,
    blocksRoot,
    blockedAiCrawlers,
    sitemapUrls,
    hasSitemapXml,
    sitemapUrlCount,
    isSitemapIndex,
    hasLlmsTxt,
  };
}
