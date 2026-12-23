// ═══════════════════════════════════════════════════════════════════════════════
// Safe RFC-4180 CSV Exporter (Sprint P2.4)
//
// Neutralizes spreadsheet formula injection (CWE-1236) by prefixing cells
// starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a single quote.
// ═══════════════════════════════════════════════════════════════════════════════

import type { Finding } from "../audit/technical-health/types.ts";

export function escapeCsvCell(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  let text = String(raw);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function rowsToCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return lines.join("\r\n");
}

export function buildFindingsCsv(findings: Finding[]): string {
  const headers = [
    "rule_id",
    "rule_version",
    "category",
    "level",
    "status",
    "title",
    "measured_value",
    "threshold",
    "pages_affected",
    "pages_evaluated",
    "affected_urls",
    "observation",
    "fix",
    "fix_prompt",
    "how_to_verify",
  ];

  const rows = findings.map(f => [
    f.ruleId,
    f.ruleVersion,
    f.category,
    f.level,
    f.status,
    f.title,
    f.measuredValue ?? "",
    f.threshold,
    f.pagesAffected,
    f.pagesEvaluated,
    (f.affectedUrls ?? []).join(" | "),
    f.observation,
    f.fix,
    f.fixPrompt,
    f.howToVerify,
  ]);

  return rowsToCsv(headers, rows);
}

export interface CsvPageInput {
  url: string;
  status: number | null;
  depth: number;
  source: string;
  title?: string | null;
  wordCount?: number;
  ttfbMs?: number | null;
  redirectCount?: number;
  missingAltCount?: number;
  emptyAnchorCount?: number;
  renderedWithBrowser?: boolean;
}

export function buildPagesCsv(pages: CsvPageInput[]): string {
  const headers = [
    "url",
    "status",
    "depth",
    "source",
    "title",
    "word_count",
    "ttfb_ms",
    "redirect_count",
    "missing_alt_count",
    "empty_anchor_count",
    "js_rendered",
  ];

  const rows = pages.map(p => [
    p.url,
    p.status ?? "ERR",
    p.depth,
    p.source,
    p.title ?? "",
    p.wordCount ?? 0,
    p.ttfbMs ?? "",
    p.redirectCount ?? 0,
    p.missingAltCount ?? 0,
    p.emptyAnchorCount ?? 0,
    p.renderedWithBrowser ? "true" : "false",
  ]);

  return rowsToCsv(headers, rows);
}
