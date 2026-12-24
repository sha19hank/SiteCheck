import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluateExperience, EXPERIENCE_RULES } from "../lib/audit/experience-engine/index.ts";
import type { ExperienceInput } from "../lib/audit/experience-engine/types.ts";

function baseInput(overrides: Partial<ExperienceInput> = {}): ExperienceInput {
  return {
    url: "https://example.com/",
    siteType: "saas",
    title: "Acme — Ship faster",
    metaDescription: "Acme helps small engineering teams deploy, monitor, and roll back web apps in seconds.",
    h1s: ["Deploy web apps in seconds with zero downtime"],
    h2Count: 4,
    wordCount: 420,
    isJsShell: false,
    navLinks: ["Product", "Pricing", "Docs", "About", "Sign in"],
    internalLinksCount: 14,
    ctaTexts: ["Get started free", "Book a demo"],
    primaryCTA: "Get started free",
    formCount: 1,
    formFieldCount: 2,
    hasPricing: true,
    hasTestimonials: true,
    hasTrustBadges: true,
    hasPrivacyPolicy: true,
    hasAboutPage: true,
    hasContactForm: true,
    hasPhone: false,
    hasEmail: true,
    hasAddress: false,
    hasSocialLinks: true,
    hasFooter: true,
    hasOpenGraph: true,
    loginDetected: true,
    signupDetected: true,
    imageCount: 6,
    ...overrides,
  };
}

describe("Experience Intelligence Engine (Sprint P4.2)", () => {
  it("keeps unique ruleIds and non-empty fixPrompts across all rules", () => {
    const ids = new Set(EXPERIENCE_RULES.map(r => r.ruleId));
    assert.equal(ids.size, EXPERIENCE_RULES.length);
    for (const r of EXPERIENCE_RULES) {
      assert.ok(r.fixPrompt.trim().length > 20, `Missing fixPrompt on ${r.ruleId}`);
    }
  });

  it("passes cleanly on a well-structured SaaS site with zero false root causes", () => {
    const report = evaluateExperience(baseInput());
    assert.equal(report.profile.siteType, "saas");
    assert.equal(report.counts.fail, 0);
    assert.equal(report.counts.warn, 0);
    assert.equal(report.rootCauses.length, 0);
  });

  it("does not penalize a personal blog for lacking SaaS pricing or testimonials", () => {
    const report = evaluateExperience(
      baseInput({
        siteType: "blog",
        hasPricing: false,
        hasTestimonials: false,
        hasTrustBadges: false,
        navLinks: ["Home", "Blog", "About"],
        primaryCTA: "Subscribe",
      })
    );
    assert.equal(report.profile.siteType, "blog");
    const pricing = report.findings.find(f => f.ruleId === "exp.pricing_discoverable")!;
    const proof = report.findings.find(f => f.ruleId === "exp.social_proof")!;
    assert.equal(pricing.status, "pass");
    assert.equal(proof.status, "pass");
  });

  it("detects client-only SPA shell & trust-deficit root causes when evidence warrants it", () => {
    const report = evaluateExperience(
      baseInput({
        siteType: "marketplace",
        isJsShell: true,
        h1s: [],
        h2Count: 0,
        wordCount: 0,
        metaDescription: null,
        hasOpenGraph: false,
        hasTestimonials: false,
        hasTrustBadges: false,
        hasPrivacyPolicy: false,
        hasAboutPage: false,
        hasSocialLinks: false,
        primaryCTA: "Send Message",
      })
    );
    assert.equal(report.profile.siteType, "marketplace");
    assert.ok(report.rootCauses.some(rc => rc.id === "rc.client_only_spa_shell"));
    assert.ok(report.rootCauses.some(rc => rc.id === "rc.trust_deficit"));
    assert.ok(report.coverageNote !== null);
  });
});
