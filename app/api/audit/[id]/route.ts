import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import {
  filterConsultantReport,
  filterSectionInsights,
  filterTechnicalHealth,
  filterPsiRich,
  canAccessAudit,
  isDevUnlockEnabled,
} from "@/lib/security/entitlements";
import { normalizeFixTrackerMap } from "@/lib/audit/fix-tracker";
import type { PartialReport } from "@/types";

import {
  ANON_COOKIE_NAME,
  verifySignedAnonCookie,
  getAnonCookieSecret,
} from "@/lib/auth/anon-cookie";

export async function GET(
  req: NextRequest,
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

  // Strict privacy: never expose another user's report by guessed UUID or unshared link
  const userClient = await createClient();
  const { data: { user } } = await userClient.auth.getUser();
  const anonCheck = verifySignedAnonCookie(
    req.cookies.get(ANON_COOKIE_NAME)?.value,
    getAnonCookieSecret()
  );
  const allowed = canAccessAudit({
    auditUserId: data.user_id ?? null,
    auditAnonTokenHash: data.anon_token_hash ?? null,
    isPublic: Boolean(data.is_public),
    requestedByUuid: isUuid,
    callerUserId: user?.id ?? null,
    callerAnonTokenHash: anonCheck.valid ? anonCheck.tokenHash : null,
    hasMatchingShareToken: !isUuid && data.share_token === id,
  });
  if (!allowed) {
    return NextResponse.json({ error: "You do not have access to this report" }, { status: 403 });
  }

  const devUnlocked = !data.is_paid && isDevUnlockEnabled();
  const isPaid = Boolean(data.is_paid) || devUnlocked;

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

  // Paid-only compact Page Explorer rows from multi-page crawl
  let pages: Array<Record<string, unknown>> = [];
  if (isPaid) {
    const { data: pageRows } = await supabase
      .from("audit_pages")
      .select("url, final_url, status, depth, source, rendered_with_browser, redirect_count, ttfb_ms, facts, error")
      .eq("audit_id", data.id)
      .order("depth", { ascending: true })
      .limit(500);

    if (pageRows && pageRows.length > 0) {
      const inboundCounts = new Map<string, number>();
      for (const row of pageRows) {
        const links = Array.isArray(row.facts?.internalLinks) ? row.facts.internalLinks as string[] : [];
        for (const target of links) {
          if (target !== row.url) inboundCounts.set(target, (inboundCounts.get(target) ?? 0) + 1);
        }
      }
      pages = pageRows.map(row => {
        const inboundCount = inboundCounts.get(row.url) ?? 0;
        const internalLinks = Array.isArray(row.facts?.internalLinks) ? row.facts.internalLinks : [];
        return {
          url: row.url,
          finalUrl: row.final_url,
          status: row.status,
          depth: row.depth,
          source: row.source,
          title: row.facts?.title ?? null,
          wordCount: row.facts?.bodyWordCount ?? 0,
          ttfbMs: row.ttfb_ms,
          redirectCount: row.redirect_count ?? 0,
          inboundCount,
          outboundCount: internalLinks.length,
          isOrphan: row.depth > 0 && row.source !== "seed" && inboundCount === 0,
          renderedWithBrowser: Boolean(row.rendered_with_browser),
          missingAltCount: row.facts?.missingAltCount ?? 0,
          emptyAnchorCount: row.facts?.emptyAnchorCount ?? 0,
          error: row.error ?? null,
        };
      });
    }
  }

  const response: any = {
    report,
    auditId:     data.id,
    shareToken:  data.share_token,
    devUnlocked,
    screenshots: data.screenshot_data ?? null,
    technicalHealth: filterTechnicalHealth(data.technical_health, isPaid, wu?.experienceReport ?? null),
    psiRich: filterPsiRich(data.psi_rich, isPaid),
    cruxData: isPaid ? (data.crux_data ?? null) : null,
    experienceReport: isPaid ? (wu?.experienceReport ?? null) : null,
    fixTracker: isPaid ? normalizeFixTrackerMap(wu?.fixTracker) : {},
    pages,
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
