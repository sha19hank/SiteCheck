// ═══════════════════════════════════════════════════════════════════════════════
// Feature Extraction Layer
//
// Transforms StructuralFacts into a flat, reusable ExtractedFeatures object.
// Every classifier, analyzer, and builder consumes features — not raw facts.
// This prevents redundant recalculation across the pipeline.
// ═══════════════════════════════════════════════════════════════════════════════

import type { StructuralFacts } from "../../structural-parser/types";
import type { ExtractedFeatures } from "../types";

const LOGIN_KEYWORDS = ["login", "log in", "sign in", "signin", "account", "my account"];
const SIGNUP_KEYWORDS = ["sign up", "signup", "register", "create account", "get started", "start free", "join"];
const DEMO_KEYWORDS = ["demo", "request demo", "book demo", "schedule demo"];
const TRIAL_KEYWORDS = ["free trial", "try free", "start trial", "trial"];
const CART_KEYWORDS = ["add to cart", "buy now", "shop", "checkout", "purchase", "order"];
const BOOKING_KEYWORDS = ["book", "reserve", "appointment", "schedule", "booking"];

function matchesAny(texts: string[], keywords: string[]): boolean {
  const joined = texts.map(t => t.toLowerCase()).join(" ");
  return keywords.some(kw => joined.includes(kw));
}

function navContains(navLinks: string[], keyword: string): boolean {
  return navLinks.some(link => link.toLowerCase().includes(keyword));
}

function classifyDensity(value: number, low: number, high: number): "low" | "medium" | "high" {
  if (value <= low) return "low";
  if (value >= high) return "high";
  return "medium";
}

export function extractFeatures(facts: StructuralFacts): ExtractedFeatures {
  const components = facts.components;
  const firstPage = Object.values(facts.pages)[0];

  const ctaTexts = components.buttons.value.details?.texts as string[] || [];
  const navLinks = components.navigation.value.details?.links as string[] || [];

  const wordCount = firstPage?.contentMetrics.wordCount.value ?? 0;
  const imageCount = components.images.value.count;
  const ctaCount = components.buttons.value.count;
  const h1Count = firstPage ? (firstPage.contentMetrics.headingCount.value > 0 ? 1 : 0) : 0;
  const headingCount = firstPage?.contentMetrics.headingCount.value ?? 0;

  return {
    // Component presence
    hasPricing: components.pricing.value.count > 0,
    hasTestimonials: components.testimonials.value.count > 0,
    hasContactForm: components.forms.value.count > 0,
    hasFooter: components.footers.value.count > 0,
    hasNavigation: components.navigation.value.count > 0,
    hasSocialLinks: components.socialLinks.value.count > 0,
    hasTrustBadges: firstPage?.signals?.hasTrustBadges.value ?? false,
    hasAboutPage: (firstPage?.signals?.hasAboutPage.value ?? false) || navContains(navLinks, "about"),
    hasPrivacyPolicy: firstPage?.signals?.hasPrivacyPolicy.value ?? false,
    hasAddress: firstPage?.signals?.hasAddress.value ?? false,
    hasPhone: firstPage?.signals?.hasPhone.value ?? false,
    hasEmail: firstPage?.signals?.hasEmail.value ?? false,

    // Component counts
    ctaCount,
    formCount: components.forms.value.count,
    imageCount,
    navLinkCount: navLinks.length,
    internalLinkCount: firstPage?.contentMetrics.internalLinkCount?.value ?? 0,

    // Content signals
    wordCount,
    headingCount,
    h1Count,
    h2Count: firstPage?.contentMetrics.h2Count?.value ?? 0,
    h3Count: firstPage?.contentMetrics.h3Count?.value ?? 0,

    // Densities
    contentDensity: classifyDensity(wordCount, 200, 1000),
    imageDensity: classifyDensity(imageCount, 3, 15),
    ctaDensity: classifyDensity(ctaCount, 1, 5),

    // CTA text signals
    ctaTexts,
    loginDetected: matchesAny(ctaTexts, LOGIN_KEYWORDS) || navContains(navLinks, "login") || navContains(navLinks, "sign in"),
    signupDetected: matchesAny(ctaTexts, SIGNUP_KEYWORDS),
    demoDetected: matchesAny(ctaTexts, DEMO_KEYWORDS),
    trialDetected: matchesAny(ctaTexts, TRIAL_KEYWORDS),
    cartDetected: matchesAny(ctaTexts, CART_KEYWORDS),
    bookingDetected: matchesAny(ctaTexts, BOOKING_KEYWORDS),

    // Navigation signals
    navLinks,
    pricingInNav: navContains(navLinks, "pricing") || navContains(navLinks, "plans"),
    aboutInNav: navContains(navLinks, "about"),
    blogInNav: navContains(navLinks, "blog"),
    docsInNav: navContains(navLinks, "docs") || navContains(navLinks, "documentation"),
    loginInNav: navContains(navLinks, "login") || navContains(navLinks, "sign in"),
    contactInNav: navContains(navLinks, "contact"),

    // Heading hierarchy
    headingHierarchyValid: h1Count > 0 && headingCount > h1Count,

    // Structured data
    structuredDataTypes: firstPage?.technicalMetrics.structuredData.value ?? [],
    hasStructuredData: (firstPage?.technicalMetrics.structuredData.value ?? []).length > 0,

    // Performance
    performanceScore: 0, // Not directly in structural parser (it stores individual metrics)
    lcpSeconds: facts.performance.lcp.value,
    clsScore: facts.performance.cls.value,

    // Scraper page type
    scraperPageType: firstPage?.pageType.value ?? "unknown",

    // Title and description
    title: firstPage?.title.value ?? null,
    metaDescription: firstPage?.metadata.description.value ?? null,
  };
}
