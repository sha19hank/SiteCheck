import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildCheckoutQuote,
  resolveSubscriptionTransition,
} from "../lib/billing/subscriptions.ts";

describe("buildCheckoutQuote (server-side pricing & RBI rule)", () => {
  it("computes accurate INR/USD quotes and enforces one-time pass for Agency annual", () => {
    const starterMo = buildCheckoutQuote("starter", "monthly", "INR")!;
    assert.equal(starterMo.amountMinor, 49900);
    assert.equal(starterMo.mode, "subscription");

    const proYr = buildCheckoutQuote("pro", "annual", "INR")!;
    assert.equal(proYr.amountMinor, 1499000); // ₹14,990 <= ₹15,000 -> auto-debit subscription OK
    assert.equal(proYr.mode, "subscription");

    const agencyYr = buildCheckoutQuote("agency", "annual", "INR")!;
    assert.equal(agencyYr.amountMinor, 3499000); // ₹34,990 > ₹15,000 -> one-time pass!
    assert.equal(agencyYr.mode, "order");

    const proUsd = buildCheckoutQuote("pro", "monthly", "USD")!;
    assert.equal(proUsd.amountMinor, 2400);
    assert.equal(proUsd.currency, "USD");

    assert.equal(buildCheckoutQuote("invalid_plan", "monthly", "INR"), null);
  });
});

describe("resolveSubscriptionTransition (replay & out-of-order safety)", () => {
  it("grants on active, revokes on cancelled/halted, and ignores delayed older events", () => {
    const act = resolveSubscriptionTransition("created", "subscription.activated")!;
    assert.equal(act.shouldApply, true);
    assert.equal(act.nextStatus, "active");
    assert.equal(act.profilePlanAction, "grant");

    // Delayed `authenticated` arriving after `active` must be ignored
    const delayed = resolveSubscriptionTransition("active", "subscription.authenticated")!;
    assert.equal(delayed.shouldApply, false);
    assert.equal(delayed.profilePlanAction, "noop");

    // Halted -> revokes new paid audits
    const halted = resolveSubscriptionTransition("active", "subscription.halted")!;
    assert.equal(halted.shouldApply, true);
    assert.equal(halted.profilePlanAction, "revoke");

    // Successful retry charge from halted re-activates plan
    const reactivated = resolveSubscriptionTransition("halted", "subscription.charged")!;
    assert.equal(reactivated.shouldApply, true);
    assert.equal(reactivated.nextStatus, "active");
    assert.equal(reactivated.profilePlanAction, "grant");

    // Cancelled -> revokes plan (unlocked reports remain readable in audits table)
    const cancelled = resolveSubscriptionTransition("active", "subscription.cancelled")!;
    assert.equal(cancelled.shouldApply, true);
    assert.equal(cancelled.profilePlanAction, "revoke");
  });
});
