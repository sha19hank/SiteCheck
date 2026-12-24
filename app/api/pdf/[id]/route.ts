import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { generateV3PDFReport } from "@/lib/pdf/v3-report-pdf";
import { generatePDFReport } from "@/lib/pdf/generator";
import { canAccessAudit, isDevUnlockEnabled } from "@/lib/security/entitlements";
import { normalizeFixTrackerMap } from "@/lib/audit/fix-tracker";
import { ANON_COOKIE_NAME, verifySignedAnonCookie, getAnonCookieSecret } from "@/lib/auth/anon-cookie";
import type { PartialReport, SectionInsight } from "@/types";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createServiceClient();

  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
    const { data, error } = await supabase
      .from("audits")
      .select("*")
      .eq(isUuid ? "id" : "share_token", id)
      .single();

    if (error || !data) {
      return NextResponse.json({ success: false, stage: "DATABASE", reason: "Audit not found." }, { status: 404 });
    }

    const userClient = await createClient();
    const { data: { user } } = await userClient.auth.getUser();
    const anonCheck = verifySignedAnonCookie(
      req.cookies.get(ANON_COOKIE_NAME)?.value,
      getAnonCookieSecret()
    );
    if (
      !canAccessAudit({
        auditUserId: data.user_id ?? null,
        auditAnonTokenHash: data.anon_token_hash ?? null,
        isPublic: Boolean(data.is_public),
        requestedByUuid: isUuid,
        callerUserId: user?.id ?? null,
        callerAnonTokenHash: anonCheck.valid ? anonCheck.tokenHash : null,
        hasMatchingShareToken: !isUuid && data.share_token === id,
      })
    ) {
      return NextResponse.json({ success: false, stage: "AUTH", reason: "Access denied." }, { status: 403 });
    }

    // Server-side entitlement check: never export locked reports (dev flag ignored in prod)
    if (!data.is_paid && !isDevUnlockEnabled()) {
      return NextResponse.json(
        { success: false, stage: "ENTITLEMENT", reason: "PDF export requires an unlocked report or active subscription." },
        { status: 403 }
      );
    }

    const search = req.nextUrl.searchParams;
    const brandName = search.get("brandName")?.trim().slice(0, 48) || undefined;
    const brandColor = search.get("brandColor")?.trim() || undefined;
    const footerText = search.get("footerText")?.trim().slice(0, 80) || undefined;

    let pdfBuffer: Buffer;
    if (data.technical_health) {
      const wu = data.website_understanding ?? null;
      const understanding = wu
        ? {
            websiteType: data.website_type || wu.websiteType || "unknown",
            primaryGoal: wu.primaryGoal || "Unknown",
            targetAudience: wu.targetAudience || "General Audience",
            businessModel: wu.businessModel || "Unknown",
            primaryCTA: wu.conversion?.primaryCTA ?? null,
            journeySteps: Array.isArray(wu.userJourney?.steps)
              ? wu.userJourney.steps.map((s: { label?: string }) => s.label).filter(Boolean).slice(0, 6)
              : [],
            confidence: typeof wu.confidence === "number" ? wu.confidence : (data.classification_confidence ?? 0),
          }
        : null;

      const { data: pageRows } = await supabase
        .from("audit_pages")
        .select("url, status, depth, ttfb_ms, facts")
        .eq("audit_id", data.id)
        .order("depth", { ascending: true })
        .limit(50);

      pdfBuffer = await generateV3PDFReport({
        domain: data.domain,
        url: data.url,
        createdAt: data.created_at,
        pagesCrawled: data.pages_crawled ?? 1,
        pagesDiscovered: data.pages_discovered ?? 1,
        technicalHealth: data.technical_health,
        psiRich: data.psi_rich ?? null,
        cruxData: data.crux_data ?? null,
        understanding,
        experienceScores: data.scores
          ? {
              overall: data.scores.overall ?? 0,
              trust: data.scores.trust?.score ?? 0,
              clarity: data.scores.clarity?.score ?? 0,
              conversion: data.scores.conversion?.score ?? 0,
            }
          : null,
        experienceReport: wu?.experienceReport ?? null,
        fixTracker: normalizeFixTrackerMap(wu?.fixTracker),
        pages: (pageRows ?? []).map(r => ({
          url: r.url,
          status: r.status,
          depth: r.depth,
          title: r.facts?.title ?? null,
          wordCount: r.facts?.bodyWordCount ?? 0,
          ttfbMs: r.ttfb_ms,
        })),
        evidenceTotal: data.evidence_graph?.metadata?.totalEvidence ?? 0,
        evidenceSample: Array.isArray(data.evidence_graph?.evidence)
          ? data.evidence_graph.evidence.slice(0, 30).map((e: Record<string, unknown>) => ({
              id: String(e.id || ""),
              category: String(e.category || ""),
              title: String(e.title || ""),
              confidence: typeof e.confidence === "number" ? e.confidence : undefined,
            }))
          : [],
        engineVersion: data.engine_version || "2.0.0",
        whiteLabel: { brandName, brandColor, footerText },
      });
    } else {
      // Legacy audit fallback (still portable @react-pdf/renderer — zero Puppeteer!)
      const ai = data.ai_report;
      const legacyReport: PartialReport = {
        domain: data.domain,
        url: data.url,
        scores: data.scores,
        consultantSummary: ai?.consultantSummary || "",
        overallNarrative: ai?.overallNarrative || "",
        quickWins: ai?.quickWins || [],
        sectionInsights: {
          performance: ai?.sectionInsights?.find((s: SectionInsight) => s.dimension === "performance") ?? null,
          trust: ai?.sectionInsights?.find((s: SectionInsight) => s.dimension === "trust") ?? null,
          clarity: ai?.sectionInsights?.find((s: SectionInsight) => s.dimension === "clarity") ?? null,
          conversion: ai?.sectionInsights?.find((s: SectionInsight) => s.dimension === "conversion") ?? null,
        },
        isPaid: true,
        createdAt: data.created_at,
      };
      pdfBuffer = await generatePDFReport(legacyReport, data.share_token);
    }

    const safeDomain = data.domain?.replace(/[^a-zA-Z0-9.-]/g, "_") || "website";
    const filename = `${safeDomain}-audit-report.pdf`;

    return new NextResponse(pdfBuffer as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch (err) {
    console.error("PDF Export failed:", err);
    return NextResponse.json(
      { success: false, stage: "PDF_GENERATION", reason: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
