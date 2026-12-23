import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { detectJsShell } from "../lib/audit/js-shell.ts";

const fixturesDir = path.join(import.meta.dirname, "fixtures");

describe("detectJsShell", () => {
  it("detects a React/Vite client-rendered SPA shell", () => {
    const html = fs.readFileSync(path.join(fixturesDir, "spa-shell.html"), "utf8");
    const result = detectJsShell(html);
    assert.equal(result.isJsShell, true);
    assert.equal(result.hasSpaRoot, true);
    assert.equal(result.hasNoscriptJsWarning, true);
    assert.ok(result.reasons.length >= 2);
  });

  it("does NOT flag a normal SSR SaaS landing page", () => {
    const html = fs.readFileSync(path.join(fixturesDir, "saas-landing.html"), "utf8");
    const result = detectJsShell(html);
    assert.equal(result.isJsShell, false);
    assert.ok(result.visibleWordCount > 40);
  });

  it("handles empty HTML gracefully without claiming JS shell", () => {
    const result = detectJsShell("");
    assert.equal(result.isJsShell, false);
    assert.equal(result.visibleWordCount, 0);
  });
});
