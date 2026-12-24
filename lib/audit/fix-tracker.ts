// ═══════════════════════════════════════════════════════════════════════════════
// Fix Lifecycle Tracker Contract & Pure Helpers (Sprint P5.3)
//
// Statuses:
//   new -> in_progress -> fixed  (user-settable)
//   verified                     (server-only: set when a re-crawl diff confirms
//                                 a previous fail/warn rule transitioned to pass)
//
// Persisted inside `audits.website_understanding.fixTracker` (zero migration).
// ═══════════════════════════════════════════════════════════════════════════════

export const VALID_FIX_STATUSES = ["new", "in_progress", "fixed", "verified"] as const;
export const USER_SETTABLE_FIX_STATUSES = ["new", "in_progress", "fixed"] as const;

export type FixStatus = (typeof VALID_FIX_STATUSES)[number];
export type UserSettableFixStatus = (typeof USER_SETTABLE_FIX_STATUSES)[number];

export interface FixTrackerEntry {
  ruleId: string;
  status: FixStatus;
  updatedAt: string;
  verifiedAt?: string | null;
  verifiedByAuditId?: string | null;
}

export type FixTrackerMap = Record<string, FixTrackerEntry>;

const RULE_ID_REGEX = /^[a-z0-9][a-z0-9._-]{1,79}$/i;

export function isValidRuleId(raw: unknown): raw is string {
  return typeof raw === "string" && RULE_ID_REGEX.test(raw.trim());
}

export function parseUserFixStatus(raw: unknown): UserSettableFixStatus | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "new" || normalized === "in_progress" || normalized === "fixed") {
    return normalized;
  }
  return null;
}

export function parseAnyFixStatus(raw: unknown): FixStatus | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === "new" ||
    normalized === "in_progress" ||
    normalized === "fixed" ||
    normalized === "verified"
  ) {
    return normalized;
  }
  return null;
}

export function normalizeFixTrackerMap(raw: unknown): FixTrackerMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: FixTrackerMap = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidRuleId(key) || !val || typeof val !== "object") continue;
    const entry = val as Record<string, unknown>;
    const status = parseAnyFixStatus(entry.status);
    if (!status) continue;
    out[key] = {
      ruleId: key,
      status,
      updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : new Date().toISOString(),
      verifiedAt: typeof entry.verifiedAt === "string" ? entry.verifiedAt : null,
      verifiedByAuditId: typeof entry.verifiedByAuditId === "string" ? entry.verifiedByAuditId : null,
    };
  }
  return out;
}

/**
 * Pure immutable update for a user-initiated lifecycle change (`new`, `in_progress`, `fixed`).
 * Never lets a client manually forge `verified`.
 */
export function mergeUserFixUpdate(
  existing: FixTrackerMap | null | undefined,
  ruleId: string,
  status: UserSettableFixStatus,
  nowIso: string = new Date().toISOString()
): FixTrackerMap {
  const clean = normalizeFixTrackerMap(existing);
  const next: FixTrackerMap = { ...clean };
  next[ruleId] = {
    ruleId,
    status,
    updatedAt: nowIso,
    verifiedAt: null,
    verifiedByAuditId: null,
  };
  return next;
}

/**
 * Pure server-side helper: marks rules that transitioned from fail/warn -> pass
 * in a crawl diff as `verified`.
 */
export function applyDiffVerifications(
  existing: FixTrackerMap | null | undefined,
  resolvedRuleIds: string[],
  verifiedByAuditId?: string | null,
  nowIso: string = new Date().toISOString()
): FixTrackerMap {
  const next: FixTrackerMap = { ...normalizeFixTrackerMap(existing) };
  for (const ruleId of resolvedRuleIds) {
    if (!isValidRuleId(ruleId)) continue;
    next[ruleId] = {
      ruleId,
      status: "verified",
      updatedAt: nowIso,
      verifiedAt: nowIso,
      verifiedByAuditId: verifiedByAuditId ?? null,
    };
  }
  return next;
}

export interface FixTrackerSummary {
  new: number;
  in_progress: number;
  fixed: number;
  verified: number;
  total: number;
}

/**
 * Computes lifecycle counts for a given list of playbook ruleIds.
 * Any ruleId without a stored entry defaults to `new`.
 */
export function summarizeFixTracker(
  ruleIds: string[],
  tracker: FixTrackerMap | null | undefined,
  verifiedRuleIds?: Set<string>
): FixTrackerSummary {
  const map = normalizeFixTrackerMap(tracker);
  const summary: FixTrackerSummary = { new: 0, in_progress: 0, fixed: 0, verified: 0, total: ruleIds.length };

  for (const id of ruleIds) {
    if (verifiedRuleIds?.has(id) || map[id]?.status === "verified") {
      summary.verified++;
    } else if (map[id]?.status === "fixed") {
      summary.fixed++;
    } else if (map[id]?.status === "in_progress") {
      summary.in_progress++;
    } else {
      summary.new++;
    }
  }
  return summary;
}

export function getEffectiveFixStatus(
  ruleId: string,
  tracker: FixTrackerMap | null | undefined,
  verifiedRuleIds?: Set<string>
): FixStatus {
  if (verifiedRuleIds?.has(ruleId)) return "verified";
  return tracker?.[ruleId]?.status ?? "new";
}
