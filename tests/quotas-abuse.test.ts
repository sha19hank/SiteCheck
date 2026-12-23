import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PLAN_CATALOGUE,
  getPlanDefinition,
  getCurrentPeriodKey,
} from "../lib/auth/plans.ts";
import {
  isDisposableEmail,
  evaluateAuditQuota,
  verifyTurnstileToken,
} from "../lib/auth/abuse.ts";
import {
  createSignedAnonCookie,
  verifySignedAnonCookie,
} from "../lib/auth/anon-cookie.ts";

describe("v3.1 plan catalogue", () => {
  it("enforces 1 anon + 3 signup lifetime free audits and PDF on all subscriptions", () => {
    assert.equal(PLAN_CATALOGUE.free_anon.auditsLimit, 1);
    assert.equal(PLAN_CATALOGUE.free_anon.auditPeriod, "lifetime");
    assert.equal(PLAN_CATALOGUE.free.auditsLimit, 3);
    assert.equal(PLAN_CATALOGUE.free.auditPeriod, "lifetime");

    assert.equal(PLAN_CATALOGUE.starter.pdfExport, true);
    assert.equal(PLAN_CATALOGUE.pro.pdfExport, true);
    assert.equal(PLAN_CATALOGUE.agency.pdfExport, true);
    assert.equal(PLAN_CATALOGUE.agency.whiteLabel, true);
    assert.equal(PLAN_CATALOGUE.agency.annualAsOneTimePass, true);

    assert.equal(PLAN_CATALOGUE.starter.pagesPerCrawl, 25);
    assert.equal(PLAN_CATALOGUE.pro.pagesPerCrawl, 100);
    assert.equal(PLAN_CATALOGUE.agency.pagesPerCrawl, 500);
  });

  it("generates correct period keys for lifetime vs monthly plans", () => {
    const fixedDate = new Date("2026-12-23T00:00:00.000Z");
    assert.equal(getCurrentPeriodKey(getPlanDefinition("free"), fixedDate), "lifetime");
    assert.equal(getCurrentPeriodKey(getPlanDefinition("starter"), fixedDate), "2026-12");
  });
});

describe("disposable email & quota evaluation", () => {
  it("blocks disposable email domains and subdomains", () => {
    assert.equal(isDisposableEmail("test@mailinator.com"), true);
    assert.equal(isDisposableEmail("user@sub.yopmail.com"), true);
    assert.equal(isDisposableEmail("founder@acmecloud.io"), false);
    assert.equal(isDisposableEmail("name@gmail.com"), false);
  });

  it("enforces 1 anon, 3 verified non-disposable signup, and monthly subscription quotas", () => {
    // Guest: 1 allowed, 2nd blocked
    assert.equal(evaluateAuditQuota({ isAuthenticated: false, planId: "free_anon", usedInPeriod: 0 }).allowed, true);
    assert.equal(evaluateAuditQuota({ isAuthenticated: false, planId: "free_anon", usedInPeriod: 1 }).allowed, false);

    // Signed-up free: blocked if disposable or unverified
    assert.equal(
      evaluateAuditQuota({ isAuthenticated: true, planId: "free", usedInPeriod: 0, isDisposable: true, emailVerified: true }).allowed,
      false
    );
    assert.equal(
      evaluateAuditQuota({ isAuthenticated: true, planId: "free", usedInPeriod: 0, isDisposable: false, emailVerified: false }).allowed,
      false
    );

    // Signed-up free: 3 allowed, 4th blocked
    assert.equal(
      evaluateAuditQuota({ isAuthenticated: true, planId: "free", usedInPeriod: 2, isDisposable: false, emailVerified: true }).allowed,
      true
    );
    assert.equal(
      evaluateAuditQuota({ isAuthenticated: true, planId: "free", usedInPeriod: 3, isDisposable: false, emailVerified: true }).allowed,
      false
    );

    // Starter: 10/month, 25 pages/crawl
    const starter = evaluateAuditQuota({ isAuthenticated: true, planId: "starter", usedInPeriod: 9 });
    assert.equal(starter.allowed, true);
    assert.equal(starter.remaining, 1);
    assert.equal(starter.pagesPerCrawl, 25);
    assert.equal(evaluateAuditQuota({ isAuthenticated: true, planId: "starter", usedInPeriod: 10 }).allowed, false);
  });
});

describe("signed anonymous cookie", () => {
  it("creates, verifies, and rejects tampered cookies", () => {
    const secret = "unit-test-hmac-secret";
    const { cookieValue, tokenHash } = createSignedAnonCookie(secret);

    const ok = verifySignedAnonCookie(cookieValue, secret);
    assert.equal(ok.valid, true);
    assert.equal(ok.tokenHash, tokenHash);

    const wrongSecret = verifySignedAnonCookie(cookieValue, "other-secret");
    assert.equal(wrongSecret.valid, false);

    const tampered = verifySignedAnonCookie(`0${cookieValue.slice(1)}`, secret);
    assert.equal(tampered.valid, false);
  });
});

describe("Turnstile verification", () => {
  it("skips when TURNSTILE_SECRET_KEY is not set and validates response when set", async () => {
    const prev = process.env.TURNSTILE_SECRET_KEY;
    try {
      delete process.env.TURNSTILE_SECRET_KEY;
      assert.equal((await verifyTurnstileToken(undefined)).skipped, true);

      process.env.TURNSTILE_SECRET_KEY = "test-secret";
      assert.equal((await verifyTurnstileToken("")).ok, false);

      const okRes = await verifyTurnstileToken("tok", "1.2.3.4", (async () => ({
        json: async () => ({ success: true }),
      })) as unknown as typeof fetch);
      assert.equal(okRes.ok, true);
      assert.equal(okRes.skipped, false);

      const failRes = await verifyTurnstileToken("bad", "1.2.3.4", (async () => ({
        json: async () => ({ success: false, "error-codes": ["invalid-input-response"] }),
      })) as unknown as typeof fetch);
      assert.equal(failRes.ok, false);
    } finally {
      if (prev === undefined) delete process.env.TURNSTILE_SECRET_KEY;
      else process.env.TURNSTILE_SECRET_KEY = prev;
    }
  });
});
