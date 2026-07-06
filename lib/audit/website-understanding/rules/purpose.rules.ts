// ═══════════════════════════════════════════════════════════════════════════════
// Purpose Classification Rules
// ═══════════════════════════════════════════════════════════════════════════════

import type { DeterministicRule } from "../types";

export const purposeRules: Record<string, DeterministicRule[]> = {
  "Lead Generation": [
    {
      id: "purpose_lead_gen",
      name: "Lead Generation Signals",
      description: "Contact forms, demo CTAs, and consultation flows indicate lead generation.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.hasContactForm) matched.push("contact_form"); else missing.push("contact_form");
        if (f.demoDetected) matched.push("demo_cta");
        if (f.bookingDetected) matched.push("booking_cta");
        if (f.contactInNav) matched.push("contact_in_nav");
        return { matches: matched.length >= 1, matchedSignals: matched, missingSignals: missing, confidence: matched.length * 0.2 };
      }
    }
  ],
  "Direct Sales": [
    {
      id: "purpose_direct_sales",
      name: "Direct Sales Signals",
      description: "Pricing pages, cart flows, and purchase CTAs indicate direct sales.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.hasPricing) matched.push("pricing_detected"); else missing.push("pricing_detected");
        if (f.cartDetected) matched.push("cart_detected");
        if (f.signupDetected) matched.push("signup_flow");
        return { matches: matched.length >= 1, matchedSignals: matched, missingSignals: missing, confidence: matched.length * 0.2 };
      }
    }
  ],
  "Brand Awareness": [
    {
      id: "purpose_brand",
      name: "Brand Awareness Signals",
      description: "Content-heavy pages without strong conversion signals indicate brand building.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.contentDensity !== "low") matched.push("content_present");
        if (!f.hasPricing && !f.cartDetected) matched.push("no_commercial_signals");
        if (f.hasSocialLinks) matched.push("social_presence");
        if (matched.length === 0) missing.push("brand_signals");
        return { matches: matched.length >= 2, matchedSignals: matched, missingSignals: missing, confidence: matched.length * 0.15 };
      }
    }
  ],
  "Audience Building": [
    {
      id: "purpose_audience",
      name: "Audience Building Signals",
      description: "Newsletter signups, social links, and content indicate audience building.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.hasSocialLinks) matched.push("social_links");
        if (f.contentDensity !== "low") matched.push("content_present");
        if (f.blogInNav) matched.push("blog_in_nav");
        if (matched.length === 0) missing.push("audience_signals");
        return { matches: matched.length >= 2, matchedSignals: matched, missingSignals: missing, confidence: matched.length * 0.12 };
      }
    }
  ],
  "User Acquisition": [
    {
      id: "purpose_acquisition",
      name: "User Acquisition Signals",
      description: "Signup flows combined with free tiers indicate user acquisition.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.signupDetected) matched.push("signup_flow"); else missing.push("signup_flow");
        if (f.trialDetected) matched.push("trial_offer");
        if (f.loginDetected) matched.push("login_flow");
        return { matches: matched.length >= 2, matchedSignals: matched, missingSignals: missing, confidence: matched.length * 0.15 };
      }
    }
  ]
};
