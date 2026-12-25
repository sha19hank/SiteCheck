import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { buildFindingsCsv, buildPagesCsv } from "@/lib/export/csv";
import { experienceFindingToUnifiedFinding } from "@/lib/audit/experience-engine/scores";
import { canAccessAudit, isDevUnlockEnabled } from "@/lib/security/entitlements";
import { ANON_COOKIE_NAME, verifySignedAnonCookie, getAnonCookieSecret } from "@/lib/auth/anon-cookie";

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
      .select("id, user_id, anon_token_hash, is_public, share_token, url, domain, is_paid, technical_health, website_understanding")
      .eq(isUuid ? "id" : "share_token", id)
      .single();

    if (error || !data) {
      return NextResponse.json({ error: "Audit not found" }, { status: 404 });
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
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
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
      const techFindings = Array.isArray(data.technical_health?.findings) ? data.technical_health.findings : [];
      const seenRuleIds = new Set(techFindings.map((f: { ruleId?: string }) => f.ruleId));
      const expFindings = Array.isArray(data.website_understanding?.experienceReport?.findings)
        ? data.website_understanding.experienceReport.findings
            .filter((ef: { status?: string; ruleId?: string }) => (ef.status === "fail" || ef.status === "warn") && !seenRuleIds.has(ef.ruleId))
            .map((ef: Parameters<typeof experienceFindingToUnifiedFinding>[0]) =>
              experienceFindingToUnifiedFinding(ef, data.url, data.technical_health?.framework ?? null)
            )
        : [];
      csv = buildFindingsCsv([...techFindings, ...expFindings]);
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
