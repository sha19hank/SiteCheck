// ═══════════════════════════════════════════════════════════════════════════════
// Portable V3 PDF Report Generator (@react-pdf/renderer — ZERO Chromium!)
//
// Works on Netlify Free, local dev, and Oracle Cloud without Puppeteer.
// Supports Agency white-label branding (brandName, brandColor, footerText).
// ═══════════════════════════════════════════════════════════════════════════════

import React from "react";
import { Document, Page, View, Text, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import type { TechnicalHealthReport, Finding } from "@/lib/audit/technical-health/types";
import type { PageSpeedRichData } from "@/lib/audit/pagespeed-rich";
import type { CruxResult } from "@/lib/audit/collectors/types";

export interface WhiteLabelOptions {
  brandName?: string;
  brandColor?: string;
  footerText?: string;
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

const S = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    backgroundColor: "#ffffff",
    paddingTop: 42,
    paddingBottom: 46,
    paddingHorizontal: 42,
    color: "#0f172a",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 14,
    marginBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  brandMark: { width: 18, height: 18, borderRadius: 4 },
  brandTitle: { fontSize: 13, fontFamily: "Helvetica-Bold" },
  metaRight: { alignItems: "flex-end" },
  metaDomain: { fontSize: 11, fontFamily: "Helvetica-Bold", color: "#1e293b" },
  metaDate: { fontSize: 9, color: "#64748b", marginTop: 2 },
  heroBox: {
    flexDirection: "row",
    backgroundColor: "#f8fafc",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 18,
    marginBottom: 18,
    gap: 18,
    alignItems: "center",
  },
  scoreBadge: {
    width: 68,
    height: 68,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  scoreText: { fontSize: 22, fontFamily: "Helvetica-Bold" },
  scoreSub: { fontSize: 7, textTransform: "uppercase", color: "#64748b", marginTop: 2 },
  heroContent: { flex: 1 },
  heroHeading: { fontSize: 14, fontFamily: "Helvetica-Bold", marginBottom: 4 },
  heroNote: { fontSize: 9, color: "#475569", lineHeight: 1.45 },
  kpiRow: { flexDirection: "row", gap: 8, marginBottom: 18 },
  kpiBox: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 8,
    padding: 10,
    backgroundColor: "#ffffff",
  },
  kpiLabel: { fontSize: 8, color: "#64748b", textTransform: "uppercase" },
  kpiValue: { fontSize: 16, fontFamily: "Helvetica-Bold", marginTop: 2 },
  sectionTitle: {
    fontSize: 12,
    fontFamily: "Helvetica-Bold",
    marginTop: 12,
    marginBottom: 8,
    paddingBottom: 5,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  disclaimer: { fontSize: 8, color: "#64748b", marginBottom: 8, lineHeight: 1.4 },
  card: {
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  cardTitle: { fontSize: 9.5, fontFamily: "Helvetica-Bold", flex: 1, paddingRight: 8 },
  statusTag: { fontSize: 7.5, fontFamily: "Helvetica-Bold", textTransform: "uppercase" },
  bodyText: { fontSize: 8.5, color: "#334155", lineHeight: 1.4, marginBottom: 2 },
  mutedText: { fontSize: 7.5, color: "#64748b", lineHeight: 1.35 },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 42,
    right: 42,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    paddingTop: 6,
  },
  footerText: { fontSize: 8, color: "#94a3b8" },
});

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
  const levelRank: Record<string, number> = { error: 3, warning: 2, notice: 1 };
  const actionable = th.findings
    .filter(f => f.status === "fail" || f.status === "warn")
    .slice()
    .sort((a, b) => (levelRank[b.level] ?? 0) - (levelRank[a.level] ?? 0));

  const securityFindings = th.findings.filter(f => f.category === "security_exposure");
  const mob = input.psiRich?.mobile;
  const desk = input.psiRich?.desktop;

  return React.createElement(
    Document,
    { title: `${brandName} Audit — ${input.domain}`, author: brandName },
    React.createElement(
      Page,
      { size: "A4", style: S.page },
      // Header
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
          React.createElement(Text, { style: S.metaDate }, `${dateStr} · ${input.pagesCrawled}/${Math.max(input.pagesCrawled, input.pagesDiscovered)} pages`)
        )
      ),
      // Hero
      React.createElement(
        View,
        { style: S.heroBox },
        React.createElement(
          View,
          { style: [S.scoreBadge, { borderColor: brandColor }] as never },
          React.createElement(Text, { style: [S.scoreText, { color: brandColor }] as never }, score === null ? "—" : `${score}`),
          React.createElement(Text, { style: S.scoreSub }, "Health")
        ),
        React.createElement(
          View,
          { style: S.heroContent },
          React.createElement(Text, { style: S.heroHeading }, `Website Health Report — ${input.domain}`),
          React.createElement(
            Text,
            { style: S.heroNote },
            score === null
              ? "Fewer than 50% of weighted checks could be evaluated; no score is shown."
              : `Deterministic audit covering ${Math.round(th.siteHealthScore.coverageRatio * 100)}% of weighted checks (rules v${th.ruleVersion}). Weights: Error 5, Warning 2, Notice 0.`
          )
        )
      ),
      // Counts
      React.createElement(
        View,
        { style: S.kpiRow },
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
      // Speed summary
      React.createElement(Text, { style: S.sectionTitle }, "Lighthouse & Core Web Vitals"),
      React.createElement(
        View,
        { style: S.kpiRow },
        ...[
          ["Mobile Perf", mob?.available && mob.performanceScore !== null ? `${mob.performanceScore}/100` : "—"],
          ["Desktop Perf", desk?.available && desk.performanceScore !== null ? `${desk.performanceScore}/100` : "—"],
          ["Accessibility", mob?.available && mob.accessibilityScore !== null ? `${mob.accessibilityScore}/100` : "—"],
          ["SEO", mob?.available && mob.seoScore !== null ? `${mob.seoScore}/100` : "—"],
        ].map(([label, val]) =>
          React.createElement(
            View,
            { key: label, style: S.kpiBox },
            React.createElement(Text, { style: S.kpiLabel }, label),
            React.createElement(Text, { style: S.kpiValue }, val)
          )
        )
      ),
      input.cruxData?.available
        ? React.createElement(
            Text,
            { style: S.mutedText },
            `CrUX Real-User Field Data: LCP p75 ${input.cruxData.lcpMs.p75 ?? "—"}ms · INP p75 ${input.cruxData.inpMs.p75 ?? "—"}ms · CLS p75 ${input.cruxData.cls.p75 ?? "—"}`
          )
        : null,
      // Security & Passive Exposure
      React.createElement(Text, { style: S.sectionTitle }, "Security & Public Exposure (Passive)"),
      React.createElement(
        Text,
        { style: S.disclaimer },
        "Basic passive, read-only configuration and public exposure checks. Secret matches are always redacted. This is not a penetration test or security audit."
      ),
      ...securityFindings.slice(0, 8).map(f =>
        React.createElement(
          View,
          { key: f.id, style: S.card, wrap: false },
          React.createElement(
            View,
            { style: S.cardTop },
            React.createElement(Text, { style: S.cardTitle }, f.title),
            React.createElement(Text, { style: [S.statusTag, { color: levelColor(f.level, f.status) }] as never }, f.status)
          ),
          React.createElement(Text, { style: S.mutedText }, f.observation)
        )
      ),
      // Footer
      React.createElement(
        View,
        { style: S.footer, fixed: true },
        React.createElement(Text, { style: S.footerText }, footerText),
        React.createElement(Text, { style: S.footerText }, dateStr)
      )
    ),
    // Page 2+: Prioritized Fix Playbook
    React.createElement(
      Page,
      { size: "A4", style: S.page },
      React.createElement(Text, { style: S.sectionTitle }, `Prioritized Fix Playbook (${actionable.length} action items)`),
      ...(actionable.length === 0
        ? [React.createElement(Text, { key: "none", style: S.bodyText }, "All evaluated checks passed.")]
        : actionable.slice(0, 25).map((f, i) =>
            React.createElement(
              View,
              { key: f.id, style: S.card, wrap: false },
              React.createElement(
                View,
                { style: S.cardTop },
                React.createElement(Text, { style: S.cardTitle }, `${i + 1}. ${f.title}`),
                React.createElement(Text, { style: [S.statusTag, { color: levelColor(f.level, f.status) }] as never }, `${f.level} · ${f.status}`)
              ),
              React.createElement(Text, { style: S.bodyText }, `Observation: ${f.observation}`),
              React.createElement(Text, { style: S.bodyText }, `Fix: ${f.fix}`),
              React.createElement(Text, { style: S.mutedText }, `Verify: ${f.howToVerify}`)
            )
          )),
      React.createElement(
        View,
        { style: S.footer, fixed: true },
        React.createElement(Text, { style: S.footerText }, footerText),
        React.createElement(Text, { style: S.footerText }, `Rules v${th.ruleVersion}`)
      )
    )
  );
}

export async function generateV3PDFReport(input: V3PdfInput): Promise<Buffer> {
  const doc = React.createElement(V3PdfDocument, input);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return renderToBuffer(doc as any);
}
