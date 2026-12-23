import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import {
  filterConsultantReport,
  filterSectionInsights,
  filterTechnicalHealth,
  filterPsiRich,
} from "@/lib/security/entitlements";
import type { PartialReport } from "@/types";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createServiceClient();

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);

  let query = supabase.from("audits").select("*");
  if (isUuid) {
    query = query.eq("id", id);
  } else {
    query = query.eq("share_token", id);
  }

  const { data, error } = await query.single();

  if (error || !data) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }

  const isPaid = Boolean(data.is_paid);

  const report: PartialReport = {
    domain: data.domain,
    url: data.url,
    scores: data.scores,
    consultantSummary: data.ai_report?.consultantSummary || "",
    overallNarrative: data.ai_report?.overallNarrative || "",
    quickWins: data.ai_report?.quickWins || [],
    sectionInsights: filterSectionInsights(data.ai_report?.sectionInsights, isPaid),
    isPaid,
    createdAt: data.created_at,
    aiAvailable: data.ai_available,
    fallbackUsed: data.fallback_used,
    aiFailureReasonCode: data.ai_failure_reason_code,
    aiFailureReasonMessage: data.ai_failure_reason_message,
    auditConfidence: data.audit_confidence,
    scrapeDiagnostics: data.scrape_diagnostics,
    consultantReport: filterConsultantReport(data.consultant_report, isPaid) ?? undefined,
  };

  const wu = data.website_understanding ?? null;
  const understandingSummary = wu
    ? {
        websiteType: data.website_type || wu.websiteType || "unknown",
        primaryGoal: wu.primaryGoal || "Unknown",
        targetAudience: wu.targetAudience || "General Audience",
        businessModel: wu.businessModel || "Unknown",
        primaryCTA: wu.conversion?.primaryCTA ?? null,
        journeyType: wu.userJourney?.journeyType ?? null,
        journeySteps: Array.isArray(wu.userJourney?.steps)
          ? wu.userJourney.steps.map((s: { label?: string }) => s.label).filter(Boolean).slice(0, 6)
          : [],
        confidence: typeof wu.confidence === "number" ? wu.confidence : (data.classification_confidence ?? 0),
        userCorrectedType: wu.userCorrectedType ?? null,
        userCorrectedGoal: wu.userCorrectedGoal ?? null,
      }
    : null;

  const response: any = {
    report,
    auditId:     data.id,
    shareToken:  data.share_token,
    screenshots: data.screenshot_data ?? null,
    technicalHealth: filterTechnicalHealth(data.technical_health, isPaid),
    psiRich: filterPsiRich(data.psi_rich, isPaid),
    cruxData: isPaid ? (data.crux_data ?? null) : null,
    understandingSummary,
    scanScope: {
      pagesDiscovered: data.pages_discovered ?? 1,
      pagesCrawled: data.pages_crawled ?? 1,
      pageLimit: data.page_limit ?? 1,
      status: data.status ?? "completed",
    },
    evidenceSummary: isPaid && data.evidence_graph
      ? {
          totalEvidence: data.evidence_graph.metadata?.totalEvidence ?? 0,
          coverage: data.evidence_graph.coverage ?? null,
          sample: Array.isArray(data.evidence_graph.evidence)
            ? data.evidence_graph.evidence.slice(0, 30).map((e: Record<string, unknown>) => ({
                id: e.id,
                category: e.category,
                type: e.type,
                title: e.title,
                confidence: e.confidence,
                sources: e.sources,
              }))
            : [],
        }
      : null,
  };

  if (process.env.NODE_ENV === "development") {
    response.debugData = {
      timing: data.execution_timing,
      aiFailures: data.ai_logs,
      classification: {
        websiteType: data.website_type,
        confidence: data.classification_confidence,
        categoryScores: data.classification_scores,
        reasoning: data.classification_reasoning?.evidence ? undefined : data.classification_reasoning,
        evidence: data.classification_reasoning?.evidence,
        deterministicScore: data.classification_reasoning?.deterministicScore,
        aiAgreement: data.classification_reasoning?.aiAgreement,
        voteBreakdown: data.classification_reasoning?.voteBreakdown,
      },
      categoryAudit: data.category_audit,
      websiteUnderstanding: data.website_understanding,
      growthReport: data.growth_report,
      consultantReport: data.consultant_report,
      aiAvailable: data.ai_available,
      fallbackUsed: data.fallback_used,
      aiFailureReasonCode: data.ai_failure_reason_code,
      aiFailureReasonMessage: data.ai_failure_reason_message,
      auditConfidence: data.audit_confidence,
      consultantConfidence: data.consultant_report?.reportConfidence,
      scrapeDiagnostics: data.scrape_diagnostics,
      classifierInputPreview: {
        title: data.scraped_data?.title || null,
        navLinks: data.scraped_data?.navLinks || [],
        ctas: data.scraped_data?.ctaTexts || [],
        structuredDataTypes: data.scraped_data?.structuredDataTypes || [],
      },
    };
  }

  return NextResponse.json(response);
}
