import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { buildFindingsCsv, buildPagesCsv } from "@/lib/export/csv";
import { isDevUnlockEnabled } from "@/lib/security/entitlements";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const exportType = req.nextUrl.searchParams.get("type") === "pages" ? "pages" : "findings";

  try {
    const supabase = await createServiceClient();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
    const { data, error } = await supabase
      .from("audits")
      .select("id, domain, is_paid, technical_health")
      .eq(isUuid ? "id" : "share_token", id)
      .single();

    if (error || !data) {
      return NextResponse.json({ error: "Audit not found" }, { status: 404 });
    }

    if (!data.is_paid && !isDevUnlockEnabled()) {
      return NextResponse.json(
        { error: "CSV export requires an unlocked report or active subscription." },
        { status: 403 }
      );
    }

    const safeDomain = data.domain?.replace(/[^a-zA-Z0-9.-]/g, "_") || "website";
    let csv = "";
    let filename = `${safeDomain}-${exportType}.csv`;

    if (exportType === "pages") {
      const { data: rows } = await supabase
        .from("audit_pages")
        .select("url, status, depth, source, rendered_with_browser, redirect_count, ttfb_ms, facts")
        .eq("audit_id", data.id)
        .order("depth", { ascending: true })
        .limit(500);

      csv = buildPagesCsv(
        (rows ?? []).map(r => ({
          url: r.url,
          status: r.status,
          depth: r.depth,
          source: r.source,
          title: r.facts?.title ?? "",
          wordCount: r.facts?.bodyWordCount ?? 0,
          ttfbMs: r.ttfb_ms,
          redirectCount: r.redirect_count ?? 0,
          missingAltCount: r.facts?.missingAltCount ?? 0,
          emptyAnchorCount: r.facts?.emptyAnchorCount ?? 0,
          renderedWithBrowser: Boolean(r.rendered_with_browser),
        }))
      );
    } else {
      const findings = Array.isArray(data.technical_health?.findings) ? data.technical_health.findings : [];
      csv = buildFindingsCsv(findings);
    }

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("CSV export error:", err);
    return NextResponse.json({ error: "Unable to export CSV" }, { status: 500 });
  }
}
