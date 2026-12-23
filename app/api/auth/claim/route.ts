import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import {
  ANON_COOKIE_NAME,
  getAnonCookieSecret,
  verifySignedAnonCookie,
} from "@/lib/auth/anon-cookie";

/**
 * Attaches anonymous guest audit(s) to the authenticated user's account
 * right after signup/login while keeping their full 3 signup audits intact.
 */
export async function POST(req: NextRequest) {
  try {
    const userClient = await createClient();
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const cookieVal = req.cookies.get(ANON_COOKIE_NAME)?.value;
    const { valid, tokenHash } = verifySignedAnonCookie(cookieVal, getAnonCookieSecret());
    if (!valid || !tokenHash) {
      return NextResponse.json({ ok: true, claimed: 0 });
    }

    const supabase = await createServiceClient();
    const { data, error } = await supabase.rpc("claim_anonymous_audits", {
      p_user_id: user.id,
      p_anon_token_hash: tokenHash,
    });

    if (error) {
      throw new Error(error.message);
    }

    return NextResponse.json({ ok: true, claimed: Number(data ?? 0) });
  } catch (err) {
    console.error("Claim anonymous audits error:", err);
    return NextResponse.json({ error: "Unable to claim guest audits" }, { status: 500 });
  }
}
