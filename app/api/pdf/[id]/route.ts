import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { generateV3PDFReport } from "@/lib/pdf/v3-report-pdf";
import { generatePDFReport } from "@/lib/pdf/generator";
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

    // Server-side entitlement check: never export locked reports
    if (!data.is_paid) {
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
      pdfBuffer = await generateV3PDFReport({
        domain: data.domain,
        url: data.url,
        createdAt: data.created_at,
        pagesCrawled: data.pages_crawled ?? 1,
        pagesDiscovered: data.pages_discovered ?? 1,
        technicalHealth: data.technical_health,
        psiRich: data.psi_rich ?? null,
        cruxData: data.crux_data ?? null,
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
