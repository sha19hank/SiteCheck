// ═══════════════════════════════════════════════════════════════════════════════
// Deterministic Experience & Conversion Rules (Sprint P4.2)
//
// 14 evidence-backed UX checks tailored to the site's KnowledgeProfile.
// Every finding states concrete measured proof + copy-paste fixPrompt.
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExperienceFinding, ExperienceInput, ExperienceLevel, ExperiencePillar, ExperienceStatus, KnowledgeProfile } from "./types.ts";

const GENERIC_H1_RE = /^(welcome|home|hello|untitled|app|vite|next\.?js|react app|my site|coming soon|hi there)[!. ]*$/i;
const WEAK_CTA_RE = /^(submit|send message|click here|learn more|read more|ok|go|button)$/i;

interface ExpRule {
  ruleId: string;
  pillar: ExperiencePillar;
  level: ExperienceLevel;
  title: string;
  whyItMatters: string;
  fix: string;
  fixPrompt: string;
  relevance: (p: KnowledgeProfile) => "high" | "medium" | "low";
  evaluate: (i: ExperienceInput, p: KnowledgeProfile) => { status: ExperienceStatus; observation: string };
}

export const EXPERIENCE_RULES: ExpRule[] = [
  // ── CLARITY ────────────────────────────────────────────────────────────────
  {
    ruleId: "exp.hero_headline_specificity",
    pillar: "clarity",
    level: "warning",
    title: "Hero headline communicates a specific value proposition",
    whyItMatters: "First-time visitors decide in seconds whether a page solves their problem; vague or missing headlines drive immediate bounces.",
    fix: "Lead with one clear H1 naming who the product is for and the concrete outcome (avoid generic 'Welcome' or empty headings).",
    fixPrompt: "Rewrite the hero <h1> so it states clearly who this product is for and what concrete outcome they get in under 12 words.",
    relevance: () => "high",
    evaluate: (i) => {
      if (i.isJsShell && i.h1s.length === 0) {
        return { status: "unknown", observation: "Initial HTML is a client-rendered JS shell with no server-rendered <h1>." };
      }
      if (i.h1s.length === 0) {
        return { status: "fail", observation: "No visible <h1> headline found on the page." };
      }
      const h1 = i.h1s[0].trim();
      if (GENERIC_H1_RE.test(h1) || h1.length < 10) {
        return { status: "warn", observation: `Primary <h1> is overly generic or short: "${h1}".` };
      }
      return { status: "pass", observation: `Clear primary <h1> present: "${h1.slice(0, 80)}".` };
    },
  },
  {
    ruleId: "exp.value_prop_meta",
    pillar: "clarity",
    level: "warning",
    title: "Clear summary shown in search & link previews",
    whyItMatters: "Missing meta description or Open Graph tags make shared links look bare and lower click-through trust on Slack, X, and Google.",
    fix: "Add a crisp meta description (50–160 chars) plus og:title, og:description, and og:image.",
    fixPrompt: "Add a tailored <meta name='description'> (120–155 chars) and Open Graph tags (og:title, og:description, og:image) describing what this site offers.",
    relevance: () => "high",
    evaluate: (i) => {
      if (!i.metaDescription && !i.hasOpenGraph) {
        return { status: "fail", observation: "Both meta description and Open Graph preview tags are missing." };
      }
      if (!i.metaDescription || !i.hasOpenGraph) {
        return { status: "warn", observation: `${!i.metaDescription ? "Meta description" : "Open Graph tags"} missing.` };
      }
      return { status: "pass", observation: `Meta description (${i.metaDescription.length} chars) and Open Graph tags are configured.` };
    },
  },
  {
    ruleId: "exp.scannable_structure",
    pillar: "clarity",
    level: "notice",
    title: "Page uses scannable subheadings (H2s)",
    whyItMatters: "Visitors skim before reading; pages with zero H2 sections feel like a wall of text or an incomplete landing page.",
    fix: "Break the page into clear sections with descriptive H2 headings (How it works, Features, Pricing/Offer, Proof, FAQ).",
    fixPrompt: "Structure this landing page into scannable sections using semantic <h2> headings (Problem, Solution, Proof, Pricing/CTA, FAQ).",
    relevance: (p) => (p.minReadableWords >= 150 ? "medium" : "low"),
    evaluate: (i) => {
      if (i.isJsShell && i.wordCount < 25) {
        return { status: "unknown", observation: "Skipped on empty JS shell — render HTML server-side for accurate structure analysis." };
      }
      if (i.h2Count === 0) {
        return { status: "warn", observation: `Found 0 <h2> subheadings across ${i.wordCount} readable words.` };
      }
      return { status: "pass", observation: `Structured with ${i.h2Count} <h2> subheading(s).` };
    },
  },
  {
    ruleId: "exp.copy_depth",
    pillar: "clarity",
    level: "warning",
    title: "Sufficient explanatory copy for first-time visitors",
    whyItMatters: "Too little visible text leaves buyers guessing how the product works, who it's for, and why they should trust it.",
    fix: "Aim for clear, concise copy explaining the core benefit, how it works in 3 steps, and what happens after clicking the CTA.",
    fixPrompt: "Add concise explanatory landing-page copy covering the core problem, 3-step 'How it works', key benefits, and expected next step.",
    relevance: (p) => (p.siteType === "saas" || p.siteType === "marketplace" ? "high" : "medium"),
    evaluate: (i, p) => {
      if (i.isJsShell && i.wordCount < 25) {
        return { status: "warn", observation: `Only ${i.wordCount} word(s) visible in raw HTML (client-rendered SPA shell).` };
      }
      if (i.wordCount < p.minReadableWords) {
        return { status: "warn", observation: `Found ${i.wordCount} readable words (target >= ${p.minReadableWords} for ${p.label}).` };
      }
      return { status: "pass", observation: `${i.wordCount} readable words match expectations for ${p.label}.` };
    },
  },

  // ── NAVIGATION ─────────────────────────────────────────────────────────────
  {
    ruleId: "exp.nav_density",
    pillar: "navigation",
    level: "notice",
    title: "Balanced top-level navigation",
    whyItMatters: "Too few links hide key evaluation pages (pricing, about, contact); too many links dilute attention from the primary action.",
    fix: "Aim for a focused top navigation bar pointing only to your highest-intent pages plus one clear CTA.",
    fixPrompt: "Refine the header <nav> to 4–7 clear top-level links focused on evaluation pages plus one primary CTA button on the right.",
    relevance: () => "medium",
    evaluate: (i, p) => {
      const [min, max] = p.idealNavRange;
      if (i.navLinks.length === 0) {
        return { status: "warn", observation: "No top-level navigation links detected." };
      }
      if (i.navLinks.length > max) {
        return { status: "warn", observation: `Navigation contains ${i.navLinks.length} links (crowded; ideal ${min}–${max} for ${p.label}).` };
      }
      if (i.navLinks.length < min) {
        return { status: "pass", observation: `Compact top navigation with ${i.navLinks.length} link(s) (typical range ${min}–${max} for ${p.label}).` };
      }
      return { status: "pass", observation: `Top navigation has ${i.navLinks.length} link(s) (ideal ${min}–${max} for ${p.label}).` };
    },
  },
  {
    ruleId: "exp.footer_present",
    pillar: "navigation",
    level: "notice",
    title: "Persistent footer with orientation & legal links",
    whyItMatters: "Evaluators scroll straight to the footer to verify legitimacy (About, Contact, Privacy, Terms, Social).",
    fix: "Add a clean <footer> containing contact, legal (Privacy/Terms), and primary section links.",
    fixPrompt: "Add a clean site footer with organized links for Product/Pages, Company (About/Contact), Legal (Privacy/Terms), and social profiles.",
    relevance: () => "medium",
    evaluate: (i) =>
      i.hasFooter
        ? { status: "pass", observation: "Footer element present on the page." }
        : { status: "warn", observation: "No <footer> landmark detected." },
  },
  {
    ruleId: "exp.pricing_discoverable",
    pillar: "navigation",
    level: "warning",
    title: "Pricing or offer clearly discoverable",
    whyItMatters: "For SaaS, marketplaces, and stores, hiding pricing creates friction and drops high-intent evaluators.",
    fix: "Add a Pricing link in the top navigation or display clear tier/ticket pricing on the homepage.",
    fixPrompt: "Expose transparent pricing or plan tiers via a top-nav 'Pricing' link and a clear homepage summary showing what users get for free vs paid.",
    relevance: (p) => (p.expectsPricing ? "high" : "low"),
    evaluate: (i, p) => {
      if (!p.expectsPricing) {
        return { status: "pass", observation: `Pricing section is optional for ${p.label}.` };
      }
      const inNav = i.navLinks.some(l => /pric|plan|ticket|fee/i.test(l));
      if (i.hasPricing || inNav) {
        return { status: "pass", observation: `Pricing/offer signal detected (${i.hasPricing ? "page content" : "nav link"}).` };
      }
      return { status: "warn", observation: `No pricing section or nav link detected on this ${p.label}.` };
    },
  },

  // ── CONVERSION ─────────────────────────────────────────────────────────────
  {
    ruleId: "exp.primary_cta_clarity",
    pillar: "conversion",
    level: "warning",
    title: "Strong, specific primary call-to-action",
    whyItMatters: "Generic button labels ('Submit', 'Send Message', 'Click here') don't communicate value or lower hesitation to click.",
    fix: "Replace generic CTA text with an action + outcome verb tailored to your site.",
    fixPrompt: "Replace vague CTA labels (like 'Submit' or 'Send Message') with an action-specific primary CTA such as 'Get started free', 'Browse events', or 'Book a demo'.",
    relevance: () => "high",
    evaluate: (i, p) => {
      if (!i.primaryCTA) {
        return i.isJsShell
          ? { status: "unknown", observation: "No CTA detected in initial JS-shell HTML." }
          : { status: "fail", observation: "No primary CTA button or link detected." };
      }
      if (WEAK_CTA_RE.test(i.primaryCTA.trim())) {
        return {
          status: "warn",
          observation: `Primary CTA reads "${i.primaryCTA}" — generic label. Stronger examples: ${p.strongCtaExamples.slice(0, 3).join(", ")}.`,
        };
      }
      return { status: "pass", observation: `Clear primary CTA detected: "${i.primaryCTA}".` };
    },
  },
  {
    ruleId: "exp.cta_competition",
    pillar: "conversion",
    level: "notice",
    title: "Focused CTA hierarchy (no competing clutter)",
    whyItMatters: "Presenting too many equal-weight actions fragments visitor focus and weakens click-through on the main goal.",
    fix: "Keep one visually dominant primary CTA and demote secondary links to outline/text styles.",
    fixPrompt: "Audit all homepage buttons and style only ONE primary conversion action as a solid filled button; demote secondary actions to subtle links or outline buttons.",
    relevance: () => "medium",
    evaluate: (i) => {
      if (i.ctaTexts.length >= 7) {
        return { status: "warn", observation: `Detected ${i.ctaTexts.length} CTA-styled controls competing on the page.` };
      }
      return { status: "pass", observation: `Detected ${i.ctaTexts.length} CTA control(s) — manageable hierarchy.` };
    },
  },
  {
    ruleId: "exp.form_friction",
    pillar: "conversion",
    level: "notice",
    title: "Low-friction lead/signup forms",
    whyItMatters: "Every extra required field lowers form completion rates, especially on mobile.",
    fix: "Trim forms down to essential fields (e.g., email only for waitlists, name+email+message for inquiries).",
    fixPrompt: "Simplify the homepage form to ask only for the minimum required fields and move optional questions to after submission.",
    relevance: () => "medium",
    evaluate: (i) => {
      if (i.formCount === 0) {
        return { status: "pass", observation: "No bloated inline form detected." };
      }
      if (i.formFieldCount >= 6) {
        return { status: "warn", observation: `Form contains ${i.formFieldCount} input fields — consider trimming optional fields.` };
      }
      return { status: "pass", observation: `Form has ${i.formFieldCount} input field(s) (low friction).` };
    },
  },

  // ── TRUST ──────────────────────────────────────────────────────────────────
  {
    ruleId: "exp.social_proof",
    pillar: "trust",
    level: "warning",
    title: "Social proof / testimonials visible",
    whyItMatters: "Skeptical first-time visitors look for proof that real people already use and trust the site before signing up or paying.",
    fix: "Add 2–3 real customer/organizer quotes, usage stats, or partner logos near your main CTA.",
    fixPrompt: "Add a compact social-proof section right above or below the primary CTA with real customer/organizer quotes or honest usage metrics (never invent fake testimonials).",
    relevance: (p) => (p.expectsTestimonials ? "high" : "low"),
    evaluate: (i, p) => {
      if (!p.expectsTestimonials) {
        return { status: "pass", observation: `Testimonials are optional for ${p.label}.` };
      }
      if (i.hasTestimonials || i.hasTrustBadges) {
        return { status: "pass", observation: `Trust/social-proof signal found (${i.hasTestimonials ? "testimonials/reviews" : "trust badges"}).` };
      }
      return { status: "warn", observation: `No testimonials, reviews, or trust badges detected on this ${p.label}.` };
    },
  },
  {
    ruleId: "exp.privacy_legitimacy",
    pillar: "trust",
    level: "warning",
    title: "Privacy Policy link visible",
    whyItMatters: "Users hesitate to enter emails, sign up, or pay on sites without a visible Privacy Policy (also required by payment gateways).",
    fix: "Link a clear, plain-English Privacy Policy in the site footer.",
    fixPrompt: "Create a clean /privacy page and link it clearly from the site footer next to Terms of Service.",
    relevance: (p) => (p.expectsPrivacyLink ? "high" : "low"),
    evaluate: (i, p) => {
      if (!p.expectsPrivacyLink) {
        return { status: "pass", observation: `Privacy link is lower priority for ${p.label}.` };
      }
      return i.hasPrivacyPolicy
        ? { status: "pass", observation: "Privacy Policy link detected." }
        : { status: "warn", observation: "No Privacy Policy link detected in page HTML." };
    },
  },
  {
    ruleId: "exp.contact_reachability",
    pillar: "trust",
    level: "notice",
    title: "Real contact or support path available",
    whyItMatters: "Being able to reach a real human dramatically increases buyer confidence — especially for newer SaaS and booking sites.",
    fix: "Add a visible contact email, contact page, or support link in the footer.",
    fixPrompt: "Add a clear support/contact email or /contact link in the footer so visitors can verify a real team stands behind the site.",
    relevance: (p) => (p.expectsContactPath ? "medium" : "low"),
    evaluate: (i, p) => {
      if (i.hasContactForm || i.hasEmail || i.hasPhone || i.navLinks.some(l => /contact|support/i.test(l))) {
        return { status: "pass", observation: "Contact/support path detected." };
      }
      if (!p.expectsContactPath) {
        return { status: "pass", observation: `Contact path is optional for ${p.label}.` };
      }
      return { status: "warn", observation: "No contact link, form, email, or phone detected." };
    },
  },
  {
    ruleId: "exp.about_identity",
    pillar: "trust",
    level: "notice",
    title: "About / team context linked",
    whyItMatters: "Especially on new indie projects, showing who built the site removes 'sketchy/abandoned app' doubt.",
    fix: "Link an /about page explaining who runs the product and how to reach you.",
    fixPrompt: "Add a concise /about page introducing the team/maker behind the product and link it from the footer or header navigation.",
    relevance: (p) => (p.expectsAboutPage ? "medium" : "low"),
    evaluate: (i) =>
      i.hasAboutPage || i.hasSocialLinks
        ? { status: "pass", observation: `Identity signal present (${i.hasAboutPage ? "About link" : "social profiles"}).` }
        : { status: "warn", observation: "Neither an About link nor social profile links were detected." },
  },
];

export function evaluateExperienceRules(input: ExperienceInput, profile: KnowledgeProfile): ExperienceFinding[] {
  return EXPERIENCE_RULES.map(rule => {
    const res = rule.evaluate(input, profile);
    return {
      id: `exp.${rule.ruleId}`,
      ruleId: rule.ruleId,
      pillar: rule.pillar,
      level: rule.level,
      status: res.status,
      title: rule.title,
      observation: res.observation,
      whyItMatters: rule.whyItMatters,
      fix: rule.fix,
      fixPrompt: rule.fixPrompt,
      profileRelevance: rule.relevance(profile),
    };
  });
}
