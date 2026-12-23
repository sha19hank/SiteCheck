// ═══════════════════════════════════════════════════════════════════════════════
// JavaScript Shell Detector
//
// Detects client-side rendered (CSR) HTML shells so the HTTP-first crawler
// knows when to fall back to headless rendering — and never falsely reports
// "missing CTA" or "no headings" on an unrendered SPA shell.
// ═══════════════════════════════════════════════════════════════════════════════

import * as cheerio from "cheerio";

export interface JsShellDetection {
  isJsShell: boolean;
  reasons: string[];
  visibleWordCount: number;
  scriptCount: number;
  hasSpaRoot: boolean;
  hasNoscriptJsWarning: boolean;
}

const SPA_ROOT_SELECTORS = [
  "#root",
  "#app",
  "#__next",
  "#__nuxt",
  "#___gatsby",
  "#svelte",
  "[data-reactroot]",
  "app-root",
];

const NOSCRIPT_JS_PATTERN = /enable javascript|requires javascript|turn on javascript|javascript is required/i;

export function detectJsShell(rawHtml: string): JsShellDetection {
  if (!rawHtml || rawHtml.trim().length === 0) {
    return {
      isJsShell: false,
      reasons: ["Empty HTML response"],
      visibleWordCount: 0,
      scriptCount: 0,
      hasSpaRoot: false,
      hasNoscriptJsWarning: false,
    };
  }

  const $ = cheerio.load(rawHtml);
  const scriptCount = $("script").length;
  const hasModuleOrBundleScript = $("script[type='module'], script[src*='bundle'], script[src*='chunk'], script[src*='assets/index'], script[src*='_next/static']").length > 0;

  const noscriptText = $("noscript").text();
  const hasNoscriptJsWarning = NOSCRIPT_JS_PATTERN.test(noscriptText);

  let hasSpaRoot = false;
  for (const sel of SPA_ROOT_SELECTORS) {
    const el = $(sel);
    if (el.length > 0) {
      const innerText = el.text().trim();
      if (innerText.length < 100) {
        hasSpaRoot = true;
        break;
      }
    }
  }

  // Clone-free visible text check after stripping non-visible elements
  $("script, style, noscript, svg, template").remove();
  const visibleText = $("body").text().replace(/\s+/g, " ").trim();
  const visibleWordCount = visibleText ? visibleText.split(/\s+/).filter(Boolean).length : 0;

  const reasons: string[] = [];
  if (hasSpaRoot && visibleWordCount < 50) {
    reasons.push("Empty SPA mount container with minimal visible text");
  }
  if (hasNoscriptJsWarning && visibleWordCount < 80) {
    reasons.push("Noscript tag asks visitor to enable JavaScript");
  }
  if (hasModuleOrBundleScript && visibleWordCount < 25) {
    reasons.push("Minimal visible text with JS bundle/module scripts present");
  }
  if (scriptCount >= 3 && visibleWordCount < 15) {
    reasons.push("Multiple scripts present with almost no rendered body text");
  }

  return {
    isJsShell: reasons.length > 0,
    reasons,
    visibleWordCount,
    scriptCount,
    hasSpaRoot,
    hasNoscriptJsWarning,
  };
}
