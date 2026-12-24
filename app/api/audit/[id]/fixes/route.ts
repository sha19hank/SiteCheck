import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { isDevUnlockEnabled } from "@/lib/security/entitlements";
import {
  ANON_COOKIE_NAME,
  verifySignedAnonCookie,
  getAnonCookieSecret,
} from "@/lib/auth/anon-cookie";
import {
  isValidRuleId,
  parseUserFixStatus,
  mergeUserFixUpdate,
  normalizeFixTrackerMap,
} from "@/lib/audit/fix-tracker";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const ip = extractClientIp(req.headers);
  const rate = checkRateLimit(`fix:${ip}`, 40, 10 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = (await req.json()) as { ruleId?: unknown; status?: unknown };
    const ruleId = typeof body.ruleId === "string" ? body.ruleId.trim() : "";
    const status = parseUserFixStatus(body.status);

    if (!isValidRuleId(ruleId)) {
      return NextResponse.json({ error: "Invalid ruleId" }, { status: 400 });
    }
    if (!status) {
      return NextResponse.json(
        { error: "Status must be one of: new, in_progress, fixed" },
        { status: 400 }
      );
    }

    const supabase = await createServiceClient();
    const isUuid = UUID_REGEX.test(id);
    const { data: row, error: fetchErr } = await supabase
      .from("audits")
      .select("id, user_id, anon_token_hash, is_paid, website_understanding")
      .eq(isUuid ? "id" : "share_token", id)
      .single();

    if (fetchErr || !row) {
      return NextResponse.json({ error: "Audit not found" }, { status: 404 });
    }

    // Strict mutation auth: only the owning user, matching guest browser cookie, or dev-unlock.
    // Read-only public share viewers can NEVER modify someone else's fix tracker.
    const userClient = await createClient();
    const { data: { user } } = await userClient.auth.getUser();
    const anonCheck = verifySignedAnonCookie(
      req.cookies.get(ANON_COOKIE_NAME)?.value,
      getAnonCookieSecret()
    );
    const isOwner = Boolean(row.user_id && user?.id && row.user_id === user.id);
    const isMatchingGuest = Boolean(
      !row.user_id &&
      row.anon_token_hash &&
      anonCheck.valid &&
      row.anon_token_hash === anonCheck.tokenHash
    );
    const devUnlocked = isDevUnlockEnabled();

    if (!isOwner && !isMatchingGuest && !devUnlocked) {
      return NextResponse.json({ error: "Only the report owner can update fix statuses" }, { status: 403 });
    }

    if (!row.is_paid && !devUnlocked) {
      return NextResponse.json(
        { error: "Fix tracker requires an unlocked report or active subscription." },
        { status: 403 }
      );
    }

    const existingTracker = normalizeFixTrackerMap(row.website_understanding?.fixTracker);
    const nextTracker = mergeUserFixUpdate(existingTracker, ruleId, status);
    const updatedUnderstanding = {
      ...(row.website_understanding || {}),
      fixTracker: nextTracker,
    };

    const { error: updateErr } = await supabase
      .from("audits")
      .update({ website_understanding: updatedUnderstanding })
      .eq("id", row.id);

    if (updateErr) {
      throw new Error(updateErr.message);
    }

    return NextResponse.json({
      ok: true,
      ruleId,
      entry: nextTracker[ruleId],
      fixTracker: nextTracker,
    });
  } catch (err) {
    console.error("Fix tracker update error:", err);
    return NextResponse.json({ error: "Failed to save fix status" }, { status: 500 });
  }
}
