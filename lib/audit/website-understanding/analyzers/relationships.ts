// ═══════════════════════════════════════════════════════════════════════════════
// Relationship Graph Analyzer
//
// Builds a structural relationship graph from detected components.
// Relationships are inferred from component co-occurrence and structural
// positioning — NOT from semantic reasoning.
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExtractedFeatures, RelationshipGraph, RelationshipNode, RelationshipEdge, RelationshipType } from "../types";

function node(id: string, type: string, label: string): RelationshipNode {
  return { id, type, label };
}

function edge(from: string, to: string, relationship: RelationshipType): RelationshipEdge {
  return { from, to, relationship };
}

export function analyzeRelationships(features: ExtractedFeatures): RelationshipGraph {
  const nodes: RelationshipNode[] = [];
  const edges: RelationshipEdge[] = [];

  // Always add navigation and footer if present
  if (features.hasNavigation) nodes.push(node("navigation", "navigation", "Primary Navigation"));
  if (features.hasFooter) nodes.push(node("footer", "footer", "Footer"));

  // Hero section (inferred from heading + CTA presence)
  if (features.headingCount > 0 && features.ctaCount > 0) {
    nodes.push(node("hero", "hero", "Hero Section"));
  }

  // Primary CTA
  if (features.ctaCount > 0) {
    const ctaLabel = features.ctaTexts[0] || "Primary CTA";
    nodes.push(node("primary_cta", "cta", ctaLabel));
  }

  // Content section
  if (features.contentDensity !== "low") {
    nodes.push(node("content", "content", "Content Section"));
  }

  // Testimonials
  if (features.hasTestimonials) {
    nodes.push(node("testimonials", "testimonials", "Testimonials"));
  }

  // Pricing
  if (features.hasPricing) {
    nodes.push(node("pricing", "pricing", "Pricing"));
  }

  // Forms
  if (features.hasContactForm) {
    nodes.push(node("contact_form", "form", "Contact Form"));
  }

  // Social links
  if (features.hasSocialLinks) {
    nodes.push(node("social_links", "social", "Social Links"));
  }

  // ─── Build edges based on structural co-occurrence ─────────────────────────

  // Navigation contains references to pages
  if (features.hasNavigation) {
    if (features.hasPricing) edges.push(edge("navigation", "pricing", "references"));
    if (features.aboutInNav) edges.push(edge("navigation", "content", "references"));
    if (features.contactInNav && features.hasContactForm) edges.push(edge("navigation", "contact_form", "references"));
  }

  // Hero leads to CTA
  const hasHero = nodes.some(n => n.id === "hero");
  const hasCta = nodes.some(n => n.id === "primary_cta");
  if (hasHero && hasCta) {
    edges.push(edge("hero", "primary_cta", "contains"));
  }

  // Content section relationships
  const hasContent = nodes.some(n => n.id === "content");
  if (hasHero && hasContent) {
    edges.push(edge("hero", "content", "located_before"));
  }
  if (hasContent && hasCta) {
    edges.push(edge("content", "primary_cta", "leads_to"));
  }

  // Testimonials support CTAs/pricing
  if (features.hasTestimonials && hasCta) {
    edges.push(edge("testimonials", "primary_cta", "supports"));
  }
  if (features.hasTestimonials && features.hasPricing) {
    edges.push(edge("testimonials", "pricing", "supports"));
  }

  // Pricing leads to form/signup
  if (features.hasPricing && features.hasContactForm) {
    edges.push(edge("pricing", "contact_form", "leads_to"));
  }
  if (features.hasPricing && features.signupDetected && hasCta) {
    edges.push(edge("pricing", "primary_cta", "leads_to"));
  }

  // CTA leads to form
  if (hasCta && features.hasContactForm) {
    edges.push(edge("primary_cta", "contact_form", "leads_to"));
  }

  // Footer contains social links
  if (features.hasFooter && features.hasSocialLinks) {
    edges.push(edge("footer", "social_links", "contains"));
  }

  // Footer is always located last
  if (features.hasFooter) {
    const lastContentNode = nodes.filter(n => n.id !== "footer" && n.id !== "navigation").pop();
    if (lastContentNode) {
      edges.push(edge(lastContentNode.id, "footer", "located_before"));
    }
  }

  return { nodes, edges };
}
