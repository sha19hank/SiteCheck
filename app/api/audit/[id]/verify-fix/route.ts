import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { SupabaseJobRepository } from "@/lib/jobs";
import { assertSafeUrl, UnsafeUrlError } from "@/lib/security/url-guard";
import { canAccessAudit, isDevUnlockEnabled } from "@/lib/security/entitlements";
import { ANON_COOKIE_NAME, verifySignedAnonCookie, getAnonCookieSecret } from "@/lib/auth/anon-cookie";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const body = await req.json() as { ruleId?: string; affectedUrls?: string[] };
    const ruleId = body.ruleId?.trim();
    if (!ruleId) {
      return NextResponse.json({ error: "ruleId is required" }, { status: 400 });
    }

    const supabase = await createServiceClient();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
    const { data: audit, error } = await supabase
      .from("audits")
      .select("id, user_id, anon_token_hash, is_public, url, domain, is_paid, share_token")
      .eq(isUuid ? "id" : "share_token", id)
      .single();

    if (error || !audit) {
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
        auditUserId: audit.user_id ?? null,
        auditAnonTokenHash: audit.anon_token_hash ?? null,
        isPublic: Boolean(audit.is_public),
        requestedByUuid: isUuid,
        callerUserId: user?.id ?? null,
        callerAnonTokenHash: anonCheck.valid ? anonCheck.tokenHash : null,
        hasMatchingShareToken: !isUuid && audit.share_token === id,
      })
    ) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    if (!audit.is_paid && !isDevUnlockEnabled()) {
      return NextResponse.json(
        { error: "Verify Fix requires an unlocked report or active subscription." },
        { status: 403 }
      );
    }

    const candidateUrls = (body.affectedUrls ?? [audit.url]).slice(0, 10);
    for (const target of candidateUrls) {
      try {
        await assertSafeUrl(target);
      } catch (err) {
        return NextResponse.json(
          { error: err instanceof UnsafeUrlError ? err.message : "Invalid target URL" },
          { status: 400 }
        );
      }
    }

    const repo = new SupabaseJobRepository(supabase);
    const job = await repo.enqueue({
      auditId: audit.id,
      kind: "verify_fix",
      payload: {
        url: audit.url,
        domain: audit.domain,
        pageLimit: Math.min(10, candidateUrls.length),
      },
    });

    return NextResponse.json(
      {
        ok: true,
        jobId: job.id,
        auditId: audit.id,
        ruleId,
        targetCount: candidateUrls.length,
        status: "queued",
      },
      { status: 202 }
    );
  } catch (err) {
    console.error("Verify fix enqueue error:", err);
    return NextResponse.json({ error: "Unable to queue verify-fix check" }, { status: 500 });
  }
}
