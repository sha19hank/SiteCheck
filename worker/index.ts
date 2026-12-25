// ═══════════════════════════════════════════════════════════════════════════════
// SiteCheck Background Worker (Sprint P1.1)
//
// Runs on your laptop during development and on Oracle Cloud Always Free later.
// Connects outbound to Supabase Postgres — no inbound ports required.
//
// Usage: npm run worker   (uses `npx tsx worker/index.ts` for `@/` path aliases)
// ═══════════════════════════════════════════════════════════════════════════════

import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { runAudit } from "../lib/audit";
import { crawlWebsite } from "../lib/audit/crawler";
import { renderUrlWithBrowser } from "../lib/audit/scraper";
import { evaluateSiteWideChecks, mergeSiteWideFindings } from "../lib/audit/technical-health";
import { diffTechnicalHealth, filterDueSites, shouldSendAlertEmail } from "../lib/audit/monitoring";
import { applyDiffVerifications } from "../lib/audit/fix-tracker";
import type { TrackedSite } from "../lib/audit/monitoring";
import { SupabaseJobRepository, WorkerLoop } from "../lib/jobs";
import { assertSafeUrl } from "../lib/security/url-guard";

// Minimal .env.local loader for standalone CLI execution (no dotenv dep needed)
function loadEnvFile(filename: string): void {
  const fullPath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(fullPath)) return;
  const content = fs.readFileSync(fullPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("[worker] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const workerId = process.env.WORKER_ID || `${os.hostname()}-${process.pid}`;
const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const repo = new SupabaseJobRepository(supabase);

const loop = new WorkerLoop(
  repo,
  async (job, reportProgress) => {
    const { url } = job.payload;

    await reportProgress({
      stage: "validating",
      message: "Validating URL safety",
      current: 0,
      total: 4,
    });
    await assertSafeUrl(url);

    if (job.auditId) {
      await supabase
        .from("audits")
        .update({ status: "running" })
        .eq("id", job.auditId);
    }

    await reportProgress({
      stage: "fetching",
      message: "Fetching page and running speed checks",
      current: 1,
      total: 4,
    });

    const record = await runAudit({ url });

    // Multi-page crawl (only runs when job requests pageLimit > 1)
    const pageLimit = Math.max(1, Math.min(500, job.payload.pageLimit ?? 1));
    let pagesDiscovered = 1;
    let pagesCrawled = record.scrapeDiagnostics?.scrapeSuccess ? 1 : 0;

    if (pageLimit > 1 && job.auditId) {
      await reportProgress({
        stage: "discovering",
        message: `Crawling up to ${pageLimit} pages`,
        current: 1,
        total: pageLimit,
      });

      const crawlResult = await crawlWebsite(
        url,
        { maxPages: pageLimit, maxDepth: 3, maxDurationMs: 120_000, delayMs: 250, maxJsRenders: 3 },
        {
          renderJsFn: renderUrlWithBrowser,
          onProgress: async (ev) => {
            await reportProgress({
              stage: "fetching",
              message: `Crawled ${ev.crawled} of ${ev.limit} pages (${ev.discovered} discovered)`,
              current: ev.crawled,
              total: ev.limit,
            });
          },
        }
      );

      pagesDiscovered = crawlResult.pagesDiscovered;
      pagesCrawled = crawlResult.pagesCrawled;

      // Evaluate multi-page site-wide faults and merge into technicalHealth + score
      if (record.technicalHealth && crawlResult.pages.length > 0) {
        const siteWideFindings = evaluateSiteWideChecks(crawlResult.pages, {
          totalDiscovered: crawlResult.pagesDiscovered,
          framework: record.technicalHealth.framework ?? null,
        });
        record.technicalHealth = mergeSiteWideFindings(record.technicalHealth, siteWideFindings);
      }

      await supabase.from("audit_pages").delete().eq("audit_id", job.auditId);
      if (crawlResult.pages.length > 0) {
        const pageRows = crawlResult.pages.map(p => ({
          audit_id: job.auditId,
          url: p.url,
          final_url: p.finalUrl,
          status: p.status,
          depth: p.depth,
          source: p.source,
          rendered_with_browser: p.renderedWithBrowser,
          is_js_shell: p.isJsShell,
          redirect_count: p.redirectCount,
          ttfb_ms: p.ttfbMs,
          html_size_bytes: p.htmlSizeBytes,
          content_fingerprint: p.contentFingerprint,
          error: p.error,
          facts: {
            title: p.title,
            metaDescription: p.metaDescription,
            h1: p.h1,
            h1Count: p.h1Count,
            headingOrderIssues: p.headingOrderIssues,
            lang: p.lang,
            canonical: p.canonical,
            robotsMeta: p.robotsMeta,
            hasOpenGraph: p.hasOpenGraph,
            hasViewport: p.hasViewport,
            bodyWordCount: p.bodyWordCount,
            missingAltCount: p.missingAltCount,
            totalImages: p.totalImages,
            structuredDataCount: p.structuredDataCount,
            invalidStructuredDataCount: p.invalidStructuredDataCount,
            emptyAnchorCount: p.emptyAnchorCount,
            mixedContentCount: p.mixedContentCount,
            internalLinks: p.internalLinks,
            externalLinks: p.externalLinks,
            redirectChain: p.redirectChain,
          },
        }));
        // Insert in chunks of 50 to keep payloads modest
        for (let i = 0; i < pageRows.length; i += 50) {
          await supabase.from("audit_pages").insert(pageRows.slice(i, i + 50));
        }
      }
    } else if (job.auditId) {
      // Always record the seed homepage row for 1-page scans so Page Explorer & Pages CSV are populated
      await supabase.from("audit_pages").delete().eq("audit_id", job.auditId);
      const sd = record.scrapedData;
      const diag = record.scrapeDiagnostics;
      await supabase.from("audit_pages").insert({
        audit_id: job.auditId,
        url: record.url,
        final_url: diag?.finalUrl || record.url,
        status: diag?.httpStatus ?? null,
        depth: 0,
        source: "seed",
        rendered_with_browser: Boolean(diag?.isJsShell),
        is_js_shell: Boolean(diag?.isJsShell),
        redirect_count: diag?.redirectCount ?? 0,
        ttfb_ms: record.pageSpeedData?.ttfb ? Math.round(record.pageSpeedData.ttfb) : null,
        html_size_bytes: diag?.htmlLength ?? 0,
        facts: {
          title: sd?.title ?? null,
          bodyWordCount: sd?.bodyWordCount ?? 0,
          missingAltCount: 0,
          emptyAnchorCount: 0,
          internalLinks: [],
          externalLinks: [],
        },
      });
    }

    await reportProgress({
      stage: "saving",
      message: "Saving audit results and evidence graph",
      current: 3,
      total: 4,
    });

    if (job.auditId) {
      const { error: updateError } = await supabase
        .from("audits")
        .update({
          status: "completed",
          url: record.url,
          domain: record.domain,
          score_overall: record.scores.overall,
          score_performance: record.scores.performance.score,
          score_trust: record.scores.trust.score,
          score_clarity: record.scores.clarity.score,
          score_conversion: record.scores.conversion.score,
          scores: record.scores,
          scraped_data: record.scrapedData,
          pagespeed_data: record.pageSpeedData,
          ai_report: record.aiReport,
          website_type: record.classification?.websiteType ?? "unknown",
          classification_confidence: record.classification?.confidence ?? 0,
          classification_scores: record.classification?.categoryScores ?? null,
          classification_reasoning: record.classification
            ? {
                evidence: record.classification.evidence,
                deterministicScore: record.classification.deterministicScore,
                aiAgreement: record.classification.aiAgreement,
                voteBreakdown: record.classification.voteBreakdown,
              }
            : null,
          category_audit: record.categoryAudit ?? null,
          website_understanding: record.websiteUnderstanding ?? null,
          evidence_graph: record.evidenceGraph ?? null,
          technical_health: record.technicalHealth ?? null,
          psi_rich: record.psiRich ?? null,
          crux_data: record.cruxData ?? null,
          site_health_score: record.technicalHealth?.siteHealthScore?.score ?? null,
          rule_version: record.technicalHealth?.ruleVersion ?? null,
          growth_report: record.growthReport ?? null,
          execution_timing: record.executionTiming ?? null,
          ai_logs: record.aiLogs ?? null,
          ai_available: false,
          fallback_used: record.fallbackUsed ?? false,
          ai_failure_reason_code: record.aiFailureReasonCode ?? null,
          ai_failure_reason_message: record.aiFailureReasonMessage ?? null,
          audit_confidence: record.auditConfidence ?? null,
          scrape_diagnostics: record.scrapeDiagnostics ?? null,
          consultant_report: record.consultantReport ?? null,
          pages_discovered: pagesDiscovered,
          pages_crawled: pagesCrawled,
          engine_version: "2.0.0",
        })
        .eq("id", job.auditId);

      if (updateError) {
        throw new Error(`Failed to persist audit ${job.auditId}: ${updateError.message}`);
      }

      // Persist normalized findings rows for fast multi-page queries & re-crawl diffs
      const findings = record.technicalHealth?.findings as Array<{
        ruleId: string;
        ruleVersion: string;
        domain: string;
        category: string;
        scope: string;
        status: string;
        level: string;
        title: string;
        observation: string;
        measuredValue: unknown;
        affectedUrls: string[];
        pagesEvaluated: number;
        pagesAffected: number;
      }> | undefined;

      if (findings && findings.length > 0) {
        await supabase.from("findings").delete().eq("audit_id", job.auditId);
        await supabase.from("findings").insert(
          findings.map(f => ({
            audit_id: job.auditId,
            rule_id: f.ruleId,
            rule_version: f.ruleVersion,
            domain: f.domain,
            category: f.category,
            scope: f.scope,
            status: f.status,
            level: f.level,
            title: f.title,
            observation: f.observation,
            measured_value: f.measuredValue ?? null,
            affected_urls: f.affectedUrls,
            pages_evaluated: f.pagesEvaluated,
            pages_affected: f.pagesAffected,
          }))
        );
      }

      // Persist server-verified fixes & send regression alert email on re-crawl / verify-fix
      if ((job.kind === "recrawl" || job.kind === "verify_fix") && record.technicalHealth) {
        try {
          const { data: currMeta } = await supabase
            .from("audits")
            .select("user_id, anon_token_hash")
            .eq("id", job.auditId)
            .single();

          let prevAudit: {
            technical_health: any;
            share_token: string;
            user_id: string | null;
            website_understanding: Record<string, any> | null;
          } | null = null;

          if (currMeta?.user_id || currMeta?.anon_token_hash) {
            let prevQuery = supabase
              .from("audits")
              .select("technical_health, share_token, user_id, website_understanding")
              .eq("domain", record.domain)
              .eq("status", "completed")
              .neq("id", job.auditId)
              .order("created_at", { ascending: false })
              .limit(1);

            if (currMeta.user_id) {
              prevQuery = prevQuery.eq("user_id", currMeta.user_id);
            } else if (currMeta.anon_token_hash) {
              prevQuery = prevQuery.is("user_id", null).eq("anon_token_hash", currMeta.anon_token_hash);
            }
            const res = await prevQuery.single();
            prevAudit = res.data ?? null;
          }

          if (prevAudit?.technical_health) {
            const diff = diffTechnicalHealth(prevAudit.technical_health, record.technicalHealth);

            if (diff.resolved.length > 0) {
              const verifiedTracker = applyDiffVerifications(
                prevAudit.website_understanding?.fixTracker,
                diff.resolved.map(i => i.ruleId),
                job.auditId
              );
              const nextWu = {
                ...(record.websiteUnderstanding || {}),
                fixTracker: verifiedTracker,
              };
              await supabase
                .from("audits")
                .update({ website_understanding: nextWu })
                .eq("id", job.auditId);
            }

            if (job.kind === "recrawl" && prevAudit.user_id && shouldSendAlertEmail(diff)) {
              const { data: profile } = await supabase
                .from("user_profiles")
                .select("email")
                .eq("id", prevAudit.user_id)
                .single();
              if (profile?.email) {
                const { sendCrawlAlertEmail, sendEmailSafe } = await import("../lib/email/sender");
                await sendEmailSafe(() =>
                  sendCrawlAlertEmail(profile.email, record.domain, prevAudit.share_token, {
                    scoreDelta: diff.scoreDelta,
                    newErrors: diff.newIssues.filter(i => i.level === "error").map(i => i.title),
                    regressed: diff.regressed.map(i => i.title),
                    resolvedCount: diff.summary.resolvedCount,
                  })
                );
              }
            }
          }
        } catch {
          // Verification carry-over and alert emails are non-fatal
        }
      }
    }
  },
  {
    workerId,
    pollIntervalMs: Number(process.env.WORKER_POLL_MS || 2000),
    heartbeatIntervalMs: Number(process.env.WORKER_HEARTBEAT_MS || 15000),
    staleSeconds: Number(process.env.WORKER_STALE_SECONDS || 120),
    onJobComplete: (job) => {
      console.log(`[worker:${workerId}] Completed job ${job.id} (${job.payload.url})`);
    },
    onJobError: (job, err, outcome) => {
      console.error(`[worker:${workerId}] Job ${job.id} -> ${outcome}:`, err);
      if (outcome === "failed" && job.auditId) {
        supabase
          .from("audits")
          .update({ status: "failed" })
          .eq("id", job.auditId)
          .then(() => undefined);
      }
    },
  }
);

function handleShutdown(signal: string): void {
  console.log(`[worker:${workerId}] Received ${signal}, finishing current job and stopping...`);
  clearInterval(schedulerTimer);
  loop.stop();
}

// Periodic scheduled re-crawl enqueue (every 15 minutes, non-fatal if table not migrated yet)
async function enqueueDueScheduledRecrawls(): Promise<void> {
  try {
    const { data: rows } = await supabase
      .from("sites")
      .select("id, user_id, domain, seed_url, schedule, last_audited_at")
      .neq("schedule", "none")
      .limit(100);

    if (!rows || rows.length === 0) return;
    const tracked: TrackedSite[] = rows.map(r => ({
      id: r.id,
      userId: r.user_id,
      domain: r.domain,
      seedUrl: r.seed_url,
      schedule: r.schedule,
      lastAuditedAt: r.last_audited_at,
    }));

    const due = filterDueSites(tracked);
    for (const site of due) {
      await repo.enqueue({
        auditId: null,
        kind: "recrawl",
        payload: { url: site.seedUrl, domain: site.domain, pageLimit: 25 },
      });
      await supabase
        .from("sites")
        .update({ last_audited_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", site.id);
    }
  } catch {
    // Non-fatal while schema migrations are pending
  }
}

const schedulerTimer = setInterval(() => {
  enqueueDueScheduledRecrawls().catch(() => undefined);
}, 15 * 60 * 1000);
if (typeof schedulerTimer.unref === "function") schedulerTimer.unref();

process.on("SIGINT", () => handleShutdown("SIGINT"));
process.on("SIGTERM", () => handleShutdown("SIGTERM"));

console.log(`[worker:${workerId}] Started and polling for jobs...`);
loop.start().then(() => {
  console.log(`[worker:${workerId}] Shutdown complete.`);
});
