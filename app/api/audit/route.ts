import { NextRequest, NextResponse } from "next/server";
import { runAudit } from "@/lib/audit";
import { createServiceClient } from "@/lib/supabase/server";
import { normalizeUrl, extractDomain, generateShareToken } from "@/lib/utils";
import { assertSafeUrl, UnsafeUrlError } from "@/lib/security/url-guard";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import {
  filterConsultantReport,
  filterSectionInsights,
  filterTechnicalHealth,
  filterPsiRich,
  FRESH_AUDIT_COOLDOWN_MS,
  isDevUnlockEnabled,
} from "@/lib/security/entitlements";
import {
  ANON_COOKIE_NAME,
  createSignedAnonCookie,
  verifySignedAnonCookie,
  getAnonCookieSecret,
} from "@/lib/auth/anon-cookie";
import { SupabaseJobRepository } from "@/lib/jobs";
import type { AuditResponse, PartialReport, AuditRecord } from "@/types";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    // Basic per-IP flood protection (backed by Postgres ledger in P3.1)
    const clientIp = extractClientIp(req.headers);
    const rate = checkRateLimit(`audit:${clientIp}`, 10, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many audit requests. Please wait a few minutes and try again." },
        { status: 429 }
      );
    }

    const body = await req.json() as {
      url?: string;
      email?: string;
      async?: boolean;
      pageLimit?: number;
      forceRefresh?: boolean;
    };
    const { url: rawUrl, email, async: asyncFlag, pageLimit, forceRefresh } = body;
    const isAsync = asyncFlag === true || req.nextUrl.searchParams.get("async") === "true";

    if (!rawUrl || typeof rawUrl !== "string") {
      return NextResponse.json({ error: "URL is required" }, { status: 400 });
    }

    const url = normalizeUrl(rawUrl);
    const domain = extractDomain(url);

    // Full SSRF validation (protocol, ports, credentials, private/metadata IPs, DNS)
    try {
      await assertSafeUrl(url);
    } catch (err) {
      const msg = err instanceof UnsafeUrlError ? err.message : "Invalid or unsafe URL";
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    let supabase: Awaited<ReturnType<typeof createServiceClient>> | null = null;
    let userId: string | null = null;

    try {
      if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
        supabase = await createServiceClient();
      }
      
      // Fetch authenticated user context (getUser verifies JWT server-side)
      const { createClient } = await import("@/lib/supabase/server");
      const userClient = await createClient();
      const { data: { user } } = await userClient.auth.getUser();
      userId = user?.id || null;
    } catch (e) {
      console.warn("Supabase client init failed, running in memory-only mode");
    }

    // Identify anonymous visitor via signed HTTP-only cookie (strictly per-actor isolation)
    const anonSecret = getAnonCookieSecret();
    const existingAnon = verifySignedAnonCookie(req.cookies.get(ANON_COOKIE_NAME)?.value, anonSecret);
    let anonTokenHash = existingAnon.valid ? existingAnon.tokenHash : null;
    let newAnonCookieValue: string | null = null;
    if (!userId && !anonTokenHash) {
      const created = createSignedAnonCookie(anonSecret);
      anonTokenHash = created.tokenHash;
      newAnonCookieValue = created.cookieValue;
    }

    const attachAnonCookie = (res: NextResponse): NextResponse => {
      if (newAnonCookieValue) {
        res.cookies.set(ANON_COOKIE_NAME, newAnonCookieValue, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          maxAge: 60 * 60 * 24 * 365,
        });
      }
      return res;
    };

    // Short per-actor anti-double-click cooldown ONLY (2 min, same user/guest, same URL).
    // NEVER returns another user's audit, and bypassed by explicit `forceRefresh: true`.
    if (supabase && !forceRefresh && (userId || anonTokenHash)) {
      try {
        const cooldownSince = new Date(Date.now() - FRESH_AUDIT_COOLDOWN_MS).toISOString();
        let cooldownQuery = supabase
          .from("audits")
          .select("*")
          .eq("url", url)
          .eq("status", "completed")
          .gte("created_at", cooldownSince)
          .order("created_at", { ascending: false })
          .limit(1);

        cooldownQuery = userId
          ? cooldownQuery.eq("user_id", userId)
          : cooldownQuery.is("user_id", null).eq("anon_token_hash", anonTokenHash!);

        const { data: recentOwn } = await cooldownQuery.maybeSingle();
        if (recentOwn) {
          const isPaid = Boolean(recentOwn.is_paid) || isDevUnlockEnabled();
          const report = buildPartialReportFromRow(recentOwn);
          return attachAnonCookie(
            NextResponse.json({
              auditId: recentOwn.id,
              shareToken: recentOwn.share_token,
              partialReport: { ...report, isPaid },
              technicalHealth: filterTechnicalHealth(recentOwn.technical_health, isPaid),
              psiRich: filterPsiRich(recentOwn.psi_rich, isPaid),
              cached: true,
              cooldown: true,
            })
          );
        }
      } catch (cacheErr) {
        console.warn("Cooldown check failed, proceeding with fresh audit");
      }
    }

    // Async queue mode (Sprint P1.1): create queued audit + job row and return 202
    if (isAsync && supabase) {
      const auditId = crypto.randomUUID();
      const shareToken = generateShareToken();
      const safePageLimit = Math.max(1, Math.min(25, Number(pageLimit) || 1));

      const { error: auditInsertErr } = await supabase.from("audits").insert({
        id: auditId,
        user_id: userId,
        anon_token_hash: userId ? null : anonTokenHash,
        url,
        domain,
        share_token: shareToken,
        is_public: false,
        is_paid: false,
        status: "queued",
        page_limit: safePageLimit,
        pages_discovered: 0,
        pages_crawled: 0,
      });

      if (auditInsertErr) {
        throw new Error(`Failed to queue audit: ${auditInsertErr.message}`);
      }

      if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        try {
          await supabase.from("email_leads").upsert(
            { email, audit_id: auditId, source: "free_report_gate" },
            { onConflict: "email" }
          );
        } catch { /* non-fatal */ }
      }

      const repo = new SupabaseJobRepository(supabase);
      const job = await repo.enqueue({
        auditId,
        kind: "audit",
        payload: { url, domain, pageLimit: safePageLimit, email },
      });

      return attachAnonCookie(
        NextResponse.json(
          {
            jobId: job.id,
            auditId,
            shareToken,
            status: "queued",
          },
          { status: 202 }
        )
      );
    }

    // Run audit (sync mode kept for backwards compatibility until P1.3 switches UI to polling)
    console.error(">>> [DEBUG] Starting runAudit for:", url);
    const record = await runAudit({ url });
    console.error(">>> [DEBUG] Generated audit token:", record.shareToken);

    // Persist
    if (supabase) {
      // Email capture
      if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        try {
          await supabase.from("email_leads").upsert(
            { email, audit_id: record.id, source: "free_report_gate" },
            { onConflict: "email" }
          );
        } catch { /* non-fatal */ }
      }

      console.error(">>> [DEBUG] Attempting Supabase insert for audit:", record.id);
      
      // --- Temporary Schema Validation ---
      const { data: schemaCheckData, error: schemaCheckError } = await supabase.from('audits').select('*').limit(1);
      if (!schemaCheckError) {
        const availableColumns = schemaCheckData && schemaCheckData.length > 0 
            ? Object.keys(schemaCheckData[0]) 
            : [];
        const expectedColumns = [
          'id', 'user_id', 'url', 'domain', 'share_token', 'is_public', 
          'score_overall', 'score_performance', 'score_trust', 'score_clarity', 'score_conversion', 
          'scores', 'scraped_data', 'pagespeed_data', 'ai_report', 'is_paid', 'payment_id', 
          'created_at', 'website_type', 'classification_confidence', 'classification_scores', 
          'classification_reasoning', 'category_audit', 'website_understanding', 'growth_report',
          'execution_timing', 'ai_logs'
        ];
        if (availableColumns.length > 0) {
          const missingColumns = expectedColumns.filter(c => !availableColumns.includes(c));
          if (missingColumns.length > 0) {
            console.warn(`⚠️ [SCHEMA WARNING] The following expected columns are missing in the Supabase schema cache: ${missingColumns.join(', ')}`);
            console.warn(`If you recently ran a migration, execute: NOTIFY pgrst, 'reload schema' in the SQL editor.`);
          }
        }
      } else {
        console.warn(`⚠️ [SCHEMA WARNING] Could not verify schema: ${schemaCheckError.message}`);
      }
      // -----------------------------------
      
      const insertPayload = {
        id:                        record.id,
        user_id:                   userId,
        anon_token_hash:           userId ? null : anonTokenHash,
        url:                       record.url,
        domain:                    record.domain,
        share_token:               record.shareToken,
        is_public:                 false,
        score_overall:             record.scores.overall,
        score_performance:         record.scores.performance.score,
        score_trust:               record.scores.trust.score,
        score_clarity:             record.scores.clarity.score,
        score_conversion:          record.scores.conversion.score,
        scores:                    record.scores,
        scraped_data:              record.scrapedData,
        pagespeed_data:            record.pageSpeedData,
        ai_report:                 record.aiReport,
        website_type:              record.classification?.websiteType ?? "unknown",
        classification_confidence: record.classification?.confidence ?? 0,
        classification_scores:     record.classification?.categoryScores ?? null,
        classification_reasoning:  record.classification ? {
          evidence: record.classification.evidence,
          deterministicScore: record.classification.deterministicScore,
          aiAgreement: record.classification.aiAgreement,
          voteBreakdown: record.classification.voteBreakdown
        } : null,
        category_audit:            record.categoryAudit ?? null,
        website_understanding:     record.websiteUnderstanding ?? null,
        evidence_graph:            record.evidenceGraph ?? null,
        technical_health:          record.technicalHealth ?? null,
        psi_rich:                  record.psiRich ?? null,
        crux_data:                 record.cruxData ?? null,
        site_health_score:         record.technicalHealth?.siteHealthScore?.score ?? null,
        rule_version:              record.technicalHealth?.ruleVersion ?? null,
        growth_report:             record.growthReport ?? null,
        execution_timing:          record.executionTiming ?? null,
        ai_logs:                   record.aiLogs ?? null,
        ai_available:              record.aiAvailable ?? null,
        fallback_used:             record.fallbackUsed ?? null,
        ai_failure_reason_code:    record.aiFailureReasonCode ?? null,
        ai_failure_reason_message: record.aiFailureReasonMessage ?? null,
        audit_confidence:          record.auditConfidence ?? null,
        scrape_diagnostics:        record.scrapeDiagnostics ?? null,
        consultant_report:         record.consultantReport ?? null,
        is_paid:                   false,
      };

      console.error(">>> [DEBUG] Insert Payload Keys:", Object.keys(insertPayload));

      const { data: insertData, error: insertError } = await supabase
        .from("audits")
        .insert(insertPayload)
        .select();

      console.error(">>> [DEBUG] Supabase Insert Result Data:", insertData);
      console.error(">>> [DEBUG] Supabase Insert Error:", insertError);

      if (insertError) {
        throw new Error(`DB Insert Failed: ${insertError.message}`);
      }
    }

    console.error(">>> [DEBUG] Returning success to client with token:", record.shareToken);

    return NextResponse.json({
      auditId:       record.id,
      shareToken:    record.shareToken,
      partialReport: buildPartialReportFromRecord(record),
      technicalHealth: filterTechnicalHealth(record.technicalHealth, false),
      psiRich: filterPsiRich(record.psiRich, false),
    } satisfies AuditResponse & { technicalHealth?: unknown; psiRich?: unknown });

  } catch (err) {
    console.error("Audit error:", err);
    const message = err instanceof Error ? err.message : "Audit failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildPartialReportFromRow(row: Record<string, any>): PartialReport {
  const scores = row.scores;
  const ai = row.ai_report;
  const isPaid = Boolean(row.is_paid);
  return {
    domain: row.domain,
    url:    row.url,
    scores,
    consultantSummary: ai?.consultantSummary || "",
    overallNarrative:  ai?.overallNarrative || "",
    quickWins:         ai?.quickWins || [],
    sectionInsights:   filterSectionInsights(ai?.sectionInsights, isPaid),
    consultantReport:  filterConsultantReport(row.consultant_report, isPaid) ?? undefined,
    isPaid,
    createdAt: row.created_at,
  };
}

function buildPartialReportFromRecord(record: AuditRecord): PartialReport {
  const ai = record.aiReport;
  return {
    domain: record.domain,
    url:    record.url,
    scores: record.scores,
    consultantSummary: ai?.consultantSummary || "",
    overallNarrative:  ai?.overallNarrative || "",
    quickWins:         ai?.quickWins || [],
    sectionInsights:   filterSectionInsights(ai?.sectionInsights, false),
    consultantReport:  filterConsultantReport(record.consultantReport, false) ?? undefined,
    isPaid:    false,
    createdAt: record.createdAt,
  };
}
