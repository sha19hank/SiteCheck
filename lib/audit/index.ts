import { scrapeUrl }        from "./scraper";
import { calculateScores }  from "./scorer";
import { generateAIReport } from "./ai-report";
import { classifyWebsite }  from "./classifier";
import { generateShareToken, extractDomain } from "@/lib/utils";
import type { AuditRecord, AuditRequest, ScreenshotData } from "@/types";

export async function runAudit(request: AuditRequest): Promise<AuditRecord> {
  const { url } = request;
  const domain  = extractDomain(url);

  const totalStart = performance.now();

  // ── Layer 1: Parallel data collection ─────────────────────────────────────
  // Screenshots run separately — non-fatal if they fail
  const scrapeStart = performance.now();
  const [{ runSiteCollectors }, { fetchPageSpeedRich }] = await Promise.all([
    import("./collectors"),
    import("./pagespeed-rich"),
  ]);
  const [scraperResult, siteCollectors, psiRich] = await Promise.all([
    scrapeUrl(url),
    runSiteCollectors(url, domain),
    fetchPageSpeedRich(url),
  ]);
  // Derive legacy PageSpeedData from psiRich.mobile (avoids duplicate PSI call)
  const m = psiRich.mobile;
  const pageSpeedData = m.available
    ? {
        performanceScore: (m.performanceScore ?? 0) / 100,
        mobileScore: (m.performanceScore ?? 0) / 100,
        lcp: m.lcpSeconds ?? 0,
        fcp: m.fcpSeconds ?? 0,
        cls: m.cls ?? 0,
        speedIndex: m.speedIndexSeconds ?? 0,
        ttfb: m.ttfbSeconds ?? 0,
        hasImages: m.topOpportunities.some(o => o.id.includes("image")),
        imageOptimizationScore: m.topOpportunities.some(o => o.id === "uses-optimized-images") ? 0.5 : 1,
        renderBlockingResources: m.topOpportunities.filter(o => o.id === "render-blocking-resources").length,
        passed: true,
        unavailable: false,
      }
    : {
        performanceScore: 0,
        mobileScore: 0,
        lcp: 0,
        fcp: 0,
        cls: 0,
        speedIndex: 0,
        ttfb: 0,
        hasImages: false,
        imageOptimizationScore: 0,
        renderBlockingResources: 0,
        passed: false,
        unavailable: true,
        errorReason: m.error,
      };
  const { scrapedData, scrapeDiagnostics } = scraperResult;
  const scrapeEnd = performance.now();

  // ── Phase 1A: Deterministic Classification ──────────────────────────────────
  const classStart = performance.now();
  const deterministicClassification = classifyWebsite(scrapedData);
  const classEnd = performance.now();

  // ── Phase 1.2: Technical Health & Passive Exposure Evaluator ─────────────
  // Evaluates content/headings on the RENDERED DOM so JS-rendered SPAs never
  // contradict themselves across Site Health vs Experience, while `onpage.thin_content`
  // reports raw-HTML JS-only rendering exactly once.
  const { evaluateTechnicalHealth } = await import("./technical-health");
  const technicalHealth = evaluateTechnicalHealth({
    url: scrapeDiagnostics.finalUrl || url,
    domain,
    collectors: siteCollectors,
    psi: psiRich,
    framework: siteCollectors.framework,
    rendered: {
      h1s: scrapedData.h1s ?? [],
      h2Count: scrapedData.h2s?.length ?? 0,
      h3Count: scrapedData.h3s?.length ?? 0,
      bodyWordCount: scrapedData.bodyWordCount ?? 0,
      imageCount: scrapedData.imageCount ?? 0,
      isJsShell: Boolean(scrapeDiagnostics.isJsShell),
    },
  });

  // ── Phase 1B: Structural Parser → Website Understanding (Deterministic) ───
  const wuStart = performance.now();
  const { parseStructuralFacts } = await import("./structural-parser");
  const structuralFacts = parseStructuralFacts(url, domain, scrapedData, scrapeDiagnostics, pageSpeedData);
  const { buildWebsiteUnderstanding } = await import("./website-understanding");
  const wuResult = buildWebsiteUnderstanding(structuralFacts);
  const websiteUnderstanding = wuResult.data;
  const wuEnd = performance.now();

  // ── Phase 1C: Evidence Engine (Deterministic) ──────────────────────────────
  const eeStart = performance.now();
  const { buildEvidenceGraph } = await import("./evidence-engine");
  const evidenceGraph = buildEvidenceGraph(structuralFacts, websiteUnderstanding as any);
  const eeEnd = performance.now();

  // ── Phase 1D: Classification Reconciliation ──────────────────────────────────
  const { reconcileClassification } = await import("./classifier");
  const classification = reconcileClassification(deterministicClassification, websiteUnderstanding, scrapeDiagnostics, wuResult.log);

  // ── Phase 4.2: Experience Intelligence Engine (Deterministic, Site-Type Aware) ─
  const { evaluateExperience } = await import("./experience-engine");
  const experienceReport = evaluateExperience({
    url: scrapeDiagnostics.finalUrl || url,
    siteType: websiteUnderstanding.websiteType || classification.websiteType || "unknown",
    businessModel: websiteUnderstanding.businessModel,
    title: scrapedData.title,
    metaDescription: scrapedData.metaDescription,
    h1s: scrapedData.h1s ?? [],
    h2Count: scrapedData.h2s?.length ?? 0,
    wordCount: scrapedData.bodyWordCount ?? 0,
    isJsShell: Boolean(scrapeDiagnostics.isJsShell),
    navLinks: scrapedData.navLinks ?? [],
    internalLinksCount: scrapedData.internalLinks ?? 0,
    ctaTexts: scrapedData.ctaTexts ?? [],
    primaryCTA: (websiteUnderstanding as unknown as { conversion?: { primaryCTA?: string | null } }).conversion?.primaryCTA ?? scrapedData.ctaTexts?.[0] ?? null,
    formCount: scrapedData.hasContactForm ? 1 : 0,
    formFieldCount: scrapedData.formFieldCount ?? 0,
    hasPricing: Boolean(scrapedData.hasPricing),
    hasTestimonials: Boolean(scrapedData.hasTestimonials),
    hasTrustBadges: Boolean(scrapedData.hasTrustBadges),
    hasPrivacyPolicy: Boolean(scrapedData.hasPrivacyPolicy),
    hasAboutPage: Boolean(scrapedData.hasAboutPage),
    hasContactForm: Boolean(scrapedData.hasContactForm),
    hasPhone: Boolean(scrapedData.hasPhone),
    hasEmail: Boolean(scrapedData.hasEmail),
    hasAddress: Boolean(scrapedData.hasAddress),
    hasSocialLinks: Boolean(scrapedData.hasSocialLinks),
    hasFooter: Boolean(scrapedData.hasFooter),
    hasOpenGraph: Boolean(siteCollectors.pageMeta?.hasOpenGraph),
    loginDetected: Boolean((websiteUnderstanding as unknown as { conversion?: { hasLoginFlow?: boolean } }).conversion?.hasLoginFlow),
    signupDetected: Boolean((websiteUnderstanding as unknown as { conversion?: { hasSignupFlow?: boolean } }).conversion?.hasSignupFlow),
    imageCount: scrapedData.imageCount ?? 0,
  });
  (websiteUnderstanding as unknown as { experienceReport?: unknown }).experienceReport = experienceReport;
  
  // ── Layer 2: Deterministic scoring (aligned with Section 8 Experience checks) ─
  const scores = calculateScores(scrapedData, pageSpeedData, scrapeDiagnostics.finalUrl || url);
  const { computeExperienceScores } = await import("./experience-engine/scores");
  const expScores = computeExperienceScores(experienceReport.findings);
  const expLabel = (v: number): "Excellent" | "Good" | "Needs work" | "Poor" =>
    v >= 80 ? "Excellent" : v >= 60 ? "Good" : v >= 40 ? "Needs work" : "Poor";
  scores.clarity = { ...scores.clarity, score: expScores.clarity, label: expLabel(expScores.clarity) };
  scores.trust = { ...scores.trust, score: expScores.trust, label: expLabel(expScores.trust) };
  scores.conversion = { ...scores.conversion, score: expScores.conversion, label: expLabel(expScores.conversion) };
  scores.overall = expScores.overall;

  // ── Phase 2: Category Audit ───────────────────────────────────────────────
  const catStart = performance.now();
  const { runCategoryAudit } = await import("./category-audits");
  const categoryAudit = runCategoryAudit(classification.websiteType, scrapedData, scores);
  const catEnd = performance.now();

  // ── Phase 3: Growth Intelligence ──────────────────────────────────────────
  // Re-run website understanding if classification changed significantly, or use existing.
  // Actually, we already have it from Phase 1B. Let's just use it.


  const geStart = performance.now();
  const { generateGrowthReport } = await import("./growth-engine");
  const geResult = await generateGrowthReport(websiteUnderstanding, categoryAudit.findings);
  const growthReport = geResult.data;
  
  // Calculate audit confidence here so it can be passed to Consultant Report
  const evidenceCoverage = (categoryAudit.findings.length > 0) ? categoryAudit.findings.filter(f => f.evidence && f.evidence.length > 0).length / categoryAudit.findings.length : 0;
  const understandingCompleteness = (websiteUnderstanding.businessModel !== "Unknown" && websiteUnderstanding.targetAudience !== "General Audience") ? 1 : 0.5;
  
  let auditConfidence: "HIGH" | "MEDIUM" | "LOW" = "HIGH";
  
  if (!scrapeDiagnostics.scrapeSuccess || classification.confidence < 0.40 || evidenceCoverage < 0.3) {
    auditConfidence = "LOW";
  } else if (classification.confidence < 0.75 || scrapeDiagnostics.scrapeQuality === "MEDIUM" || evidenceCoverage < 0.7 || understandingCompleteness < 1) {
    auditConfidence = "MEDIUM";
  }

  // Legacy V2 `consultant-engine` shim is retired from the default V3 pipeline (Sprint P5.3).
  // V3 reports consume `technicalHealth` + `experienceReport` + `evidenceGraph` directly.
  const runLegacyConsultant =
    request.includeLegacyConsultant === true || process.env.ENABLE_LEGACY_CONSULTANT === "true";
  let consultantReport: AuditRecord["consultantReport"] = null;
  if (runLegacyConsultant) {
    const { generateConsultantReport } = await import("./consultant-engine");
    consultantReport = await generateConsultantReport(
      scores,
      scrapedData,
      scrapeDiagnostics,
      classification,
      websiteUnderstanding,
      categoryAudit,
      pageSpeedData,
      "enterprise"
    );
  }
  const geEnd = performance.now();

  // ── Screenshots (optional, non-blocking) ──────────────────────────────────
  // Only attempt if ENABLE_SCREENSHOTS env var is set to avoid cold-start cost
  let screenshotData: ScreenshotData | null = null;
  if (process.env.ENABLE_SCREENSHOTS === "true") {
    try {
      const { captureScreenshots } = await import("@/lib/screenshot/capture");
      screenshotData = await captureScreenshots(url);
    } catch (err) {
      console.warn("Screenshot capture skipped:", err);
    }
  }

  // ── Layer 3: AI explanation (industry-aware) [LEGACY SIDE-BY-SIDE] ──────────
  const aiReport = await generateAIReport(
    domain, scores, scrapedData, pageSpeedData, screenshotData
  );

  const totalEnd = performance.now();
  const executionTiming = {
    scrapingMs: Math.round(scrapeEnd - scrapeStart),
    pageSpeedMs: Math.round(scrapeEnd - scrapeStart), // Parallel, approximate
    classificationMs: Math.round(classEnd - classStart),
    categoryAuditMs: Math.round(catEnd - catStart),
    websiteUnderstandingMs: Math.round(wuEnd - wuStart),
    growthEngineMs: Math.round(geEnd - geStart),
    totalMs: Math.round(totalEnd - totalStart),
  };

  const aiLogs = [wuResult.log, geResult.log];

  // Phase 0 metrics — deterministic core runs zero LLM calls
  const fallbackUsed = aiLogs.some(l => l.fallbackUsed);
  const aiAvailable = false;
  
  let aiFailureReasonCode: any = null;
  let aiFailureReasonMessage: string | null = null;
  
  if (fallbackUsed) {
    const errorLog = aiLogs.find(l => l.fallbackUsed && l.errorReason);
    const reason = errorLog?.errorReason || "";
    
    if (reason.includes("429") || reason.includes("RATE_LIMITED") || reason.includes("exhausted")) {
      aiFailureReasonCode = "QUOTA_EXCEEDED";
    } else if (reason.includes("503") || reason.includes("unavailable")) {
      aiFailureReasonCode = "SERVICE_UNAVAILABLE";
    } else if (reason.includes("API key not valid") || reason.includes("INVALID_API_KEY") || reason.includes("400")) {
      aiFailureReasonCode = "INVALID_API_KEY";
    } else if (reason.includes("timeout")) {
      aiFailureReasonCode = "TIMEOUT";
    } else {
      aiFailureReasonCode = "UNKNOWN";
    }
    aiFailureReasonMessage = reason.substring(0, 200); // cap length
  }

  // Calculate audit confidence
  // (already calculated above to pass to Consultant Engine)

  return {
    id:             crypto.randomUUID(),
    userId:         null,
    url,
    domain,
    shareToken:     generateShareToken(),
    isPublic:       true,
    scores,
    scrapedData,
    pageSpeedData,
    aiReport,
    classification,
    categoryAudit,
    websiteUnderstanding,
    evidenceGraph,
    technicalHealth,
    psiRich,
    cruxData: siteCollectors.crux,
    growthReport,
    consultantReport,
    executionTiming,
    aiLogs,
    aiAvailable,
    fallbackUsed,
    aiFailureReasonCode,
    aiFailureReasonMessage,
    auditConfidence,
    scrapeDiagnostics,
    screenshotData,
    isPaid:         false,
    paymentId:      null,
    createdAt:      new Date().toISOString(),
  };
}
