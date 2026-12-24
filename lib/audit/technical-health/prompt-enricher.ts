// ═══════════════════════════════════════════════════════════════════════════════
// Site-Specific Fix Prompt Enricher (Sprint P5.2)
//
// Pure helper that turns generic rule-level `fixPrompt` templates into
// concrete, copy-paste prompts packed with the site's actual measured values,
// offending details, and up to 10 exact affected URLs — zero LLM cost.
// ═══════════════════════════════════════════════════════════════════════════════

import type { FindingStatus } from "./types.ts";

export const MAX_PROMPT_AFFECTED_URLS = 10;

export interface EnrichFixPromptInput {
  basePrompt: string;
  status: FindingStatus;
  observation: string;
  measuredValue: string | number | boolean | null;
  threshold: string;
  affectedUrls: string[];
  /** Optional extra concrete details (e.g., duplicate titles, cookie names, broken targets). */
  details?: string[];
}

export function enrichFixPrompt(input: EnrichFixPromptInput): string {
  const base = input.basePrompt.trim();
  if (input.status !== "fail" && input.status !== "warn") {
    return base;
  }

  const lines: string[] = ["", "SiteCheck measured evidence:"];
  const obs = input.observation.trim();
  if (obs) {
    lines.push(`- Observed: ${obs}`);
  }
  if (input.measuredValue !== null && input.measuredValue !== undefined && input.measuredValue !== "") {
    lines.push(`- Measured value: ${String(input.measuredValue)} (target: ${input.threshold})`);
  } else if (input.threshold) {
    lines.push(`- Target: ${input.threshold}`);
  }

  const extraDetails = (input.details ?? []).map(d => d.trim()).filter(Boolean).slice(0, 6);
  if (extraDetails.length > 0) {
    lines.push(`- Specific details: ${extraDetails.join("; ")}`);
  }

  const uniqueUrls = Array.from(new Set(input.affectedUrls.filter(Boolean)));
  if (uniqueUrls.length > 0) {
    const shown = uniqueUrls.slice(0, MAX_PROMPT_AFFECTED_URLS);
    lines.push(
      uniqueUrls.length > shown.length
        ? `- Affected URLs (showing ${shown.length} of ${uniqueUrls.length}):`
        : `- Affected URLs (${uniqueUrls.length}):`
    );
    for (const url of shown) {
      lines.push(`  - ${url}`);
    }
    if (uniqueUrls.length > shown.length) {
      lines.push(`  - ...and ${uniqueUrls.length - shown.length} more URL(s)`);
    }
  }

  return `${base}\n${lines.join("\n")}`;
}
