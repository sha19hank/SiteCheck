// ═══════════════════════════════════════════════════════════════════════════════
// Site Type Classification Rules
//
// Declarative, deterministic rule definitions.
// Each rule evaluates ExtractedFeatures and returns match status,
// matched signals, missing signals, and a confidence contribution.
// ═══════════════════════════════════════════════════════════════════════════════

import type { DeterministicRule } from "../types";

export const siteTypeRules: Record<string, DeterministicRule[]> = {
  saas: [
    {
      id: "saas_pricing_login",
      name: "Pricing + Login/Signup",
      description: "SaaS sites typically have pricing pages combined with authentication flows.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.hasPricing) matched.push("pricing_detected"); else missing.push("pricing_detected");
        if (f.loginDetected || f.signupDetected) matched.push("auth_flow_detected"); else missing.push("auth_flow_detected");
        return { matches: matched.length >= 2, matchedSignals: matched, missingSignals: missing, confidence: matched.length * 0.2 };
      }
    },
    {
      id: "saas_trial_demo",
      name: "Trial or Demo CTA",
      description: "SaaS products often offer free trials or demos.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.trialDetected) matched.push("trial_cta");
        if (f.demoDetected) matched.push("demo_cta");
        if (matched.length === 0) missing.push("trial_or_demo_cta");
        return { matches: matched.length > 0, matchedSignals: matched, missingSignals: missing, confidence: matched.length * 0.15 };
      }
    },
    {
      id: "saas_nav_signals",
      name: "SaaS Navigation Pattern",
      description: "SaaS sites often have pricing, docs, and login in navigation.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.pricingInNav) matched.push("pricing_in_nav"); else missing.push("pricing_in_nav");
        if (f.docsInNav) matched.push("docs_in_nav");
        if (f.loginInNav) matched.push("login_in_nav");
        return { matches: matched.length >= 2, matchedSignals: matched, missingSignals: missing, confidence: matched.length * 0.1 };
      }
    },
    {
      id: "saas_scraper_hint",
      name: "Scraper classified as SaaS",
      description: "The scraper's page type heuristic detected SaaS signals.",
      evaluate: (f) => {
        const matches = f.scraperPageType === "saas";
        return { matches, matchedSignals: matches ? ["scraper_saas"] : [], missingSignals: matches ? [] : ["scraper_saas"], confidence: matches ? 0.1 : 0 };
      }
    }
  ],

  ecommerce: [
    {
      id: "ecom_cart_signals",
      name: "Cart/Shop CTAs",
      description: "E-commerce sites have add-to-cart, shop, or checkout CTAs.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.cartDetected) matched.push("cart_cta_detected"); else missing.push("cart_cta_detected");
        return { matches: matched.length > 0, matchedSignals: matched, missingSignals: missing, confidence: matched.length * 0.3 };
      }
    },
    {
      id: "ecom_pricing_no_login",
      name: "Pricing without Auth Flow",
      description: "E-commerce combines pricing with store/cart cues rather than SaaS auth flows.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.hasPricing) matched.push("pricing_detected"); else missing.push("pricing_detected");
        if (!f.loginDetected && !f.signupDetected) matched.push("no_auth_flow"); else missing.push("auth_flow_absent");
        const hasStoreSignal = f.cartDetected || f.scraperPageType === "ecommerce";
        const matches = matched.length >= 2 && hasStoreSignal;
        return { matches, matchedSignals: matches ? matched : [], missingSignals: missing, confidence: matches ? matched.length * 0.1 : 0 };
      }
    },
    {
      id: "ecom_scraper_hint",
      name: "Scraper classified as E-commerce",
      description: "The scraper's page type heuristic detected e-commerce signals.",
      evaluate: (f) => {
        const matches = f.scraperPageType === "ecommerce";
        return { matches, matchedSignals: matches ? ["scraper_ecommerce"] : [], missingSignals: matches ? [] : ["scraper_ecommerce"], confidence: matches ? 0.15 : 0 };
      }
    }
  ],

  agency: [
    {
      id: "agency_service_contact",
      name: "Service + Contact Form",
      description: "Agencies combine service offerings with contact forms for lead generation.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.hasContactForm) matched.push("contact_form"); else missing.push("contact_form");
        if (f.contactInNav) matched.push("contact_in_nav");
        if (f.scraperPageType === "service_business") matched.push("scraper_service"); else missing.push("scraper_service");
        const matches = matched.length >= 2;
        return { matches, matchedSignals: matched, missingSignals: missing, confidence: matches ? matched.length * 0.15 : 0 };
      }
    },
    {
      id: "agency_portfolio_signals",
      name: "Portfolio/Case Study Indicators",
      description: "Agencies often showcase work, case studies, or clients alongside service/contact cues.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.hasTestimonials) matched.push("testimonials_detected");
        if (f.aboutInNav) matched.push("about_in_nav");
        if (matched.length === 0) missing.push("portfolio_signals");
        const hasContext = f.scraperPageType === "service_business" || (f.hasContactForm && f.contactInNav);
        const matches = matched.length > 0 && hasContext;
        return { matches, matchedSignals: matched, missingSignals: missing, confidence: matches ? matched.length * 0.1 : 0 };
      }
    }
  ],

  blog: [
    {
      id: "blog_content_heavy",
      name: "High Content + No Pricing",
      description: "Blogs have substantial text content but typically no pricing.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.contentDensity === "high") matched.push("high_content_density"); else missing.push("high_content_density");
        if (!f.hasPricing) matched.push("no_pricing"); else missing.push("no_pricing");
        if (f.blogInNav) matched.push("blog_in_nav");
        const matches = matched.length >= 2;
        return { matches, matchedSignals: matched, missingSignals: missing, confidence: matches ? matched.length * 0.15 : 0 };
      }
    },
    {
      id: "blog_scraper_hint",
      name: "Scraper classified as Blog",
      description: "The scraper's page type heuristic detected blog signals.",
      evaluate: (f) => {
        const matches = f.scraperPageType === "blog";
        return { matches, matchedSignals: matches ? ["scraper_blog"] : [], missingSignals: matches ? [] : ["scraper_blog"], confidence: matches ? 0.15 : 0 };
      }
    }
  ],

  portfolio: [
    {
      id: "portfolio_visual_signals",
      name: "Visual Portfolio Indicators",
      description: "Portfolios are image-heavy with minimal commercial signals.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.imageDensity === "high") matched.push("high_image_density");
        if (!f.hasPricing) matched.push("no_pricing");
        if (f.scraperPageType === "portfolio") matched.push("scraper_portfolio");
        if (matched.length === 0) missing.push("portfolio_signals");
        const matches = matched.length >= 2;
        return { matches, matchedSignals: matched, missingSignals: missing, confidence: matches ? matched.length * 0.15 : 0 };
      }
    }
  ],

  local_business: [
    {
      id: "local_contact_signals",
      name: "Local Contact Signals",
      description: "Local businesses have phone numbers, addresses, or booking features.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.hasPhone) matched.push("phone_detected");
        if (f.hasAddress) matched.push("address_detected");
        if (f.bookingDetected) matched.push("booking_detected");
        if (f.hasContactForm) matched.push("contact_form");
        if (f.scraperPageType === "local_business") matched.push("scraper_local"); else missing.push("scraper_local");
        const hasLocalAnchor = f.hasPhone || f.hasAddress || f.bookingDetected;
        const matches = hasLocalAnchor && matched.length >= 2;
        return { matches, matchedSignals: matches ? matched : [], missingSignals: missing, confidence: matches ? matched.length * 0.15 : 0 };
      }
    }
  ],

  creator: [
    {
      id: "creator_social_content",
      name: "Social + Creator Media Signals",
      description: "Creator sites combine social links with audience-facing media such as YouTube, podcasts, or newsletters.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        const creatorText = `${f.title ?? ""} ${f.metaDescription ?? ""} ${f.navLinks.join(" ")}`.toLowerCase();
        const hasCreatorCue = /\b(youtube|youtuber|podcast|podcaster|newsletter|creator|author|subscribers?|video essays?)\b/.test(creatorText);
        if (f.hasSocialLinks) matched.push("social_links"); else missing.push("social_links");
        if (hasCreatorCue) matched.push("creator_media_cues"); else missing.push("creator_media_cues");
        if (f.contentDensity !== "low") matched.push("content_present"); else missing.push("content_present");
        const matches = f.hasSocialLinks && hasCreatorCue;
        return {
          matches,
          matchedSignals: matched,
          missingSignals: missing,
          confidence: matches ? Math.min(0.15 + matched.length * 0.15, 0.6) : 0,
        };
      }
    }
  ],

  marketplace: [
    {
      id: "marketplace_signals",
      name: "Marketplace Indicators",
      description: "Marketplaces have search, listings, and multi-seller patterns.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.hasPricing) matched.push("pricing_detected");
        if (f.cartDetected) matched.push("cart_detected");
        if (f.loginDetected) matched.push("login_detected");
        if (matched.length < 3) missing.push("marketplace_pattern");
        const matches = matched.length >= 3;
        return { matches, matchedSignals: matched, missingSignals: missing, confidence: matches ? matched.length * 0.12 : 0 };
      }
    },
    {
      id: "event_ticketing_platform",
      name: "Event / Ticket Booking Platform",
      description: "Platforms focused on event hosting, ticket booking, venues, or member registrations.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        const text = `${f.title ?? ""} ${f.metaDescription ?? ""} ${f.navLinks.join(" ")} ${f.ctaTexts.join(" ")}`.toLowerCase();
        const hasEventCue = /\b(events?|ticketing|tickets?|rsvp|venues?|concerts?|workshops?|host\s+events?)\b/.test(text);
        const hasBookingCue = /\b(booking|book\s+now|ticket\s+booking|reserve|passes?|seat|register)\b/.test(text);
        if (hasEventCue) matched.push("event_keywords"); else missing.push("event_keywords");
        if (hasBookingCue) matched.push("booking_keywords"); else missing.push("booking_keywords");
        const matches = hasEventCue && hasBookingCue;
        return { matches, matchedSignals: matched, missingSignals: missing, confidence: matches ? 0.8 : 0 };
      }
    }
  ],

  community: [
    {
      id: "community_signals",
      name: "Community Indicators",
      description: "Community sites focus on user accounts and discussion.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        if (f.loginDetected || f.signupDetected) matched.push("auth_flow");
        if (!f.hasPricing) matched.push("no_pricing");
        if (f.contentDensity !== "low") matched.push("content_present");
        if (matched.length < 2) missing.push("community_pattern");
        const matches = matched.length >= 2 && (f.loginDetected || f.signupDetected);
        return { matches, matchedSignals: matched, missingSignals: missing, confidence: matches ? matched.length * 0.1 : 0 };
      }
    }
  ],

  nonprofit: [
    {
      id: "nonprofit_signals",
      name: "Nonprofit Indicators",
      description: "Nonprofit sites have donation CTAs and mission-driven content.",
      evaluate: (f) => {
        const matched: string[] = [];
        const missing: string[] = [];
        const donateInCta = f.ctaTexts.some(t => t.toLowerCase().includes("donate") || t.toLowerCase().includes("give"));
        if (donateInCta) matched.push("donate_cta"); else missing.push("donate_cta");
        if (!f.hasPricing) matched.push("no_pricing");
        if (!donateInCta) missing.push("nonprofit_pattern");
        return { matches: donateInCta, matchedSignals: matched, missingSignals: missing, confidence: donateInCta ? matched.length * 0.2 : 0 };
      }
    }
  ]
};
