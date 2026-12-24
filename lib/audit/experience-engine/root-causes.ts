// ═══════════════════════════════════════════════════════════════════════════════
// Evidence-Backed Root Cause Grouper (Sprint P4.2)
//
// Only synthesizes a Root Cause when >= 2 failing/warning symptoms point to the
// same underlying structural cause. Zero speculative guessing.
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExperienceFinding, ExperienceRootCause } from "./types.ts";

function isIssue(f: ExperienceFinding): boolean {
  return f.status === "fail" || f.status === "warn";
}

export function detectRootCauses(findings: ExperienceFinding[], isJsShell: boolean): ExperienceRootCause[] {
  const byRule = new Map(findings.map(f => [f.ruleId, f]));
  const causes: ExperienceRootCause[] = [];

  // 1. Unrendered / Thin Client-Side SPA Shell
  const spaSignals = ["exp.hero_headline_specificity", "exp.copy_depth", "exp.scannable_structure", "exp.value_prop_meta"]
    .filter(id => {
      const f = byRule.get(id);
      return f && (isIssue(f) || f.status === "unknown");
    });
  if (isJsShell && spaSignals.length >= 2) {
    causes.push({
      id: "rc.client_only_spa_shell",
      title: "Client-only rendering hides your value prop from crawlers & first-load checks",
      description:
        "Because the initial HTML arrives nearly empty, search engines, link-preview bots, and slow mobile visitors cannot immediately see your headline, copy, or metadata.",
      affectedPillars: ["clarity", "conversion"],
      supportingRuleIds: spaSignals,
      confidence: "high",
    });
  }

  // 2. Trust Deficit on a Commercial / Conversion Site
  const trustIssues = ["exp.social_proof", "exp.privacy_legitimacy", "exp.contact_reachability", "exp.about_identity"]
    .filter(id => {
      const f = byRule.get(id);
      return f && isIssue(f);
    });
  if (trustIssues.length >= 2) {
    causes.push({
      id: "rc.trust_deficit",
      title: "Insufficient legitimacy & trust signals for first-time visitors",
      description:
        "Multiple trust cues are missing at the same time. New visitors asked to sign up or book often hesitate when they cannot verify social proof, privacy policies, or who runs the site.",
      affectedPillars: ["trust", "conversion"],
      supportingRuleIds: trustIssues,
      confidence: trustIssues.length >= 3 ? "high" : "medium",
    });
  }

  // 3. Weak Conversion Guidance
  const convIssues = ["exp.primary_cta_clarity", "exp.cta_competition", "exp.pricing_discoverable", "exp.hero_headline_specificity"]
    .filter(id => {
      const f = byRule.get(id);
      return f && isIssue(f);
    });
  if (convIssues.length >= 2) {
    causes.push({
      id: "rc.weak_conversion_guidance",
      title: "Unclear path from landing headline to primary action",
      description:
        "Visitors lack a single obvious next step because headline specificity, CTA wording, or pricing visibility work against each other.",
      affectedPillars: ["clarity", "conversion", "navigation"],
      supportingRuleIds: convIssues,
      confidence: convIssues.length >= 3 ? "high" : "medium",
    });
  }

  return causes;
}
