// ═══════════════════════════════════════════════════════════════════════════════
// Retry Backoff & Lease Helpers (pure functions)
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Exponential backoff delay (seconds) between retry attempts.
 * Attempt 1 -> 15s, Attempt 2 -> 60s, Attempt 3 -> 180s (capped at 300s).
 */
export function computeRetryDelaySeconds(attempts: number, baseSeconds = 15, maxSeconds = 300): number {
  const safeAttempts = Math.max(1, Math.floor(attempts));
  const raw = baseSeconds * Math.pow(4, safeAttempts - 1);
  return Math.min(maxSeconds, raw);
}

/**
 * Returns true if a running job's heartbeat lease has expired.
 */
export function isHeartbeatStale(
  heartbeatAtIso: string | null,
  staleSeconds: number,
  nowMs = Date.now()
): boolean {
  if (!heartbeatAtIso) return true;
  const beatMs = Date.parse(heartbeatAtIso);
  if (Number.isNaN(beatMs)) return true;
  return nowMs - beatMs > staleSeconds * 1000;
}

/**
 * Truncates and strips accidental control chars from error messages stored in DB.
 */
export function sanitizeJobError(err: unknown, maxLength = 500): string {
  const raw = err instanceof Error ? err.message : String(err ?? "Unknown error");
  return raw.replace(/[\r\n\t]+/g, " ").trim().slice(0, maxLength) || "Unknown error";
}
