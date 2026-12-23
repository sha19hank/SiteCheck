// ═══════════════════════════════════════════════════════════════════════════════
// Abuse Prevention & Quota Helpers (Sprint P3.1)
//
// - Disposable email blocking for free signup audits
// - SHA-256 token/IP hashing (never stores raw anon cookies or IPs)
// - Cloudflare Turnstile verification (optional in local dev)
// - Pure quota decision helper enforcing 1 anon + 3 signup lifetime audits
// ═══════════════════════════════════════════════════════════════════════════════

import crypto from "node:crypto";
import { getPlanDefinition } from "./plans.ts";

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "guerrillamailblock.com",
  "tempmail.com",
  "temp-mail.org",
  "10minutemail.com",
  "10minutemail.net",
  "yopmail.com",
  "yopmail.fr",
  "trashmail.com",
  "throwaway.email",
  "fakeinbox.com",
  "sharklasers.com",
  "getnada.com",
  "dispostable.com",
  "maildrop.cc",
  "mohmal.com",
  "mintemail.com",
  "tempail.com",
  "emailondeck.com",
]);

export function hashIdentifier(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export function isDisposableEmail(email: string): boolean {
  if (!email || !email.includes("@")) return false;
  const domain = email.split("@").pop()?.trim().toLowerCase() || "";
  if (!domain) return false;
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true;
  for (const d of DISPOSABLE_EMAIL_DOMAINS) {
    if (domain.endsWith(`.${d}`)) return true;
  }
  return false;
}

export interface TurnstileVerificationResult {
  ok: boolean;
  skipped: boolean;
  reason?: string;
}

export async function verifyTurnstileToken(
  token: string | null | undefined,
  remoteIp?: string,
  fetchFn: typeof fetch = fetch
): Promise<TurnstileVerificationResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    // Allow local dev without Turnstile configured
    return { ok: true, skipped: true };
  }
  if (!token || token.trim().length === 0) {
    return { ok: false, skipped: false, reason: "Bot verification token missing" };
  }

  try {
    const form = new URLSearchParams();
    form.set("secret", secret);
    form.set("response", token);
    if (remoteIp && remoteIp !== "unknown") form.set("remoteip", remoteIp);

    const res = await fetchFn("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(5000),
    });
    const data = await res.json() as { success?: boolean; "error-codes"?: string[] };
    if (data.success) {
      return { ok: true, skipped: false };
    }
    return {
      ok: false,
      skipped: false,
      reason: `Turnstile failed: ${(data["error-codes"] ?? []).join(", ") || "rejected"}`,
    };
  } catch (err) {
    return {
      ok: false,
      skipped: false,
      reason: err instanceof Error ? err.message : "Turnstile verification unavailable",
    };
  }
}

export interface QuotaDecisionInput {
  isAuthenticated: boolean;
  planId: string;
  usedInPeriod: number;
  emailVerified?: boolean;
  isDisposable?: boolean;
}

export interface QuotaDecision {
  allowed: boolean;
  remaining: number;
  pagesPerCrawl: number;
  reason?: string;
}

export function evaluateAuditQuota(input: QuotaDecisionInput): QuotaDecision {
  if (!input.isAuthenticated) {
    const plan = getPlanDefinition("free_anon");
    const remaining = Math.max(0, plan.auditsLimit - input.usedInPeriod);
    if (input.usedInPeriod >= plan.auditsLimit) {
      return {
        allowed: false,
        remaining: 0,
        pagesPerCrawl: plan.pagesPerCrawl,
        reason: "Guest audit limit reached (1/1). Sign up free to unlock 3 more audits.",
      };
    }
    return { allowed: true, remaining, pagesPerCrawl: plan.pagesPerCrawl };
  }

  const plan = getPlanDefinition(input.planId);

  if (plan.id === "free") {
    if (input.isDisposable) {
      return {
        allowed: false,
        remaining: 0,
        pagesPerCrawl: plan.pagesPerCrawl,
        reason: "Disposable email addresses are not eligible for free signup audits.",
      };
    }
    if (input.emailVerified === false) {
      return {
        allowed: false,
        remaining: 0,
        pagesPerCrawl: plan.pagesPerCrawl,
        reason: "Please verify your email address to unlock your 3 free audits.",
      };
    }
  }

  const remaining = Math.max(0, plan.auditsLimit - input.usedInPeriod);
  if (input.usedInPeriod >= plan.auditsLimit) {
    return {
      allowed: false,
      remaining: 0,
      pagesPerCrawl: plan.pagesPerCrawl,
      reason:
        plan.id === "free"
          ? "Free account audit limit reached (3/3). Upgrade to Starter, Pro, or Agency to continue."
          : `Monthly audit limit reached for ${plan.name} (${plan.auditsLimit}/${plan.auditsLimit}).`,
    };
  }

  return { allowed: true, remaining, pagesPerCrawl: plan.pagesPerCrawl };
}
