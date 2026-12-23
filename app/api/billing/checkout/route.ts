import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { buildCheckoutQuote } from "@/lib/billing/subscriptions";

/**
 * Creates a server-priced Razorpay checkout quote/order for Starter / Pro / Agency
 * or Single Report. Never accepts price amounts from the client.
 */
export async function POST(req: NextRequest) {
  try {
    const userClient = await createClient();
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Please sign in to subscribe." }, { status: 401 });
    }

    const body = await req.json() as {
      planId?: string;
      interval?: "monthly" | "annual" | "one_time";
      currency?: "INR" | "USD";
    };

    const quote = buildCheckoutQuote(
      body.planId ?? "",
      body.interval ?? "monthly",
      body.currency === "USD" ? "USD" : "INR"
    );

    if (!quote) {
      return NextResponse.json({ error: "Invalid plan selection" }, { status: 400 });
    }

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) {
      return NextResponse.json({ error: "Payment gateway is not configured yet." }, { status: 503 });
    }

    const supabase = await createServiceClient();
    const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;

    if (quote.mode === "order") {
      const orderRes = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authHeader },
        body: JSON.stringify({
          amount: quote.amountMinor,
          currency: quote.currency,
          receipt: `plan_${quote.planId}_${Date.now().toString(36)}`,
          notes: { userId: user.id, planId: quote.planId, interval: quote.interval },
        }),
      });
      if (!orderRes.ok) {
        console.error("Razorpay order failed:", await orderRes.text());
        return NextResponse.json({ error: "Payment service error" }, { status: 502 });
      }
      const order = await orderRes.json() as { id: string };
      await supabase.from("payments").insert({
        user_id: user.id,
        provider: "razorpay",
        provider_id: order.id,
        plan: quote.planId,
        amount_paise: quote.amountMinor,
        currency: quote.currency,
        status: "pending",
      });
      return NextResponse.json({ mode: "order", orderId: order.id, keyId, quote });
    }

    // Subscription mode requires pre-configured Razorpay plan IDs in env
    const envKey = `RAZORPAY_PLAN_${quote.planId.toUpperCase()}_${quote.interval.toUpperCase()}`;
    const razorpayPlanId = process.env[envKey];
    if (!razorpayPlanId) {
      return NextResponse.json(
        { error: `Subscription plan not configured (${envKey}).` },
        { status: 503 }
      );
    }

    const subRes = await fetch("https://api.razorpay.com/v1/subscriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: authHeader },
      body: JSON.stringify({
        plan_id: razorpayPlanId,
        total_count: quote.interval === "annual" ? 5 : 60,
        customer_notify: 1,
        notes: { userId: user.id, planId: quote.planId, interval: quote.interval },
      }),
    });
    if (!subRes.ok) {
      console.error("Razorpay subscription failed:", await subRes.text());
      return NextResponse.json({ error: "Subscription creation failed" }, { status: 502 });
    }
    const sub = await subRes.json() as { id: string };

    await supabase.from("subscriptions").insert({
      user_id: user.id,
      plan: quote.planId,
      interval: quote.interval === "annual" ? "annual" : "monthly",
      status: "created",
      gateway: "razorpay",
      gateway_subscription_id: sub.id,
    });

    return NextResponse.json({ mode: "subscription", subscriptionId: sub.id, keyId, quote });
  } catch (err) {
    console.error("Subscription checkout error:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
