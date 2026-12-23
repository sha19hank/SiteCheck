import { CanonicalFinding, WebsiteUnderstanding, GrowthReportResult } from "../../../types";

/**
 * Deterministic Growth Report Generator (zero LLM calls per v3.1 policy).
 */
export async function generateGrowthReport(
  understanding: WebsiteUnderstanding,
  findings: CanonicalFinding[]
): Promise<GrowthReportResult> {
  // Only process high and medium severity findings to focus on true growth levers
  const actionableFindings = findings.filter(f => f.severity === "high" || f.severity === "medium").slice(0, 8);

  const insights = actionableFindings.map(f => ({
    title: f.title,
    impact: (f.severity === "high" || f.severity === "critical" ? "high" : "medium") as "high" | "medium" | "low",
    confidence: 1,
    detected: f.description || "Issue detected by deterministic checks.",
    evidence: f.evidence?.length ? f.evidence : [f.title],
    findingContext: f.description || f.title,
    understandingContext: `Deterministic context for ${understanding.businessModel}`,
    whyItMatters: "This observation may affect visitor understanding, trust, or task completion.",
    recommendedAction: "Review and address the identified issue based on site purpose and best practices."
  }));

  return {
    data: {
      readinessScore: Math.max(0, Math.min(100, 100 - actionableFindings.length * 10)),
      insights
    },
    log: {
      step: "growth_engine",
      status: "Success",
      fallbackUsed: false,
      aiStatus: "AI_DISABLED",
    }
  };
}
