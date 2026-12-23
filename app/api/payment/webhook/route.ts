import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { safeCompareSignatures } from "@/lib/security/entitlements";
import { resolveSubscriptionTransition } from "@/lib/billing/subscriptions";
import type { SubscriptionStatus } from "@/lib/billing/subscriptions";
import crypto from "crypto";
import type { SectionInsight } from "@/types";

export async function POST(req: NextRequest) {
  try {
    const body      = await req.text();
    const signature = req.headers.get("x-razorpay-signature") ?? "";
    // Prefer dedicated RAZORPAY_WEBHOOK_SECRET; fallback only for legacy local setups.
    const secret    = process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET;
    if (!secret) {
      return NextResponse.json({ error: "Webhook secret not configured" }, { status: 500 });
    }

    const expected = crypto
      .createHmac("sha256", secret)
      .update(body)
      .digest("hex");

    if (!safeCompareSignatures(expected, signature)) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    const event = JSON.parse(body) as {
      id?: string;
      event: string;
      payload: {
        payment?: {
          entity: {
            id: string;
            order_id: string;
            amount?: number;
            currency?: string;
            notes?: { auditId?: string; userId?: string; planId?: string; interval?: string };
          };
        };
        subscription?: {
          entity: {
            id: string;
            status?: string;
            current_start?: number;
            current_end?: number;
            notes?: { userId?: string; planId?: string };
          };
        };
        refund?: {
          entity: {
            payment_id: string;
          };
        };
      };
    };

    const supabase = await createServiceClient();

    // Idempotency guard (if webhook_events table exists)
    const eventId = req.headers.get("x-razorpay-event-id") || event.id;
    if (eventId) {
      const { error: dedupeErr } = await supabase
        .from("webhook_events")
        .insert({ event_id: eventId, event_type: event.event });
      if (dedupeErr?.code === "23505") {
        return NextResponse.json({ ok: true, duplicate: true });
      }
    }

    if (event.event === "payment.captured" && event.payload.payment?.entity) {
      const payment = event.payload.payment.entity;

      // Resolve order record on the server — never trust arbitrary client notes alone
      const { data: existingPayment } = await supabase
        .from("payments")
        .select("id, audit_id, user_id, plan, amount_paise, status")
        .eq("provider_id", payment.order_id)
        .single();

      if (
        existingPayment &&
        typeof payment.amount === "number" &&
        payment.amount !== existingPayment.amount_paise
      ) {
        console.error("Webhook amount mismatch for order:", payment.order_id);
        return NextResponse.json({ error: "Amount mismatch" }, { status: 400 });
      }

      if (existingPayment?.status === "paid") {
        return NextResponse.json({ ok: true, alreadyProcessed: true });
      }

      // One-time subscription pass order (e.g., Agency annual ₹34,990 > RBI ₹15k e-mandate limit)
      if (
        existingPayment &&
        !existingPayment.audit_id &&
        existingPayment.user_id &&
        ["starter", "pro", "agency"].includes(existingPayment.plan)
      ) {
        const now = new Date();
        const periodEnd = new Date(now);
        const interval = payment.notes?.interval === "monthly" ? "monthly" : "annual";
        if (interval === "annual") periodEnd.setFullYear(periodEnd.getFullYear() + 1);
        else periodEnd.setMonth(periodEnd.getMonth() + 1);

        const { data: subRow } = await supabase
          .from("subscriptions")
          .insert({
            user_id: existingPayment.user_id,
            plan: existingPayment.plan,
            interval,
            status: "active",
            gateway: "razorpay",
            gateway_subscription_id: payment.id,
            current_period_start: now.toISOString(),
            current_period_end: periodEnd.toISOString(),
            cancel_at_period_end: true,
          })
          .select("id")
          .single();

        await supabase
          .from("payments")
          .update({
            status: "paid",
            provider_id: payment.id,
            subscription_id: subRow?.id ?? null,
          })
          .eq("id", existingPayment.id);

        await supabase
          .from("user_profiles")
          .update({ plan: existingPayment.plan, updated_at: now.toISOString() })
          .eq("id", existingPayment.user_id);

        return NextResponse.json({ ok: true, planActivated: existingPayment.plan });
      }

      const auditId = existingPayment?.audit_id || payment.notes?.auditId;
      if (!auditId) return NextResponse.json({ ok: true });

      await supabase.from("audits").update({ is_paid: true }).eq("id", auditId);
      await supabase.from("payments")
        .update({ status: "paid", provider_id: payment.id })
        .eq("provider_id", payment.order_id);

      // Send paid report email if we have an email lead
      const { data: audit } = await supabase
        .from("audits")
        .select("domain, share_token, ai_report, scores")
        .eq("id", auditId)
        .single();

      const { data: lead } = await supabase
        .from("email_leads")
        .select("email")
        .eq("audit_id", auditId)
        .single();

      if (audit && lead?.email) {
        const { sendPaidReportEmail, sendEmailSafe } = await import("@/lib/email/sender");
        const ai = audit.ai_report;
        await sendEmailSafe(() =>
          sendPaidReportEmail(lead.email, {
            domain: audit.domain,
            url: "",
            scores: audit.scores,
            consultantSummary: ai.consultantSummary,
            overallNarrative: ai.overallNarrative,
            quickWins: ai.quickWins,
            sectionInsights: {
              performance: ai.sectionInsights?.find((s: SectionInsight) => s.dimension === "performance") ?? null,
              trust: ai.sectionInsights?.find((s: SectionInsight) => s.dimension === "trust") ?? null,
              clarity: ai.sectionInsights?.find((s: SectionInsight) => s.dimension === "clarity") ?? null,
              conversion: ai.sectionInsights?.find((s: SectionInsight) => s.dimension === "conversion") ?? null,
            },
            isPaid: true,
            createdAt: new Date().toISOString(),
          }, audit.share_token)
        );
      }
    }

    if (event.event === "payment.failed" && event.payload.payment?.entity) {
      const payment = event.payload.payment.entity;
      await supabase
        .from("payments")
        .update({ status: "failed" })
        .eq("provider_id", payment.order_id)
        .neq("status", "paid");
    }

    if (event.event === "refund.processed" && event.payload.refund?.entity) {
      const refundPaymentId = event.payload.refund.entity.payment_id;
      await supabase
        .from("payments")
        .update({ status: "refunded" })
        .eq("provider_id", refundPaymentId);
    }

    if (event.event.startsWith("subscription.") && event.payload.subscription?.entity) {
      const subEntity = event.payload.subscription.entity;
      const { data: subRow } = await supabase
        .from("subscriptions")
        .select("id, user_id, plan, status")
        .eq("gateway_subscription_id", subEntity.id)
        .single();

      if (subRow) {
        const transition = resolveSubscriptionTransition(
          subRow.status as SubscriptionStatus,
          event.event
        );
        if (transition?.shouldApply) {
          await supabase
            .from("subscriptions")
            .update({
              status: transition.nextStatus,
              current_period_start: subEntity.current_start
                ? new Date(subEntity.current_start * 1000).toISOString()
                : undefined,
              current_period_end: subEntity.current_end
                ? new Date(subEntity.current_end * 1000).toISOString()
                : undefined,
              updated_at: new Date().toISOString(),
            })
            .eq("id", subRow.id);

          if (transition.profilePlanAction === "grant") {
            await supabase
              .from("user_profiles")
              .update({ plan: subRow.plan, updated_at: new Date().toISOString() })
              .eq("id", subRow.user_id);
          } else if (transition.profilePlanAction === "revoke") {
            // Note: previously unlocked reports remain readable (audits.is_paid untouched).
            await supabase
              .from("user_profiles")
              .update({ plan: "free", updated_at: new Date().toISOString() })
              .eq("id", subRow.user_id);
          }
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Webhook error:", err);
    return NextResponse.json({ error: "Webhook error" }, { status: 500 });
  }
}

// Client-side payment verification
export async function PUT(req: NextRequest) {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, auditId }
      = await req.json() as {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
          auditId: string;
        };

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !auditId) {
      return NextResponse.json({ error: "Missing payment verification fields" }, { status: 400 });
    }

    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) {
      return NextResponse.json({ error: "Payment verification not configured" }, { status: 500 });
    }

    const body     = `${razorpay_order_id}|${razorpay_payment_id}`;
    const expected = crypto.createHmac("sha256", secret).update(body).digest("hex");

    if (!safeCompareSignatures(expected, razorpay_signature)) {
      return NextResponse.json({ error: "Payment verification failed" }, { status: 401 });
    }

    const supabase = await createServiceClient();

    // CRITICAL: Bind order_id to the exact auditId it was created for.
    // Prevents reusing one paid order to unlock a different audit.
    const { data: paymentRow, error: lookupError } = await supabase
      .from("payments")
      .select("id, audit_id, status")
      .eq("provider_id", razorpay_order_id)
      .single();

    if (lookupError || !paymentRow) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    if (paymentRow.audit_id !== auditId) {
      return NextResponse.json({ error: "Order does not match this audit" }, { status: 403 });
    }

    if (paymentRow.status === "paid") {
      return NextResponse.json({ success: true, alreadyProcessed: true });
    }

    await supabase.from("audits").update({ is_paid: true }).eq("id", paymentRow.audit_id);
    await supabase.from("payments")
      .update({ status: "paid", provider_id: razorpay_payment_id })
      .eq("id", paymentRow.id);

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Payment verify error:", err);
    return NextResponse.json({ error: "Verification failed" }, { status: 500 });
  }
}
