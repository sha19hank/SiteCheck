// ═══════════════════════════════════════════════════════════════════════════════
// On-Page SEO & Accessibility Basics Rules
// ═══════════════════════════════════════════════════════════════════════════════

import { CHECK_RULE_VERSION } from "../types.ts";
import type { CheckDefinition } from "../types.ts";

export const ON_PAGE_RULES: CheckDefinition[] = [
  {
    ruleId: "onpage.title_present",
    ruleVersion: CHECK_RULE_VERSION,
    category: "on_page",
    scope: "page",
    level: "error",
    title: "Page has a <title> tag",
    threshold: "Non-empty <title>",
    whyItMatters: "The title tag appears in browser tabs, search results, and shared links.",
    fix: "Add a descriptive, unique <title> explaining what the page offers.",
    fixPrompt: "Add a clear, unique <title> metadata tag to this page summarizing the product/offer in under 60 characters.",
    howToVerify: "View page source and confirm a non-empty <title> element exists.",
    evaluate: ({ collectors, url }) => {
      const meta = collectors.pageMeta;
      if (!meta) return { status: "unknown", observation: "HTML metadata unavailable.", measuredValue: null };
      return meta.title
        ? { status: "pass", observation: `Title present: "${meta.title}"`, measuredValue: meta.title, pagesEvaluated: 1, pagesAffected: 0 }
        : { status: "fail", observation: "Page is missing a <title> tag.", measuredValue: null, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "onpage.title_length",
    ruleVersion: CHECK_RULE_VERSION,
    category: "on_page",
    scope: "page",
    level: "warning",
    title: "Title length fits search snippets",
    threshold: "15–65 characters",
    whyItMatters: "Very short titles waste context; overly long titles get truncated in search results.",
    fix: "Keep <title> between 15 and 65 characters with the main value prop first.",
    fixPrompt: "Adjust this page's <title> tag so it is between 15 and 65 characters and clearly describes what the page offers.",
    howToVerify: "Confirm title character count is 15–65.",
    evaluate: ({ collectors, url }) => {
      const title = collectors.pageMeta?.title;
      if (!collectors.pageMeta || !title) return { status: "unknown", observation: "Title not available for length check.", measuredValue: null };
      const len = title.length;
      if (len >= 15 && len <= 65) {
        return { status: "pass", observation: `Title length is ${len} characters.`, measuredValue: len, pagesEvaluated: 1, pagesAffected: 0 };
      }
      return { status: "warn", observation: `Title length is ${len} characters (recommended 15–65).`, measuredValue: len, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "onpage.meta_description",
    ruleVersion: CHECK_RULE_VERSION,
    category: "on_page",
    scope: "page",
    level: "warning",
    title: "Meta description present",
    threshold: "50–160 characters",
    whyItMatters: "Meta descriptions help search engines and social previews summarize why a visitor should click.",
    fix: "Write a concise 50–160 character meta description describing who the page helps and what they get.",
    fixPrompt: "Add a <meta name=\"description\"> tag between 50 and 160 characters clearly summarizing the page's value proposition.",
    howToVerify: "Inspect page head metadata and verify description length.",
    evaluate: ({ collectors, url }) => {
      const meta = collectors.pageMeta;
      if (!meta) return { status: "unknown", observation: "HTML metadata unavailable.", measuredValue: null };
      const len = meta.metaDescription?.length ?? 0;
      if (len >= 50 && len <= 160) {
        return { status: "pass", observation: `Meta description present (${len} chars).`, measuredValue: len, pagesEvaluated: 1, pagesAffected: 0 };
      }
      if (len === 0) {
        return { status: "warn", observation: "Meta description is missing.", measuredValue: 0, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
      }
      return { status: "warn", observation: `Meta description length is ${len} chars (recommended 50–160).`, measuredValue: len, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "onpage.h1_present",
    ruleVersion: CHECK_RULE_VERSION,
    category: "on_page",
    scope: "page",
    level: "warning",
    title: "Main H1 heading present",
    threshold: "At least 1 <h1>",
    whyItMatters: "A clear H1 anchors first-time visitors and assistive technologies on the page's primary topic.",
    fix: "Add one visible <h1> headline stating clearly what the product or page does.",
    fixPrompt: "Add a clear, visible <h1> element in the hero section that states what the site does and who it is for.",
    howToVerify: "Confirm exactly one primary <h1> exists in rendered HTML.",
    evaluate: ({ collectors, url }) => {
      const meta = collectors.pageMeta;
      if (!meta) return { status: "unknown", observation: "HTML metadata unavailable.", measuredValue: null };
      return meta.h1Count >= 1
        ? { status: "pass", observation: `Found ${meta.h1Count} <h1> element(s).`, measuredValue: meta.h1Count, pagesEvaluated: 1, pagesAffected: 0 }
        : { status: "warn", observation: "No <h1> heading found in initial HTML.", measuredValue: 0, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "onpage.single_h1",
    ruleVersion: CHECK_RULE_VERSION,
    category: "on_page",
    scope: "page",
    level: "notice",
    title: "Single primary H1 heading",
    threshold: "Exactly 1 <h1>",
    whyItMatters: "Keeping one primary H1 clarifies document structure for screen readers and search parsers.",
    fix: "Demote extra <h1> tags to <h2>/<h3> while keeping visual styling via CSS.",
    fixPrompt: "Keep only the main headline as <h1> and change secondary <h1> elements to <h2> while preserving the existing Tailwind/CSS classes.",
    howToVerify: "Confirm document has exactly 1 <h1>.",
    evaluate: ({ collectors, url }) => {
      const meta = collectors.pageMeta;
      if (!meta || meta.h1Count === 0) return { status: "unknown", observation: "No H1 found to evaluate uniqueness.", measuredValue: null };
      return meta.h1Count === 1
        ? { status: "pass", observation: "Exactly one <h1> found.", measuredValue: 1, pagesEvaluated: 1, pagesAffected: 0 }
        : { status: "warn", observation: `Found ${meta.h1Count} <h1> elements on the page.`, measuredValue: meta.h1Count, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "onpage.heading_order",
    ruleVersion: CHECK_RULE_VERSION,
    category: "accessibility",
    scope: "page",
    level: "notice",
    title: "Logical heading hierarchy",
    threshold: "0 skipped heading levels",
    whyItMatters: "Skipping heading levels (e.g., H1 straight to H3) makes screen-reader navigation harder.",
    fix: "Nest headings sequentially (H1 → H2 → H3) and use CSS classes for font size.",
    fixPrompt: "Fix skipped heading levels on this page so headings progress sequentially (H1 → H2 → H3) without changing visual styling.",
    howToVerify: "Re-scan and confirm 0 skipped heading levels.",
    evaluate: ({ collectors, url }) => {
      const meta = collectors.pageMeta;
      if (!meta) return { status: "unknown", observation: "HTML unavailable.", measuredValue: null };
      return meta.headingOrderIssues === 0
        ? { status: "pass", observation: "No skipped heading levels detected.", measuredValue: 0, pagesEvaluated: 1, pagesAffected: 0 }
        : { status: "warn", observation: `Detected ${meta.headingOrderIssues} skipped heading level jump(s).`, measuredValue: meta.headingOrderIssues, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "onpage.viewport",
    ruleVersion: CHECK_RULE_VERSION,
    category: "on_page",
    scope: "page",
    level: "error",
    title: "Mobile viewport meta tag present",
    threshold: "`meta[name=viewport]` present",
    whyItMatters: "Without a viewport meta tag, mobile browsers render desktop layouts zoomed out.",
    fix: "Add `<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />` to your document head.",
    fixPrompt: "Ensure the root layout includes `<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />`.",
    howToVerify: "View HTML head and test on a mobile viewport.",
    evaluate: ({ collectors, url }) => {
      const meta = collectors.pageMeta;
      if (!meta) return { status: "unknown", observation: "HTML unavailable.", measuredValue: null };
      return meta.hasViewport
        ? { status: "pass", observation: "Viewport meta tag is present.", measuredValue: true, pagesEvaluated: 1, pagesAffected: 0 }
        : { status: "fail", observation: "Viewport meta tag is missing.", measuredValue: false, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "onpage.lang_attr",
    ruleVersion: CHECK_RULE_VERSION,
    category: "accessibility",
    scope: "page",
    level: "warning",
    title: "HTML lang attribute declared",
    threshold: "`<html lang=\"...\">` present",
    whyItMatters: "Screen readers rely on the lang attribute to pronounce page text accurately.",
    fix: "Add `lang=\"en\"` (or the appropriate BCP-47 language tag) on the `<html>` element.",
    fixPrompt: "Add the appropriate `lang` attribute (e.g., `lang=\"en\"`) to the root `<html>` element in my layout.",
    howToVerify: "Confirm `<html lang=\"...\">` exists in page source.",
    evaluate: ({ collectors, url }) => {
      const meta = collectors.pageMeta;
      if (!meta) return { status: "unknown", observation: "HTML unavailable.", measuredValue: null };
      return meta.lang
        ? { status: "pass", observation: `HTML lang is "${meta.lang}".`, measuredValue: meta.lang, pagesEvaluated: 1, pagesAffected: 0 }
        : { status: "warn", observation: "Root <html> element is missing a lang attribute.", measuredValue: null, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "onpage.canonical",
    ruleVersion: CHECK_RULE_VERSION,
    category: "on_page",
    scope: "page",
    level: "notice",
    title: "Canonical URL link present",
    threshold: "`link[rel=canonical]` set",
    whyItMatters: "Canonical tags tell search engines which URL is the primary version, preventing duplicate indexing.",
    fix: "Add `<link rel=\"canonical\" href=\"https://yourdomain.com/path\" />` on every public page.",
    fixPrompt: "Add a canonical URL (`alternates.canonical` in Next.js metadata) pointing to the preferred HTTPS URL for each public page.",
    howToVerify: "Confirm `<link rel=\"canonical\">` appears in the HTML head.",
    evaluate: ({ collectors, url }) => {
      const meta = collectors.pageMeta;
      if (!meta) return { status: "unknown", observation: "HTML unavailable.", measuredValue: null };
      return meta.canonical
        ? { status: "pass", observation: `Canonical link set: ${meta.canonical}`, measuredValue: meta.canonical, pagesEvaluated: 1, pagesAffected: 0 }
        : { status: "warn", observation: "No canonical link tag found.", measuredValue: null, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "onpage.not_noindex",
    ruleVersion: CHECK_RULE_VERSION,
    category: "on_page",
    scope: "page",
    level: "warning",
    title: "Page is not accidentally marked noindex",
    threshold: "No `noindex` directive in meta robots",
    whyItMatters: "Leaving a staging `noindex` tag on production hides the page from search engines.",
    fix: "Remove `noindex` from public marketing/landing pages.",
    fixPrompt: "Check meta robots tags and Next.js metadata config on this page and remove `noindex` if the page should appear in search engines.",
    howToVerify: "Verify `<meta name=\"robots\">` does not include `noindex`.",
    evaluate: ({ collectors, url }) => {
      const meta = collectors.pageMeta;
      if (!meta) return { status: "unknown", observation: "HTML unavailable.", measuredValue: null };
      const isNoindex = Boolean(meta.robotsMeta?.toLowerCase().includes("noindex"));
      return isNoindex
        ? { status: "warn", observation: `Page carries robots meta: "${meta.robotsMeta}".`, measuredValue: meta.robotsMeta, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 }
        : { status: "pass", observation: "No noindex directive found on this page.", measuredValue: false, pagesEvaluated: 1, pagesAffected: 0 };
    },
  },
  {
    ruleId: "onpage.open_graph",
    ruleVersion: CHECK_RULE_VERSION,
    category: "on_page",
    scope: "page",
    level: "notice",
    title: "Open Graph tags for link previews",
    threshold: "og:title / og:description / og:image present",
    whyItMatters: "Missing Open Graph tags cause bare, unappealing previews when users share your site on X, Slack, or Discord.",
    fix: "Add og:title, og:description, and og:image tags.",
    fixPrompt: "Add Open Graph metadata (`og:title`, `og:description`, `og:image`, and `twitter:card`) to the page layout so shared links render rich previews.",
    howToVerify: "Inspect head tags for og:title, og:description, and og:image.",
    evaluate: ({ collectors, url }) => {
      const meta = collectors.pageMeta;
      if (!meta) return { status: "unknown", observation: "HTML unavailable.", measuredValue: null };
      return meta.hasOpenGraph
        ? { status: "pass", observation: `Found OG tags: ${meta.openGraphTags.slice(0, 5).join(", ")}.`, measuredValue: meta.openGraphTags.length, pagesEvaluated: 1, pagesAffected: 0 }
        : { status: "warn", observation: "No Open Graph meta tags detected.", measuredValue: 0, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "onpage.image_alt",
    ruleVersion: CHECK_RULE_VERSION,
    category: "accessibility",
    scope: "page",
    level: "warning",
    title: "Images have alt attributes",
    threshold: "0 images missing alt",
    whyItMatters: "Missing alt text excludes screen-reader users and removes useful context when images fail to load.",
    fix: "Add descriptive `alt` text to meaningful images, or `alt=\"\"` for purely decorative ones.",
    fixPrompt: "Find all `<img>` / `<Image>` elements missing an `alt` attribute and add concise descriptive alt text (or `alt=\"\"` if decorative).",
    howToVerify: "Re-scan and confirm 0 images lack alt attributes.",
    evaluate: ({ collectors, url }) => {
      const meta = collectors.pageMeta;
      if (!meta) return { status: "unknown", observation: "HTML unavailable.", measuredValue: null };
      if (meta.totalImages === 0) {
        return { status: "pass", observation: "No images found on initial HTML.", measuredValue: 0, pagesEvaluated: 1, pagesAffected: 0 };
      }
      return meta.missingAltCount === 0
        ? { status: "pass", observation: `All ${meta.totalImages} image(s) include alt attributes.`, measuredValue: 0, pagesEvaluated: 1, pagesAffected: 0 }
        : { status: "warn", observation: `${meta.missingAltCount} of ${meta.totalImages} image(s) are missing an alt attribute.`, measuredValue: meta.missingAltCount, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "onpage.structured_data_valid",
    ruleVersion: CHECK_RULE_VERSION,
    category: "on_page",
    scope: "page",
    level: "warning",
    title: "JSON-LD structured data is valid JSON",
    threshold: "0 malformed JSON-LD blocks",
    whyItMatters: "Invalid JSON-LD causes search engines to ignore your rich-result schema completely.",
    fix: "Validate and fix syntax errors inside `<script type=\"application/ld+json\">` blocks.",
    fixPrompt: "Validate all `<script type=\"application/ld+json\">` blocks in this codebase and fix any JSON syntax errors.",
    howToVerify: "Re-scan and confirm 0 invalid JSON-LD blocks.",
    evaluate: ({ collectors, url }) => {
      const meta = collectors.pageMeta;
      if (!meta) return { status: "unknown", observation: "HTML unavailable.", measuredValue: null };
      if (meta.structuredDataCount === 0) {
        return { status: "pass", observation: "No JSON-LD blocks present to fail syntax validation.", measuredValue: 0, pagesEvaluated: 1, pagesAffected: 0 };
      }
      return meta.invalidStructuredDataCount === 0
        ? { status: "pass", observation: `All ${meta.structuredDataCount} JSON-LD block(s) parsed cleanly.`, measuredValue: 0, pagesEvaluated: 1, pagesAffected: 0 }
        : { status: "warn", observation: `${meta.invalidStructuredDataCount} of ${meta.structuredDataCount} JSON-LD block(s) contain invalid JSON.`, measuredValue: meta.invalidStructuredDataCount, affectedUrls: [url], pagesEvaluated: 1, pagesAffected: 1 };
    },
  },
  {
    ruleId: "onpage.thin_content",
    ruleVersion: CHECK_RULE_VERSION,
    category: "on_page",
    scope: "page",
    level: "warning",
    title: "Sufficient readable page content",
    threshold: ">= 100 words",
    whyItMatters: "Very thin pages often fail to explain what the product does (or indicate client-only rendering).",
    fix: "Ensure meaningful SSR copy explains the offer, audience, and next step.",
    fixPrompt: "Review the initial HTML content for this page. If it's thin because of client-side rendering, move key marketing copy into server-rendered markup.",
    howToVerify: "Confirm initial HTML contains at least 100 readable words.",
    evaluate: ({ collectors, url }) => {
      const meta = collectors.pageMeta;
      if (!meta) return { status: "unknown", observation: "HTML unavailable.", measuredValue: null };
      if (meta.bodyWordCount >= 100) {
        return { status: "pass", observation: `Page contains ${meta.bodyWordCount} readable words in HTML.`, measuredValue: meta.bodyWordCount, pagesEvaluated: 1, pagesAffected: 0 };
      }
      const isEmptyShell = meta.bodyWordCount < 25;
      return {
        status: isEmptyShell ? "fail" : "warn",
        observation: isEmptyShell
          ? `Initial HTML has only ${meta.bodyWordCount} readable word(s) — client-rendered SPA shell hides content from crawlers.`
          : `Initial HTML has only ${meta.bodyWordCount} readable word(s).`,
        measuredValue: meta.bodyWordCount,
        affectedUrls: [url],
        pagesEvaluated: 1,
        pagesAffected: 1,
      };
    },
  },
];
