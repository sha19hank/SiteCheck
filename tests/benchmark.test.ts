import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const scriptPath = path.resolve(__dirname, "../scripts/benchmark-sites.mjs");

describe("P3.3 accuracy benchmark (offline labelled fixtures, zero Supabase)", () => {
  it("achieves 100% accuracy on site type, purpose, JS-shell, and passive leak checks", () => {
    const output = execFileSync(process.execPath, [scriptPath, "--assert"], {
      encoding: "utf8",
    });
    assert.match(output, /type=100% \(11\/11\)/);
    assert.match(output, /purpose=100% \(11\/11\)/);
    assert.match(output, /jsShell=100% \(11\/11\)/);
    assert.match(output, /exposure=100% \(11\/11\)/);
  });
});
