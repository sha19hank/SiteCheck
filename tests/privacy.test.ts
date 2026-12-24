import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canAccessAudit, FRESH_AUDIT_COOLDOWN_MS } from "../lib/security/entitlements.ts";

describe("P3.4 strict audit privacy & fresh-audit policy", () => {
  it("allows owner full access via UUID or share token", () => {
    assert.equal(
      canAccessAudit({
        auditUserId: "user-a",
        isPublic: false,
        requestedByUuid: true,
        callerUserId: "user-a",
        hasMatchingShareToken: false,
      }),
      true
    );
  });

  it("blocks another user from viewing an owned report by UUID or unshared token", () => {
    // Different user guessing UUID
    assert.equal(
      canAccessAudit({
        auditUserId: "user-a",
        isPublic: true,
        requestedByUuid: true,
        callerUserId: "user-b",
        hasMatchingShareToken: false,
      }),
      false
    );
    // Different user with token when report is private (is_public = false)
    assert.equal(
      canAccessAudit({
        auditUserId: "user-a",
        isPublic: false,
        requestedByUuid: false,
        callerUserId: "user-b",
        hasMatchingShareToken: true,
      }),
      false
    );
  });

  it("allows explicit shared link (is_public = true + matching share_token)", () => {
    assert.equal(
      canAccessAudit({
        auditUserId: "user-a",
        isPublic: true,
        requestedByUuid: false,
        callerUserId: null,
        hasMatchingShareToken: true,
      }),
      true
    );
  });

  it("restricts unowned guest audits strictly to the originating browser cookie", () => {
    // Another browser without matching cookie is blocked even with the secret token
    assert.equal(
      canAccessAudit({
        auditUserId: null,
        auditAnonTokenHash: "hash-guest-1",
        isPublic: false,
        requestedByUuid: false,
        callerUserId: null,
        callerAnonTokenHash: null,
        hasMatchingShareToken: true,
      }),
      false
    );
    // Different guest browser with wrong cookie is blocked
    assert.equal(
      canAccessAudit({
        auditUserId: null,
        auditAnonTokenHash: "hash-guest-1",
        isPublic: false,
        requestedByUuid: false,
        callerUserId: null,
        callerAnonTokenHash: "hash-guest-2",
        hasMatchingShareToken: true,
      }),
      false
    );
    // Originating browser with matching signed cookie is allowed
    assert.equal(
      canAccessAudit({
        auditUserId: null,
        auditAnonTokenHash: "hash-guest-1",
        isPublic: false,
        requestedByUuid: false,
        callerUserId: null,
        callerAnonTokenHash: "hash-guest-1",
        hasMatchingShareToken: true,
      }),
      true
    );
  });

  it("uses a short 2-minute anti-double-click cooldown (not a 24h stale cache)", () => {
    assert.equal(FRESH_AUDIT_COOLDOWN_MS, 2 * 60 * 1000);
  });
});
