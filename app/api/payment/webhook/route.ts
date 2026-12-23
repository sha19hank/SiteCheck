import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { safeCompareSignatures } from "@/lib/security/entitlements";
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
            notes?: { auditId?: string };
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
        .select("id, audit_id, amount_paise, status")
        .eq("provider_id", payment.order_id)
        .single();

      const auditId = existingPayment?.audit_id || payment.notes?.auditId;
      if (!auditId) return NextResponse.json({ ok: true });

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
