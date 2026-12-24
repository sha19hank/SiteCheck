// ═══════════════════════════════════════════════════════════════════════════════
// Journey Pattern Rules
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExtractedFeatures, JourneyStep } from "../types";

export interface JourneyPattern {
  id: string;
  name: string;
  description: string;
  evaluate: (features: ExtractedFeatures) => {
    matches: boolean;
    steps: JourneyStep[];
    journeyType: string;
    confidence: number;
  };
}

export const journeyPatterns: JourneyPattern[] = [
  {
    id: "saas_signup_flow",
    name: "SaaS Signup Flow",
    description: "Landing → Hero → CTA → Signup → Pricing → Checkout",
    evaluate: (f) => {
      const steps: JourneyStep[] = [];
      let order = 0;
      steps.push({ id: "landing", type: "page", label: "Landing Page", order: order++ });
      if (f.ctaCount > 0) steps.push({ id: "hero_cta", type: "cta", label: "Primary CTA", order: order++ });
      if (f.signupDetected) steps.push({ id: "signup", type: "form", label: "Signup", order: order++ });
      if (f.hasPricing) steps.push({ id: "pricing", type: "page", label: "Pricing", order: order++ });
      if (f.trialDetected) steps.push({ id: "trial", type: "conversion", label: "Free Trial", order: order++ });
      const matches = f.signupDetected && f.hasPricing;
      return { matches, steps, journeyType: "SaaS Signup", confidence: matches ? 0.8 : 0 };
    }
  },
  {
    id: "lead_gen_flow",
    name: "Lead Generation Flow",
    description: "Landing → Content → CTA → Contact Form → Thank You",
    evaluate: (f) => {
      const steps: JourneyStep[] = [];
      let order = 0;
      steps.push({ id: "landing", type: "page", label: "Landing Page", order: order++ });
      if (f.contentDensity !== "low") steps.push({ id: "content", type: "content", label: "Content Section", order: order++ });
      if (f.ctaCount > 0) steps.push({ id: "cta", type: "cta", label: "Call to Action", order: order++ });
      if (f.hasContactForm) steps.push({ id: "form", type: "form", label: "Contact Form", order: order++ });
      const matches = f.hasContactForm && !f.cartDetected && !f.signupDetected;
      return { matches, steps, journeyType: "Lead Generation", confidence: matches ? 0.75 : 0 };
    }
  },
  {
    id: "ecommerce_flow",
    name: "E-commerce Purchase Flow",
    description: "Landing → Browse → Product → Add to Cart → Checkout",
    evaluate: (f) => {
      const steps: JourneyStep[] = [];
      let order = 0;
      steps.push({ id: "landing", type: "page", label: "Landing / Storefront", order: order++ });
      if (f.hasPricing) steps.push({ id: "products", type: "page", label: "Product Listing", order: order++ });
      if (f.cartDetected) steps.push({ id: "cart", type: "conversion", label: "Add to Cart", order: order++ });
      steps.push({ id: "checkout", type: "conversion", label: "Checkout", order: order++ });
      const matches = f.cartDetected;
      return { matches, steps, journeyType: "E-commerce Purchase", confidence: matches ? 0.8 : 0 };
    }
  },
  {
    id: "content_engagement_flow",
    name: "Content Engagement Flow",
    description: "Landing → Content → Newsletter → Email Capture",
    evaluate: (f) => {
      const steps: JourneyStep[] = [];
      let order = 0;
      steps.push({ id: "landing", type: "page", label: "Landing Page", order: order++ });
      steps.push({ id: "content", type: "content", label: "Content / Blog", order: order++ });
      if (f.hasSocialLinks) steps.push({ id: "social", type: "social", label: "Social Follow", order: order++ });
      if (f.formCount > 0) steps.push({ id: "newsletter", type: "form", label: "Newsletter / Email Capture", order: order++ });
      const matches = f.contentDensity !== "low" && !f.hasPricing && !f.cartDetected;
      return { matches, steps, journeyType: "Content Engagement", confidence: matches ? 0.6 : 0 };
    }
  },
  {
    id: "event_ticket_booking_flow",
    name: "Event Ticket Booking Flow",
    description: "Landing -> Events -> Booking / Registration",
    evaluate: (f) => {
      const text = `${f.title ?? ""} ${f.metaDescription ?? ""} ${f.navLinks.join(" ")}`.toLowerCase();
      const matches = /\b(event|events|ticket|tickets|ticketing)\b/.test(text) && /\b(book|booking|reserve|register|pass)\b/.test(text);
      const steps: JourneyStep[] = [
        { id: "landing", type: "page", label: "Landing Page", order: 0 },
        { id: "events", type: "page", label: "Browse Events", order: 1 },
        { id: "ticket", type: "conversion", label: "Book / Register Ticket", order: 2 },
      ];
      if (f.loginDetected || f.signupDetected) {
        steps.push({ id: "account", type: "form", label: "Account / Check-in", order: 3 });
      }
      return { matches, steps, journeyType: "Event Ticket Booking", confidence: matches ? 0.9 : 0 };
    }
  },
  {
    id: "booking_flow",
    name: "Booking Flow",
    description: "Landing → Services → Booking → Confirmation",
    evaluate: (f) => {
      const steps: JourneyStep[] = [];
      let order = 0;
      steps.push({ id: "landing", type: "page", label: "Landing Page", order: order++ });
      if (f.contentDensity !== "low") steps.push({ id: "services", type: "content", label: "Services", order: order++ });
      if (f.bookingDetected) steps.push({ id: "booking", type: "conversion", label: "Book / Reserve", order: order++ });
      if (f.hasContactForm) steps.push({ id: "contact", type: "form", label: "Contact", order: order++ });
      const matches = f.bookingDetected;
      return { matches, steps, journeyType: "Booking", confidence: matches ? 0.7 : 0 };
    }
  }
];
