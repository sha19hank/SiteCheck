import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";

const ALLOWED_TYPES = new Set([
  "saas",
  "ecommerce",
  "agency",
  "creator",
  "blog",
  "local_business",
  "marketplace",
  "portfolio",
  "community",
  "nonprofit",
  "other",
]);

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // Rate limit context corrections per IP
  const ip = extractClientIp(req.headers);
  const rate = checkRateLimit(`ctx:${ip}`, 15, 10 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = await req.json() as { websiteType?: string; primaryGoal?: string };
    const nextType = body.websiteType?.trim().toLowerCase();
    const nextGoal = body.primaryGoal?.trim().slice(0, 80);

    if (!nextType || !ALLOWED_TYPES.has(nextType)) {
      return NextResponse.json({ error: "Invalid website type" }, { status: 400 });
    }

    const supabase = await createServiceClient();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
    const { data: row, error: fetchErr } = await supabase
      .from("audits")
      .select("id, user_id, website_understanding")
      .eq(isUuid ? "id" : "share_token", id)
      .single();

    if (fetchErr || !row) {
      return NextResponse.json({ error: "Audit not found" }, { status: 404 });
    }

    // If the audit is owned by a user account, only that owner may edit it.
    if (row.user_id) {
      const userClient = await createClient();
      const { data: { user } } = await userClient.auth.getUser();
      if (!user || user.id !== row.user_id) {
        return NextResponse.json({ error: "Only the report owner can update context" }, { status: 403 });
      }
    }

    const updatedUnderstanding = {
      ...(row.website_understanding || {}),
      userCorrectedType: nextType,
      userCorrectedGoal: nextGoal || (row.website_understanding?.primaryGoal ?? null),
      userCorrectedAt: new Date().toISOString(),
    };

    const { error: updateErr } = await supabase
      .from("audits")
      .update({
        website_type: nextType,
        website_understanding: updatedUnderstanding,
      })
      .eq("id", row.id);

    if (updateErr) {
      throw new Error(updateErr.message);
    }

    return NextResponse.json({
      ok: true,
      websiteType: nextType,
      primaryGoal: updatedUnderstanding.userCorrectedGoal,
    });
  } catch (err) {
    console.error("Context correction error:", err);
    return NextResponse.json({ error: "Failed to save correction" }, { status: 500 });
  }
}
