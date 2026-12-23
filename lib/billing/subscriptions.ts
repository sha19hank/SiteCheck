// ═══════════════════════════════════════════════════════════════════════════════
// Subscription & Webhook Lifecycle Rules (pure functions, Sprint P3.2)
//
// Handles out-of-order & replayed Razorpay events cleanly.
// Unlocked reports remain readable after cancellation (per v3.1 locked decision).
// ═══════════════════════════════════════════════════════════════════════════════

import { PLAN_CATALOGUE } from "../auth/plans.ts";
import type { PlanId } from "../auth/plans.ts";

export type SubscriptionStatus =
  | "created"
  | "authenticated"
  | "active"
  | "pending"
  | "halted"
  | "cancelled"
  | "completed"
  | "expired";

export interface CheckoutQuote {
  planId: PlanId;
  interval: "monthly" | "annual" | "one_time";
  currency: "INR" | "USD";
  amountMinor: number; // paise for INR, cents for USD
  mode: "subscription" | "order";
}

/**
 * Server-side price calculator — NEVER trusts an amount from the client.
 * Enforces RBI e-mandate rule: Agency annual (₹34,990 > ₹15,000) uses one-time order.
 */
export function buildCheckoutQuote(
  rawPlan: string,
  interval: "monthly" | "annual" | "one_time",
  currency: "INR" | "USD" = "INR"
): CheckoutQuote | null {
  const planId = rawPlan.toLowerCase() as PlanId;
  if (!["single", "starter", "pro", "agency"].includes(planId)) {
    return null;
  }

  const plan = PLAN_CATALOGUE[planId];

  if (planId === "single") {
    return {
      planId,
      interval: "one_time",
      currency,
      amountMinor: (currency === "INR" ? plan.priceInrMonthly : plan.priceUsdMonthly) * 100,
      mode: "order",
    };
  }

  if (interval === "annual") {
    const inrAnnual = plan.priceInrAnnual ?? plan.priceInrMonthly * 10;
    const usdAnnual = plan.priceUsdMonthly * 10;
    const amountMajor = currency === "INR" ? inrAnnual : usdAnnual;
    const isOneTimePass = Boolean(plan.annualAsOneTimePass) || (currency === "INR" && inrAnnual > 15000);
    return {
      planId,
      interval: "annual",
      currency,
      amountMinor: amountMajor * 100,
      mode: isOneTimePass ? "order" : "subscription",
    };
  }

  return {
    planId,
    interval: "monthly",
    currency,
    amountMinor: (currency === "INR" ? plan.priceInrMonthly : plan.priceUsdMonthly) * 100,
    mode: "subscription",
  };
}

/**
 * Maps Razorpay webhook event names to canonical subscription statuses
 * while guarding against out-of-order regressions (e.g., delayed `created`
 * event arriving after `active`).
 */
const STATUS_RANK: Record<SubscriptionStatus, number> = {
  created: 1,
  authenticated: 2,
  pending: 3,
  active: 4,
  halted: 5,
  cancelled: 6,
  completed: 7,
  expired: 8,
};

export function mapRazorpayEventToStatus(eventName: string): SubscriptionStatus | null {
  switch (eventName) {
    case "subscription.authenticated":
      return "authenticated";
    case "subscription.activated":
    case "subscription.charged":
    case "subscription.resumed":
      return "active";
    case "subscription.pending":
      return "pending";
    case "subscription.halted":
      return "halted";
    case "subscription.cancelled":
      return "cancelled";
    case "subscription.completed":
      return "completed";
    default:
      return null;
  }
}

export function resolveSubscriptionTransition(
  currentStatus: SubscriptionStatus | null,
  eventName: string
): { nextStatus: SubscriptionStatus; shouldApply: boolean; profilePlanAction: "grant" | "revoke" | "noop" } | null {
  const mapped = mapRazorpayEventToStatus(eventName);
  if (!mapped) return null;

  // Always allow re-activation from pending/halted via successful charge
  const isReactivation =
    (currentStatus === "pending" || currentStatus === "halted") &&
    (mapped === "active");

  if (
    currentStatus &&
    !isReactivation &&
    STATUS_RANK[mapped] < STATUS_RANK[currentStatus]
  ) {
    return { nextStatus: currentStatus, shouldApply: false, profilePlanAction: "noop" };
  }

  let profilePlanAction: "grant" | "revoke" | "noop" = "noop";
  if (mapped === "active") profilePlanAction = "grant";
  else if (mapped === "halted" || mapped === "cancelled" || mapped === "completed" || mapped === "expired") {
    profilePlanAction = "revoke";
  }

  return { nextStatus: mapped, shouldApply: true, profilePlanAction };
}
