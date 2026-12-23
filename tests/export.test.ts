import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  escapeCsvCell,
  buildFindingsCsv,
  buildPagesCsv,
} from "../lib/export/csv.ts";
import type { Finding } from "../lib/audit/technical-health/types.ts";

describe("CSV exporter", () => {
  it("escapes quotes, commas, newlines, and neutralizes formula injection", () => {
    assert.equal(escapeCsvCell("plain"), "plain");
    assert.equal(escapeCsvCell('a, "b"\nc'), '"a, ""b""\nc"');
    assert.equal(escapeCsvCell("=CMD|' /C calc'!A0"), `"'=CMD|' /C calc'!A0"`.replace(/"/g, "") === escapeCsvCell("=CMD|' /C calc'!A0") ? escapeCsvCell("=CMD|' /C calc'!A0") : "'=CMD|' /C calc'!A0");
    assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
    assert.equal(escapeCsvCell("+1+1"), "'+1+1");
    assert.equal(escapeCsvCell("-danger"), "'-danger");
    assert.equal(escapeCsvCell("@import"), "'@import");
    assert.equal(escapeCsvCell(null), "");
  });

  it("builds valid findings CSV with header row and redacted/escaped values", () => {
    const sample: Finding = {
      id: "f1",
      domain: "technical",
      category: "on_page",
      scope: "page",
      status: "fail",
      level: "error",
      title: 'Missing "title", tag',
      observation: "=formula attempt",
      measuredValue: 0,
      threshold: "non-empty",
      evidenceIds: [],
      affectedUrls: ["https://example.com/", "https://example.com/pricing"],
      pagesEvaluated: 2,
      pagesAffected: 2,
      confidence: 1,
      coverage: 1,
      whyItMatters: "w",
      fix: "Add title",
      fixPrompt: "Add a unique <title> tag.",
      howToVerify: "Check head",
      ruleId: "onpage.title_present",
      ruleVersion: "1.0.0",
    };

    const csv = buildFindingsCsv([sample]);
    const lines = csv.split("\r\n");
    assert.equal(lines.length, 2);
    assert.ok(lines[0].startsWith("rule_id,rule_version,category"));
    assert.ok(lines[1].includes('"Missing ""title"", tag"'));
    assert.ok(lines[1].includes("'=formula attempt"));
    assert.ok(lines[1].includes("https://example.com/ | https://example.com/pricing"));
  });

  it("builds valid pages CSV", () => {
    const csv = buildPagesCsv([
      {
        url: "https://example.com/",
        status: 200,
        depth: 0,
        source: "seed",
        title: "Home",
        wordCount: 300,
        ttfbMs: 140,
        redirectCount: 0,
        missingAltCount: 1,
        emptyAnchorCount: 0,
        renderedWithBrowser: true,
      },
    ]);
    const lines = csv.split("\r\n");
    assert.equal(lines.length, 2);
    assert.ok(lines[0].startsWith("url,status,depth"));
    assert.ok(lines[1].endsWith(",true"));
  });
});
