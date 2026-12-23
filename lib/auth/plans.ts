// ═══════════════════════════════════════════════════════════════════════════════
// Canonical v3.1 Plan Catalogue (SERVER-SIDE SOURCE OF TRUTH)
//
// Never trust prices, page caps, or audit quotas from the client.
// Locked decisions (23 Dec 2026):
//  - Free: 1 anonymous audit + 3 signup audits (lifetime = 4 total)
//  - PDF download included on ALL subscription tiers (Starter / Pro / Agency)
//  - Agency annual sold as one-time yearly pass (above RBI ₹15k e-mandate limit)
// ═══════════════════════════════════════════════════════════════════════════════

export type PlanId = "free_anon" | "free" | "single" | "starter" | "pro" | "agency";

export interface PlanDefinition {
  id: PlanId;
  name: string;
  priceInrMonthly: number;
  priceUsdMonthly: number;
  priceInrAnnual: number | null;
  annualAsOneTimePass?: boolean;
  auditsLimit: number;
  auditPeriod: "lifetime" | "monthly" | "one_time";
  pagesPerCrawl: number;
  monthlyPageAllowance: number;
  fullReportAccess: boolean;
  pdfExport: boolean;
  csvExport: boolean;
  whiteLabel: boolean;
  compareAndVerifyFix: boolean;
  scheduledRecrawls: { frequency: "none" | "monthly" | "weekly"; maxSites: number };
}

export const PLAN_CATALOGUE: Record<PlanId, PlanDefinition> = {
  free_anon: {
    id: "free_anon",
    name: "Guest Free",
    priceInrMonthly: 0,
    priceUsdMonthly: 0,
    priceInrAnnual: null,
    auditsLimit: 1,
    auditPeriod: "lifetime",
    pagesPerCrawl: 1,
    monthlyPageAllowance: 1,
    fullReportAccess: false,
    pdfExport: false,
    csvExport: false,
    whiteLabel: false,
    compareAndVerifyFix: false,
    scheduledRecrawls: { frequency: "none", maxSites: 0 },
  },
  free: {
    id: "free",
    name: "Free Account",
    priceInrMonthly: 0,
    priceUsdMonthly: 0,
    priceInrAnnual: null,
    auditsLimit: 3, // +1 anonymous = 4 total lifetime
    auditPeriod: "lifetime",
    pagesPerCrawl: 1,
    monthlyPageAllowance: 3,
    fullReportAccess: false,
    pdfExport: false,
    csvExport: false,
    whiteLabel: false,
    compareAndVerifyFix: false,
    scheduledRecrawls: { frequency: "none", maxSites: 0 },
  },
  single: {
    id: "single",
    name: "Single Report",
    priceInrMonthly: 299,
    priceUsdMonthly: 5,
    priceInrAnnual: null,
    auditsLimit: 1,
    auditPeriod: "one_time",
    pagesPerCrawl: 25,
    monthlyPageAllowance: 25,
    fullReportAccess: true,
    pdfExport: false,
    csvExport: false,
    whiteLabel: false,
    compareAndVerifyFix: false,
    scheduledRecrawls: { frequency: "none", maxSites: 0 },
  },
  starter: {
    id: "starter",
    name: "Starter",
    priceInrMonthly: 499,
    priceUsdMonthly: 9,
    priceInrAnnual: 4990,
    auditsLimit: 10,
    auditPeriod: "monthly",
    pagesPerCrawl: 25,
    monthlyPageAllowance: 250,
    fullReportAccess: true,
    pdfExport: true, // PDF included on ALL subscription tiers
    csvExport: true,
    whiteLabel: false,
    compareAndVerifyFix: true,
    scheduledRecrawls: { frequency: "monthly", maxSites: 1 },
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceInrMonthly: 1499,
    priceUsdMonthly: 24,
    priceInrAnnual: 14990,
    auditsLimit: 50,
    auditPeriod: "monthly",
    pagesPerCrawl: 100,
    monthlyPageAllowance: 2000,
    fullReportAccess: true,
    pdfExport: true,
    csvExport: true,
    whiteLabel: false,
    compareAndVerifyFix: true,
    scheduledRecrawls: { frequency: "weekly", maxSites: 5 },
  },
  agency: {
    id: "agency",
    name: "Agency",
    priceInrMonthly: 3499,
    priceUsdMonthly: 49,
    priceInrAnnual: 34990,
    annualAsOneTimePass: true, // > ₹15,000 RBI e-mandate auto-debit cap
    auditsLimit: 300,
    auditPeriod: "monthly",
    pagesPerCrawl: 500,
    monthlyPageAllowance: 10000,
    fullReportAccess: true,
    pdfExport: true,
    csvExport: true,
    whiteLabel: true,
    compareAndVerifyFix: true,
    scheduledRecrawls: { frequency: "weekly", maxSites: 20 },
  },
};

export function getPlanDefinition(rawPlan: string | null | undefined): PlanDefinition {
  if (!rawPlan) return PLAN_CATALOGUE.free_anon;
  const key = rawPlan.toLowerCase() as PlanId;
  return PLAN_CATALOGUE[key] ?? PLAN_CATALOGUE.free;
}

export function getCurrentPeriodKey(plan: PlanDefinition, date = new Date()): string {
  if (plan.auditPeriod === "lifetime" || plan.auditPeriod === "one_time") {
    return "lifetime";
  }
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}
