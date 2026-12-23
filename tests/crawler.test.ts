import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  crawlWebsite,
  normalizeCrawlUrl,
  isSameCrawlHost,
  isParameterTrap,
  RobotsMatcher,
  computeContentFingerprint,
} from "../lib/audit/crawler/index.ts";
import type { CrawlFetchResponse } from "../lib/audit/crawler/types.ts";

function htmlResp(url: string, html: string, status = 200): CrawlFetchResponse {
  return {
    finalUrl: url,
    status,
    contentType: "text/html; charset=utf-8",
    body: html,
    redirectCount: 0,
    redirectChain: [],
    ttfbMs: 25,
    htmlSizeBytes: Buffer.byteLength(html, "utf8"),
  };
}

describe("crawler url-normalizer & trap guards", () => {
  it("normalizes fragments, tracking params, trailing slashes, and drops assets/non-http", () => {
    assert.equal(
      normalizeCrawlUrl("/pricing/?utm_source=x&b=2&a=1&fbclid=abc#tier", "https://example.com/home"),
      "https://example.com/pricing?a=1&b=2"
    );
    assert.equal(normalizeCrawlUrl("/logo.png", "https://example.com"), null);
    assert.equal(normalizeCrawlUrl("mailto:hi@example.com", "https://example.com"), null);
    assert.equal(normalizeCrawlUrl("javascript:void(0)", "https://example.com"), null);
    assert.equal(normalizeCrawlUrl("/", "https://example.com:443/"), "https://example.com/");
  });

  it("scopes hosts accurately", () => {
    assert.equal(isSameCrawlHost("https://www.example.com/a", "example.com"), true);
    assert.equal(isSameCrawlHost("https://blog.example.com/a", "example.com", false), false);
    assert.equal(isSameCrawlHost("https://blog.example.com/a", "example.com", true), true);
    assert.equal(isSameCrawlHost("https://evil.com/", "example.com", true), false);
  });

  it("blocks parameter traps and repeating paths", () => {
    assert.equal(isParameterTrap("https://example.com/shop?a=1&b=2&c=3&d=4&e=5"), true);
    assert.equal(isParameterTrap("https://example.com/a/b/a/b/a/b"), true);
    assert.equal(isParameterTrap("https://example.com/blog?page=12"), true);
    assert.equal(isParameterTrap("https://example.com/pricing?plan=pro"), false);
  });

  it("produces deterministic content fingerprints", () => {
    const a = computeContentFingerprint("Hello   world this is a deterministic body text sample for hashing!");
    const b = computeContentFingerprint("hello world this is a deterministic body text sample for hashing!");
    assert.ok(a && a.length === 16);
    assert.equal(a, b);
    assert.equal(computeContentFingerprint("tiny"), null);
  });
});

describe("RobotsMatcher", () => {
  it("applies specific agent rules, wildcards, and longest-match Allow precedence", () => {
    const matcher = new RobotsMatcher(`
      User-agent: *
      Disallow: /admin
      Allow: /admin/public
      Disallow: /private/*

      User-agent: SiteCheckBot
      Disallow: /secret
      Allow: /admin
    `);

    assert.equal(matcher.isAllowed("https://example.com/secret", "SiteCheckBot/1.0"), false);
    assert.equal(matcher.isAllowed("https://example.com/admin", "SiteCheckBot/1.0"), true);
    assert.equal(matcher.isAllowed("https://example.com/admin/panel", "OtherBot"), false);
    assert.equal(matcher.isAllowed("https://example.com/admin/public", "OtherBot"), true);
    assert.equal(matcher.isAllowed("https://example.com/private/file", "OtherBot"), false);
  });
});

describe("crawlWebsite", () => {
  it("crawls multi-page site prioritizing nav links, respecting robots, SSRF, caps, and surviving failed pages", async () => {
    const site: Record<string, CrawlFetchResponse> = {
      "https://demo.example/": htmlResp(
        "https://demo.example/",
        `<html><head><title>Home</title><meta name="viewport" content="width=device-width"></head><body>
          <nav><a href="/pricing">Pricing</a><a href="/admin">Admin</a></nav>
          <a href="/broken">Broken</a>
          <a href="/trap?a=1&b=2&c=3&d=4&e=5">Trap</a>
          <a href="http://127.0.0.1/internal">SSRF</a>
          <a href="https://external.example/out">External</a>
          <a href="/deep-1">Deep</a>
          <p>Welcome to Demo SaaS with enough body content to be meaningful for fingerprinting and checks.</p>
        </body></html>`
      ),
      "https://demo.example/pricing": htmlResp(
        "https://demo.example/pricing",
        `<html><head><title>Pricing</title></head><body><h1>Pricing</h1><a href="/">Home</a><p>Simple transparent pricing tiers.</p></body></html>`
      ),
      "https://demo.example/broken": htmlResp(
        "https://demo.example/broken",
        `<html><head><title>Error</title></head><body>Server error</body></html>`,
        500
      ),
      "https://demo.example/deep-1": htmlResp(
        "https://demo.example/deep-1",
        `<html><head><title>Deep 1</title></head><body><a href="/deep-2">Deep 2</a></body></html>`
      ),
      "https://demo.example/deep-2": htmlResp(
        "https://demo.example/deep-2",
        `<html><head><title>Deep 2</title></head><body><p>Should not exceed maxDepth=1</p></body></html>`
      ),
      "https://demo.example/admin": htmlResp(
        "https://demo.example/admin",
        `<html><head><title>Admin</title></head><body>Blocked by robots.txt</body></html>`
      ),
    };

    const progressEvents: number[] = [];
    const result = await crawlWebsite(
      "https://demo.example/",
      { maxPages: 10, maxDepth: 1, delayMs: 0, respectRobots: true },
      {
        robotsTxt: "User-agent: *\nDisallow: /admin\n",
        assertSafeFn: async (u) => {
          if (u.includes("127.0.0.1")) throw new Error("blocked private IP");
        },
        fetchFn: async (url) => {
          const resp = site[url];
          if (!resp) throw new Error(`404 ${url}`);
          return resp;
        },
        onProgress: (ev) => {
          progressEvents.push(ev.crawled);
        },
      }
    );

    const crawledUrls = result.pages.map(p => p.url);
    assert.equal(crawledUrls[0], "https://demo.example/");
    // Nav link /pricing must be prioritized ahead of body links /broken and /deep-1
    assert.equal(crawledUrls[1], "https://demo.example/pricing");
    assert.ok(crawledUrls.includes("https://demo.example/broken"));
    assert.ok(!crawledUrls.includes("https://demo.example/admin"));
    assert.ok(!crawledUrls.includes("https://demo.example/deep-2"));
    assert.equal(result.blockedByRobots, 1);
    assert.equal(result.pagesFailed, 1);
    assert.ok(progressEvents.length === result.pagesCrawled);
  });

  it("uses renderJsFn only for JS-shell pages and respects maxJsRenders cap", async () => {
    let renderedCount = 0;
    const spaShell = `<html><head><script type="module" src="/assets/index.js"></script></head><body><div id="root"></div></body></html>`;
    const renderedHtml = `<html><head><title>Rendered SPA</title></head><body><h1>Real App Heading</h1><p>Full rendered content loaded via browser fallback.</p></body></html>`;

    const result = await crawlWebsite(
      "https://spa.example/",
      { maxPages: 2, maxJsRenders: 1, delayMs: 0, respectRobots: false },
      {
        assertSafeFn: async () => {},
        fetchFn: async (url) =>
          htmlResp(url, url.endsWith("/second") ? spaShell : spaShell.replace("</div>", `<a href="/second"></a></div>`)),
        renderJsFn: async () => {
          renderedCount++;
          return { html: renderedHtml, status: 200 };
        },
      }
    );

    assert.equal(renderedCount, 1);
    assert.equal(result.jsRendersUsed, 1);
    assert.equal(result.pages[0].renderedWithBrowser, true);
    assert.equal(result.pages[0].title, "Rendered SPA");
  });
});
