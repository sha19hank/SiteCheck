import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";

/**
 * Owner-only toggle for public share-link access (`audits.is_public`).
 * New audits default to private (`is_public = false`).
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const userClient = await createClient();
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required to change sharing settings." }, { status: 401 });
  }

  const body = await req.json() as { isPublic?: boolean };
  const isPublic = Boolean(body.isPublic);

  const supabase = await createServiceClient();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
  const { data: audit } = await supabase
    .from("audits")
    .select("id, user_id, share_token")
    .eq(isUuid ? "id" : "share_token", id)
    .single();

  if (!audit) {
    return NextResponse.json({ error: "Audit not found" }, { status: 404 });
  }
  if (audit.user_id !== user.id) {
    return NextResponse.json({ error: "Only the report owner can change sharing settings." }, { status: 403 });
  }

  await supabase.from("audits").update({ is_public: isPublic }).eq("id", audit.id);
  return NextResponse.json({ ok: true, isPublic, shareToken: audit.share_token });
}
