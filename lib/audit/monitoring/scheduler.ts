// ═══════════════════════════════════════════════════════════════════════════════
// Scheduled Re-Crawl Helper (Sprint P2.3)
//
// Determines which tracked sites are due for a weekly or monthly re-crawl.
// Pure functions — the worker timer runs them without any external cron service.
// ═══════════════════════════════════════════════════════════════════════════════

export interface TrackedSite {
  id: string;
  userId: string;
  domain: string;
  seedUrl: string;
  schedule: "none" | "monthly" | "weekly";
  lastAuditedAt: string | null;
}

const INTERVAL_MS: Record<TrackedSite["schedule"], number | null> = {
  none: null,
  weekly: 7 * 24 * 60 * 60 * 1000,
  monthly: 30 * 24 * 60 * 60 * 1000,
};

export function isSiteDueForRecrawl(site: TrackedSite, nowMs = Date.now()): boolean {
  const interval = INTERVAL_MS[site.schedule];
  if (interval === null) return false;
  if (!site.lastAuditedAt) return true;
  const lastMs = Date.parse(site.lastAuditedAt);
  if (Number.isNaN(lastMs)) return true;
  return nowMs - lastMs >= interval;
}

export function filterDueSites(sites: TrackedSite[], nowMs = Date.now()): TrackedSite[] {
  return sites.filter(s => isSiteDueForRecrawl(s, nowMs));
}
