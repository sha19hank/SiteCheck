// ═══════════════════════════════════════════════════════════════════════════════
// Portable V3 Full-Report PDF Generator (@react-pdf/renderer — ZERO Chromium!)
//
// Renders ALL 11 sections of the v3.1 SiteCheck report cleanly with zero
// truncation. Works on Netlify Free, local dev, and Oracle Cloud without
// Puppeteer. Supports Agency white-label branding.
// ═══════════════════════════════════════════════════════════════════════════════

import React from "react";
import { Document, Page, View, Text, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import type { TechnicalHealthReport, Finding } from "@/lib/audit/technical-health/types";
import type { PageSpeedRichData } from "@/lib/audit/pagespeed-rich";
import type { CruxResult } from "@/lib/audit/collectors/types";
import type { ExperienceReport } from "@/lib/audit/experience-engine/types";
import { mergeActionableFindings } from "@/lib/audit/experience-engine/scores";
import type { FixTrackerMap } from "@/lib/audit/fix-tracker";

export interface WhiteLabelOptions {
  brandName?: string;
  brandColor?: string;
  footerText?: string;
}

export interface PdfUnderstandingSummary {
  websiteType: string;
  primaryGoal: string;
  targetAudience: string;
  businessModel?: string;
  primaryCTA?: string | null;
  journeySteps?: string[];
  confidence?: number;
}

export interface PdfExperienceScores {
  overall: number;
  trust: number;
  clarity: number;
  conversion: number;
}

export interface PdfPageRow {
  url: string;
  status: number | null;
  depth: number;
  title: string | null;
  wordCount: number;
  ttfbMs: number | null;
  isOrphan?: boolean;
}

export interface PdfEvidenceItem {
  id: string;
  category: string;
  title: string;
  confidence?: number;
}

export interface V3PdfInput {
  domain: string;
  url: string;
  createdAt: string;
  pagesCrawled: number;
  pagesDiscovered: number;
  technicalHealth: TechnicalHealthReport;
  psiRich?: PageSpeedRichData | null;
  cruxData?: CruxResult | null;
  understanding?: PdfUnderstandingSummary | null;
  experienceScores?: PdfExperienceScores | null;
  experienceReport?: ExperienceReport | null;
  fixTracker?: FixTrackerMap | null;
  pages?: PdfPageRow[];
  evidenceTotal?: number;
  evidenceSample?: PdfEvidenceItem[];
  engineVersion?: string;
  whiteLabel?: WhiteLabelOptions;
}

function sanitizeHexColor(raw?: string): string {
  if (!raw) return "#0d9488";
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : "#0d9488";
}

function levelColor(level: Finding["level"], status: Finding["status"]): string {
  if (status === "pass") return "#047857";
  if (status === "unknown") return "#64748b";
  if (level === "error") return "#be123c";
  if (level === "warning") return "#b45309";
  return "#475569";
}

function priorityLabel(level: Finding["level"], status: Finding["status"]): string {
  if (status === "pass") return "PASS";
  if (status === "unknown") return "N/A";
  if (level === "error") return "HIGH";
  if (level === "warning") return "MEDIUM";
  return "LOW";
}

const S = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    backgroundColor: "#ffffff",
    paddingTop: 38,
    paddingBottom: 42,
    paddingHorizontal: 38,
    color: "#0f172a",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 10,
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  brandMark: { width: 15, height: 15, borderRadius: 4 },
  brandTitle: { fontSize: 12, fontFamily: "Helvetica-Bold" },
  metaRight: { alignItems: "flex-end" },
  metaDomain: { fontSize: 10, fontFamily: "Helvetica-Bold", color: "#1e293b" },
  metaDate: { fontSize: 8, color: "#64748b", marginTop: 1 },
  heroBox: {
    flexDirection: "row",
    backgroundColor: "#f8fafc",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 14,
    marginBottom: 12,
    gap: 14,
    alignItems: "center",
  },
  scoreBadge: {
    width: 58,
    height: 58,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  scoreText: { fontSize: 20, fontFamily: "Helvetica-Bold" },
  scoreSub: { fontSize: 6.5, textTransform: "uppercase", color: "#64748b", marginTop: 1 },
  heroContent: { flex: 1 },
  heroHeading: { fontSize: 13, fontFamily: "Helvetica-Bold", marginBottom: 3 },
  heroNote: { fontSize: 8.2, color: "#475569", lineHeight: 1.4 },
  kpiRow: { flexDirection: "row", gap: 6, marginBottom: 10 },
  kpiBox: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 6,
    padding: 8,
    backgroundColor: "#ffffff",
  },
  kpiLabel: { fontSize: 7, color: "#64748b", textTransform: "uppercase" },
  kpiValue: { fontSize: 12, fontFamily: "Helvetica-Bold", marginTop: 2 },
  kpiSub: { fontSize: 7, color: "#64748b", marginTop: 1 },
  sectionKicker: { fontSize: 6.5, fontFamily: "Helvetica-Bold", textTransform: "uppercase", color: "#0d9488", marginTop: 12, marginBottom: 2 },
  sectionTitle: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    marginBottom: 6,
    paddingBottom: 3,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  subTitle: { fontSize: 8.5, fontFamily: "Helvetica-Bold", color: "#334155", marginTop: 7, marginBottom: 4, textTransform: "uppercase" },
  disclaimer: { fontSize: 7.5, color: "#64748b", marginBottom: 6, lineHeight: 1.35 },
  card: {
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 6,
    padding: 8,
    marginBottom: 6,
  },
  compactRow: {
    borderBottomWidth: 0.5,
    borderBottomColor: "#e2e8f0",
    paddingVertical: 2.5,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  rowLeft: { flex: 1 },
  rowTitle: { fontSize: 8, fontFamily: "Helvetica-Bold", color: "#1e293b" },
  rowObs: { fontSize: 7.2, color: "#475569", marginTop: 1, lineHeight: 1.3 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 3 },
  cardTitle: { fontSize: 8.8, fontFamily: "Helvetica-Bold", flex: 1, paddingRight: 8 },
  statusTag: { fontSize: 7, fontFamily: "Helvetica-Bold", textTransform: "uppercase" },
  bodyText: { fontSize: 7.8, color: "#334155", lineHeight: 1.38, marginBottom: 2 },
  promptBox: {
    marginTop: 3,
    backgroundColor: "#f8fafc",
    borderWidth: 0.75,
    borderColor: "#cbd5e1",
    borderRadius: 4,
    padding: 5,
  },
  promptText: { fontSize: 7, color: "#1e293b", lineHeight: 1.32 },
  mutedText: { fontSize: 7.2, color: "#64748b", lineHeight: 1.32 },
  grid3: { flexDirection: "row", gap: 6, marginBottom: 6 },
  bucket: { flex: 1, borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 6, padding: 8 },
  bucketTitle: { fontSize: 7.5, fontFamily: "Helvetica-Bold", textTransform: "uppercase", marginBottom: 4 },
  bucketItem: { fontSize: 7.3, color: "#334155", marginBottom: 2, lineHeight: 1.3 },
  footer: {
    position: "absolute",
    bottom: 18,
    left: 38,
    right: 38,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    paddingTop: 5,
  },
  footerText: { fontSize: 7.2, color: "#94a3b8" },
});

function SectionHead(kicker: string, title: string, color: string) {
  return React.createElement(
    View,
    { key: `head-${kicker}`, wrap: false, minPresenceAhead: 130 } as never,
    React.createElement(Text, { style: [S.sectionKicker, { color }] as never }, kicker),
    React.createElement(Text, { style: S.sectionTitle }, title)
  );
}

function V3PdfDocument(input: V3PdfInput) {
  const brandName = (input.whiteLabel?.brandName || "SiteCheck").slice(0, 48);
  const brandColor = sanitizeHexColor(input.whiteLabel?.brandColor);
  const footerText = (input.whiteLabel?.footerText || `${brandName} — Deterministic Website Audit`).slice(0, 80);
  const dateStr = new Date(input.createdAt).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const th = input.technicalHealth;
  const score = th.siteHealthScore.score;
  const actionable = mergeActionableFindings(
    th.findings,
    input.experienceReport,
    input.url,
    th.framework ?? null
  );
  const quickWins = actionable.slice(0, 3);
  const securityFindings = th.findings.filter(f => f.category === "security_exposure");
  const otherFindings = th.findings.filter(f => f.category !== "security_exposure");

  const byCategory = new Map<string, Finding[]>();
  for (const f of otherFindings) {
    const arr = byCategory.get(f.category) ?? [];
    arr.push(f);
    byCategory.set(f.category, arr);
  }

  const fixToday = actionable.filter(f => f.level === "error");
  const thisWeek = actionable.filter(f => f.level === "warning");
  const nextSprint = actionable.filter(f => f.level === "notice");
  const tracker = input.fixTracker ?? {};
  const statusTag = (ruleId: string) => {
    const st = tracker[ruleId]?.status;
    if (st === "verified") return "[Verified] ";
    if (st === "fixed") return "[Fixed] ";
    if (st === "in_progress") return "[In Progress] ";
    return "[New] ";
  };

  const mob = input.psiRich?.mobile;
  const desk = input.psiRich?.desktop;
  const wu = input.understanding;
  const exp = input.experienceScores;
  const pages = input.pages ?? [];
  const evidenceSample = input.evidenceSample ?? [];

  const speedBox = (label: string, s: NonNullable<typeof mob> | null | undefined) =>
    React.createElement(
      View,
      { key: label, style: [S.bucket, { flex: 1 }] as never, wrap: false },
      React.createElement(Text, { style: S.bucketTitle }, label),
      !s || !s.available
        ? React.createElement(Text, { style: S.mutedText }, "PageSpeed Insights data unavailable for this strategy.")
        : React.createElement(
            View,
            null,
            React.createElement(
              Text,
              { style: S.bodyText },
              `Performance: ${s.performanceScore ?? "—"}/100 · Accessibility: ${s.accessibilityScore ?? "—"}/100`
            ),
            React.createElement(
              Text,
              { style: S.bodyText },
              `SEO: ${s.seoScore ?? "—"}/100 · Best Practices: ${s.bestPracticesScore ?? "—"}/100`
            ),
            React.createElement(
              Text,
              { style: S.mutedText },
              `LCP: ${s.lcpSeconds !== null ? `${s.lcpSeconds.toFixed(2)}s` : "—"} · CLS: ${s.cls ?? "—"} · TBT: ${s.tbtMs !== null ? `${s.tbtMs}ms` : "—"}`
            ),
            React.createElement(
              Text,
              { style: S.mutedText },
              `FCP: ${s.fcpSeconds !== null ? `${s.fcpSeconds.toFixed(2)}s` : "—"} · Total weight: ${s.totalByteWeightKb !== null ? `${s.totalByteWeightKb} KB` : "—"}`
            ),
            Array.isArray(s.topOpportunities) && s.topOpportunities.length > 0
              ? React.createElement(
                  View,
                  { style: { marginTop: 4, paddingTop: 4, borderTopWidth: 0.5, borderTopColor: "#e2e8f0" } },
                  React.createElement(Text, { style: [S.kpiLabel, { marginBottom: 2 }] as never }, "Top Opportunities"),
                  ...s.topOpportunities.slice(0, 5).map(opp =>
                    React.createElement(
                      Text,
                      { key: `${label}-${opp.id}`, style: S.rowObs },
                      `- ${opp.title}${opp.displayValue ? ` (${opp.displayValue})` : ""}`
                    )
                  )
                )
              : null
          )
    );

  // Single flowing Page so @react-pdf/renderer packs all 11 sections naturally with zero orphan gaps!
  return React.createElement(
    Document,
    { title: `${brandName} Full Audit Report — ${input.domain}`, author: brandName },
    React.createElement(
      Page,
      { size: "A4", style: S.page, wrap: true },
      // Document header (repeats on top of page 1)
      React.createElement(
        View,
        { style: S.header },
        React.createElement(
          View,
          { style: S.brandRow },
          React.createElement(View, { style: [S.brandMark, { backgroundColor: brandColor }] as never }),
          React.createElement(Text, { style: S.brandTitle }, brandName)
        ),
        React.createElement(
          View,
          { style: S.metaRight },
          React.createElement(Text, { style: S.metaDomain }, input.domain),
          React.createElement(
            Text,
            { style: S.metaDate },
            `${dateStr} · ${input.pagesCrawled}/${Math.max(input.pagesCrawled, input.pagesDiscovered)} page(s) scanned`
          )
        )
      ),

      // ── SECTION 1: Health Snapshot ──────────────────────────────────────────
      SectionHead("Section 1 of 11", "Website Health Snapshot", brandColor),
      React.createElement(
        View,
        { style: S.heroBox, wrap: false },
        React.createElement(
          View,
          { style: [S.scoreBadge, { borderColor: brandColor }] as never },
          React.createElement(Text, { style: [S.scoreText, { color: brandColor }] as never }, score === null ? "—" : `${score}`),
          React.createElement(Text, { style: S.scoreSub }, "Health")
        ),
        exp
          ? React.createElement(
              View,
              { style: [S.scoreBadge, { borderColor: exp.overall >= 80 ? "#047857" : exp.overall >= 60 ? "#b45309" : "#be123c" }] as never },
              React.createElement(
                Text,
                { style: [S.scoreText, { color: exp.overall >= 80 ? "#047857" : exp.overall >= 60 ? "#b45309" : "#be123c" }] as never },
                `${Math.round(exp.overall)}`
              ),
              React.createElement(Text, { style: S.scoreSub }, "Experience")
            )
          : null,
        React.createElement(
          View,
          { style: S.heroContent },
          React.createElement(Text, { style: S.heroHeading }, `Full Audit Report — ${input.domain}`),
          React.createElement(
            Text,
            { style: S.heroNote },
            score === null
              ? "Fewer than 50% of applicable checks could be evaluated; no score is shown."
              : `Deterministic audit covering ${Math.round(th.siteHealthScore.coverageRatio * 100)}% of applicable checks (rules v${th.ruleVersion}). See sitecheck.ai/methodology for how scores work.`
          ),
          React.createElement(Text, { style: S.mutedText }, `Scanned URL: ${input.url}${th.framework?.label ? ` · Stack: ${th.framework.label}` : ""}`),
          th.findings.some(f => f.ruleId === "onpage.thin_content" && f.status === "fail")
            ? React.createElement(
                Text,
                { style: [S.statusTag, { color: "#b45309", marginTop: 3 }] as never },
                "JS-ONLY CONTENT: Main copy loads after JavaScript runs — some search and social crawlers see a blank page."
              )
            : null
        )
      ),
      React.createElement(
        View,
        { style: S.kpiRow, wrap: false },
        ...[
          ["Errors", `${th.counts.errors}`, "#be123c"],
          ["Warnings", `${th.counts.warnings}`, "#b45309"],
          ["Exposure", `${th.counts.exposureIssues}`, "#6d28d9"],
          ["Passed", `${th.counts.passed}`, "#047857"],
        ].map(([label, val, col]) =>
          React.createElement(
            View,
            { key: label, style: S.kpiBox },
            React.createElement(Text, { style: S.kpiLabel }, label),
            React.createElement(Text, { style: [S.kpiValue, { color: col }] as never }, val)
          )
        )
      ),

      // ── SECTION 2: Website in 60 Seconds ────────────────────────────────────
      SectionHead("Section 2 of 11", "Website in 60 Seconds", brandColor),
      React.createElement(
        View,
        { style: S.card, wrap: false },
        !wu
          ? React.createElement(Text, { style: S.mutedText }, "Website understanding summary not recorded for this scan.")
          : React.createElement(
              View,
              null,
              React.createElement(
                View,
                { style: S.kpiRow },
                React.createElement(
                  View,
                  { style: S.kpiBox },
                  React.createElement(Text, { style: S.kpiLabel }, "Detected Type"),
                  React.createElement(Text, { style: S.bodyText }, `${wu.websiteType.replace("_", " ")} (${Math.round((wu.confidence ?? 0) * 100)}%)`)
                ),
                React.createElement(
                  View,
                  { style: S.kpiBox },
                  React.createElement(Text, { style: S.kpiLabel }, "Primary Purpose"),
                  React.createElement(Text, { style: S.bodyText }, wu.primaryGoal)
                ),
                React.createElement(
                  View,
                  { style: S.kpiBox },
                  React.createElement(Text, { style: S.kpiLabel }, "Audience"),
                  React.createElement(Text, { style: S.bodyText }, wu.targetAudience)
                ),
                React.createElement(
                  View,
                  { style: S.kpiBox },
                  React.createElement(Text, { style: S.kpiLabel }, "Primary CTA"),
                  React.createElement(Text, { style: S.bodyText }, wu.primaryCTA || "Not clearly detected")
                )
              ),
              wu.journeySteps && wu.journeySteps.length > 0
                ? React.createElement(Text, { style: S.mutedText }, `Detected Visitor Path: ${wu.journeySteps.join("  ->  ")}`)
                : null
            )
      ),

      // ── SECTION 3: Top 3 Quick Wins ─────────────────────────────────────────
      SectionHead("Section 3 of 11", "Top 3 Quick Wins", brandColor),
      ...(quickWins.length === 0
        ? [React.createElement(Text, { key: "qw-none", style: S.bodyText }, "No failing or warning checks detected.")]
        : quickWins.map((f, i) =>
            React.createElement(
              View,
              { key: `qw-${f.id}`, style: S.card, wrap: false },
              React.createElement(
                View,
                { style: S.cardTop },
                React.createElement(Text, { style: S.cardTitle }, `${i + 1}. ${f.title}`),
                React.createElement(Text, { style: [S.statusTag, { color: levelColor(f.level, f.status) }] as never }, priorityLabel(f.level, f.status))
              ),
              React.createElement(Text, { style: S.bodyText }, `Proof: ${f.observation}`),
              React.createElement(Text, { style: S.mutedText }, `Direction: ${f.fix}`)
            )
          )),

      // ── SECTION 4: What Changed & Progress ──────────────────────────────────
      SectionHead("Section 4 of 11", "What Changed & Progress", brandColor),
      React.createElement(
        View,
        { style: S.card, wrap: false },
        React.createElement(
          Text,
          { style: S.bodyText },
          "Baseline crawl recorded. Re-audit this site after applying fixes to compare Site Health Score, see Resolved / New / Regressed issues, and run per-issue Verify Fix checks."
        )
      ),

      // ── SECTION 5: Security & Public Exposure Check (ALL checks!) ───────────
      SectionHead("Section 5 of 11", `Security & Public Exposure Check (${securityFindings.length} checks)`, brandColor),
      React.createElement(
        Text,
        { style: S.disclaimer },
        "Basic passive, read-only configuration and public exposure checks (HTML/JS bundles, headers, TLS, SPF/DMARC). Secret matches are always redacted. This is not a penetration test or active security audit."
      ),
      ...securityFindings.map(f =>
        React.createElement(
          View,
          { key: `sec-${f.id}`, style: S.compactRow, wrap: false },
          React.createElement(
            View,
            { style: S.rowLeft },
            React.createElement(Text, { style: S.rowTitle }, f.title),
            React.createElement(Text, { style: S.rowObs }, f.observation)
          ),
          React.createElement(Text, { style: [S.statusTag, { color: levelColor(f.level, f.status) }] as never }, f.status === "unknown" ? "N/A" : f.status)
        )
      ),

      // ── SECTION 6: Site Health & Full Check Audit + Page Explorer ───────────
      SectionHead("Section 6 of 11", `Site Health & Multi-Page Audit (${otherFindings.length} checks)`, brandColor),
      React.createElement(
        Text,
        { style: S.disclaimer },
        "Status: pass / warn / fail / N/A (not applicable checks are excluded from scoring)."
      ),
      ...Array.from(byCategory.entries()).flatMap(([category, items]) => [
        React.createElement(Text, { key: `cat-${category}`, style: S.subTitle }, category.replace(/_/g, " ")),
        ...items.map(f =>
          React.createElement(
            View,
            { key: `all-${f.id}`, style: S.compactRow, wrap: false },
            React.createElement(
              View,
              { style: S.rowLeft },
              React.createElement(Text, { style: S.rowTitle }, f.title),
              React.createElement(Text, { style: S.rowObs }, f.observation)
            ),
            React.createElement(Text, { style: [S.statusTag, { color: levelColor(f.level, f.status) }] as never }, f.status === "unknown" ? "N/A" : f.status)
          )
        ),
      ]),
      ...(pages.length > 0
        ? [
            React.createElement(Text, { key: "pages-sub", style: S.subTitle }, `Crawled Pages (${pages.length})`),
            ...pages.slice(0, 50).map(p =>
              React.createElement(
                View,
                { key: `pg-${p.url}`, style: S.compactRow, wrap: false },
                React.createElement(
                  View,
                  { style: S.rowLeft },
                  React.createElement(Text, { style: S.rowTitle }, p.url),
                  React.createElement(
                    Text,
                    { style: S.rowObs },
                    `HTTP ${p.status ?? "—"} · Depth ${p.depth} · ${p.wordCount} words · TTFB ${p.ttfbMs ?? "—"}ms${p.isOrphan ? " · Orphan" : ""}`
                  )
                ),
                React.createElement(Text, { style: S.statusTag }, p.status && p.status < 400 ? "OK" : `${p.status ?? "ERR"}`)
              )
            ),
          ]
        : []),

      // ── SECTION 7: Core Web Vitals & Speed Lab ──────────────────────────────
      SectionHead("Section 7 of 11", "Core Web Vitals & Speed Lab", brandColor),
      React.createElement(
        View,
        { style: S.grid3, wrap: false },
        speedBox("Lighthouse — Mobile", mob),
        speedBox("Lighthouse — Desktop", desk)
      ),
      React.createElement(
        Text,
        { style: S.mutedText },
        input.cruxData?.available
          ? `CrUX Real-User Field Data (${input.cruxData.formFactor}): LCP p75 ${input.cruxData.lcpMs.p75 ?? "—"}ms · INP p75 ${input.cruxData.inpMs.p75 ?? "—"}ms · CLS p75 ${input.cruxData.cls.p75 ?? "—"}`
          : `CrUX Real-User Field Data: Unavailable${input.cruxData?.error ? ` (${input.cruxData.error})` : ""}.`
      ),

      // ── SECTION 8: Experience & Conversion Diagnosis ────────────────────────
      SectionHead("Section 8 of 11", "Experience & Conversion Diagnosis", brandColor),
      exp
        ? React.createElement(
            View,
            { style: S.kpiRow, wrap: false },
            ...[
              ["Experience", `${Math.round(exp.overall)}/100`],
              ["Trust", `${Math.round(exp.trust)}/100`],
              ["Clarity", `${Math.round(exp.clarity)}/100`],
              ["Conversion", `${Math.round(exp.conversion)}/100`],
            ].map(([label, val]) =>
              React.createElement(
                View,
                { key: `exp-${label}`, style: S.kpiBox },
                React.createElement(Text, { style: S.kpiLabel }, label),
                React.createElement(Text, { style: S.kpiValue }, val)
              )
            )
          )
        : React.createElement(Text, { style: S.mutedText }, "Experience scores unavailable."),
      ...(input.experienceReport
        ? [
            React.createElement(
              Text,
              { key: "exp-profile", style: S.disclaimer },
              `Knowledge Profile: ${input.experienceReport.profile.label}  ·  Passed: ${input.experienceReport.counts.passed}  ·  Warnings: ${input.experienceReport.counts.warn}  ·  Fails: ${input.experienceReport.counts.fail}`
            ),
            ...input.experienceReport.rootCauses.map(rc =>
              React.createElement(
                View,
                { key: `rc-${rc.id}`, style: S.card, wrap: false },
                React.createElement(
                  View,
                  { style: S.cardTop },
                  React.createElement(Text, { style: S.cardTitle }, `Root Cause: ${rc.title}`),
                  React.createElement(Text, { style: [S.statusTag, { color: "#be123c" }] as never }, `${rc.confidence} conf`)
                ),
                React.createElement(Text, { style: S.bodyText }, rc.description)
              )
            ),
            ...input.experienceReport.findings.map(ef =>
              React.createElement(
                View,
                { key: `ef-${ef.id}`, style: S.compactRow, wrap: false },
                React.createElement(
                  View,
                  { style: S.rowLeft },
                  React.createElement(Text, { style: S.rowTitle }, `[${ef.pillar.toUpperCase()}] ${ef.title}`),
                  React.createElement(Text, { style: S.rowObs }, ef.observation)
                ),
                React.createElement(Text, { style: [S.statusTag, { color: levelColor(ef.level, ef.status) }] as never }, ef.status)
              )
            ),
          ]
        : []),

      // ── SECTION 9: Prioritized Fix Playbook & Copy-Paste Fix Prompts ────────
      SectionHead("Section 9 of 11", `Prioritized Fix Playbook & Fix Prompts (${actionable.length} items)`, brandColor),
      ...(actionable.length === 0
        ? [React.createElement(Text, { key: "pb-none", style: S.bodyText }, "All evaluated checks passed.")]
        : actionable.map((f, i) =>
            React.createElement(
              View,
              { key: `pb-${f.id}`, style: S.card, wrap: false },
              React.createElement(
                View,
                { style: S.cardTop },
                React.createElement(Text, { style: S.cardTitle }, `${i + 1}. ${f.title} (${f.ruleId})`),
                React.createElement(Text, { style: [S.statusTag, { color: levelColor(f.level, f.status) }] as never }, priorityLabel(f.level, f.status))
              ),
              React.createElement(Text, { style: S.bodyText }, `Observation: ${f.observation}`),
              React.createElement(Text, { style: S.bodyText }, `Why it matters: ${f.whyItMatters}`),
              React.createElement(Text, { style: S.bodyText }, `Fix: ${f.fix}`),
              React.createElement(Text, { style: S.mutedText }, `Verify: ${f.howToVerify}`),
              f.affectedUrls && f.affectedUrls.length > 0
                ? React.createElement(
                    View,
                    { style: { marginTop: 3 } },
                    React.createElement(
                      Text,
                      { style: S.kpiLabel },
                      `Affected URLs (${Math.min(10, f.affectedUrls.length)} of ${f.affectedUrls.length})`
                    ),
                    ...f.affectedUrls.slice(0, 10).map(u =>
                      React.createElement(Text, { key: `${f.id}-${u}`, style: S.rowObs }, `- ${u}`)
                    ),
                    f.affectedUrls.length > 10
                      ? React.createElement(Text, { style: S.mutedText }, `...and ${f.affectedUrls.length - 10} more URL(s)`)
                      : null
                  )
                : null,
              f.fixPrompt
                ? React.createElement(
                    View,
                    { style: S.promptBox },
                    React.createElement(Text, { style: S.promptText }, `Fix Prompt: ${f.fixPrompt}`)
                  )
                : null
            )
          )),

      // ── SECTION 10: Implementation Roadmap ──────────────────────────────────
      SectionHead("Section 10 of 11", "Implementation Roadmap & Fix Tracker", brandColor),
      React.createElement(
        View,
        { style: S.grid3, wrap: false },
        React.createElement(
          View,
          { style: S.bucket },
          React.createElement(Text, { style: [S.bucketTitle, { color: "#be123c" }] as never }, `Fix Today (${fixToday.length})`),
          ...(fixToday.length === 0
            ? [React.createElement(Text, { key: "ft-0", style: S.mutedText }, "None in this bucket.")]
            : fixToday.map(f => React.createElement(Text, { key: `ft-${f.id}`, style: S.bucketItem }, `• ${statusTag(f.ruleId)}${f.title}`)))
        ),
        React.createElement(
          View,
          { style: S.bucket },
          React.createElement(Text, { style: [S.bucketTitle, { color: "#b45309" }] as never }, `This Week (${thisWeek.length})`),
          ...(thisWeek.length === 0
            ? [React.createElement(Text, { key: "tw-0", style: S.mutedText }, "None in this bucket.")]
            : thisWeek.map(f => React.createElement(Text, { key: `tw-${f.id}`, style: S.bucketItem }, `• ${statusTag(f.ruleId)}${f.title}`)))
        ),
        React.createElement(
          View,
          { style: S.bucket },
          React.createElement(Text, { style: [S.bucketTitle, { color: "#475569" }] as never }, `Next Sprint (${nextSprint.length})`),
          ...(nextSprint.length === 0
            ? [React.createElement(Text, { key: "ns-0", style: S.mutedText }, "None in this bucket.")]
            : nextSprint.map(f => React.createElement(Text, { key: `ns-${f.id}`, style: S.bucketItem }, `• ${statusTag(f.ruleId)}${f.title}`)))
        )
      ),

      // ── SECTION 11: Technical Appendix, Score Math & Evidence ───────────────
      SectionHead("Section 11 of 11", "Technical Appendix, Score Math & Evidence", brandColor),
      React.createElement(
        View,
        { style: S.kpiRow, wrap: false },
        React.createElement(
          View,
          { style: S.kpiBox },
          React.createElement(Text, { style: S.kpiLabel }, "Rule Version"),
          React.createElement(Text, { style: S.bodyText }, th.ruleVersion)
        ),
        React.createElement(
          View,
          { style: S.kpiBox },
          React.createElement(Text, { style: S.kpiLabel }, "Engine Version"),
          React.createElement(Text, { style: S.bodyText }, input.engineVersion || "2.0.0")
        ),
          React.createElement(
            View,
            { style: S.kpiBox },
            React.createElement(Text, { style: S.kpiLabel }, "Detected Stack"),
            React.createElement(Text, { style: S.bodyText }, th.framework?.label || "Web App")
          ),
          React.createElement(
            View,
            { style: S.kpiBox },
            React.createElement(Text, { style: S.kpiLabel }, "Applicable Coverage"),
            React.createElement(Text, { style: S.bodyText }, `${Math.round(th.siteHealthScore.coverageRatio * 100)}%`)
          ),
          React.createElement(
            View,
            { style: S.kpiBox },
            React.createElement(Text, { style: S.kpiLabel }, "Methodology"),
            React.createElement(Text, { style: S.bodyText }, "sitecheck.ai/methodology")
          ),
        React.createElement(
          View,
          { style: S.kpiBox },
          React.createElement(Text, { style: S.kpiLabel }, "Evidence Items"),
          React.createElement(Text, { style: S.bodyText }, `${input.evidenceTotal ?? evidenceSample.length}`)
        )
      ),
      ...evidenceSample.slice(0, 30).map(ev =>
        React.createElement(
          View,
          { key: `ev-${ev.id}`, style: S.compactRow, wrap: false },
          React.createElement(Text, { style: [S.rowObs, { flex: 1 }] as never }, ev.title),
          React.createElement(Text, { style: S.mutedText }, ev.category)
        )
      ),

      // Fixed page footer with live page numbers
      React.createElement(
        View,
        { style: S.footer, fixed: true },
        React.createElement(Text, { style: S.footerText }, footerText),
        React.createElement(Text, {
          style: S.footerText,
          render: ({ pageNumber, totalPages }: { pageNumber: number; totalPages: number }) =>
            `Rules v${th.ruleVersion} · Page ${pageNumber} of ${totalPages}`,
        } as never)
      )
    )
  );
}

export async function generateV3PDFReport(input: V3PdfInput): Promise<Buffer> {
  const doc = React.createElement(V3PdfDocument, input);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return renderToBuffer(doc as any);
}
