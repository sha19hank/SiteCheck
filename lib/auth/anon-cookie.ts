// ═══════════════════════════════════════════════════════════════════════════════
// Signed Anonymous Visitor Cookie (HMAC-SHA256, HTTP-only)
//
// Tracks the single free guest audit reliably and attaches it to the user's
// account when they sign up (without exposing raw tokens in DB).
// ═══════════════════════════════════════════════════════════════════════════════

import crypto from "node:crypto";
import { hashIdentifier } from "./abuse.ts";

export const ANON_COOKIE_NAME = "sc_anon";

function signPayload(token: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(token).digest("hex");
}

function timingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createSignedAnonCookie(secret: string): {
  cookieValue: string;
  tokenHash: string;
} {
  const rawToken = crypto.randomBytes(24).toString("hex");
  const sig = signPayload(rawToken, secret);
  return {
    cookieValue: `${rawToken}.${sig}`,
    tokenHash: hashIdentifier(rawToken),
  };
}

export function verifySignedAnonCookie(
  cookieValue: string | undefined | null,
  secret: string
): { valid: boolean; tokenHash: string | null } {
  if (!cookieValue || !secret) return { valid: false, tokenHash: null };
  const parts = cookieValue.split(".");
  if (parts.length !== 2) return { valid: false, tokenHash: null };
  const [rawToken, providedSig] = parts;
  if (!rawToken || !providedSig || !/^[a-f0-9]{48}$/.test(rawToken)) {
    return { valid: false, tokenHash: null };
  }
  const expectedSig = signPayload(rawToken, secret);
  if (!timingEqual(expectedSig, providedSig)) {
    return { valid: false, tokenHash: null };
  }
  return { valid: true, tokenHash: hashIdentifier(rawToken) };
}

export function getAnonCookieSecret(): string {
  return process.env.ANON_COOKIE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "dev-only-anon-secret";
}
