// ═══════════════════════════════════════════════════════════════════════════════
// robots.txt Allow / Disallow Matcher (pure RFC 9309-inspired rules)
//
// Evaluates rules for the crawler's specific User-agent first, falling back to
// `*`. Uses longest-match precedence (Allow wins ties).
// ═══════════════════════════════════════════════════════════════════════════════

interface RobotsRule {
  allow: boolean;
  pattern: string;
}

interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
}

function patternToRegex(pattern: string): RegExp {
  const anchored = pattern.endsWith("$");
  const core = anchored ? pattern.slice(0, -1) : pattern;
  const escaped = core
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  return new RegExp(`^${escaped}${anchored ? "$" : ""}`);
}

export class RobotsMatcher {
  private readonly groups: RobotsGroup[] = [];
  public readonly sitemaps: string[] = [];

  constructor(robotsTxt: string | null | undefined) {
    if (!robotsTxt) return;

    const lines = robotsTxt.split(/\r?\n/);
    let current: RobotsGroup | null = null;
    let sawRule = false;

    for (const raw of lines) {
      const line = raw.replace(/#.*$/, "").trim();
      if (!line) continue;
      const idx = line.indexOf(":");
      if (idx === -1) continue;

      const key = line.slice(0, idx).trim().toLowerCase();
      const val = line.slice(idx + 1).trim();

      if (key === "sitemap" && val) {
        this.sitemaps.push(val);
        continue;
      }

      if (key === "user-agent") {
        if (!current || sawRule) {
          current = { agents: [], rules: [] };
          this.groups.push(current);
          sawRule = false;
        }
        current.agents.push(val.toLowerCase());
      } else if ((key === "disallow" || key === "allow") && current) {
        sawRule = true;
        if (val) {
          current.rules.push({ allow: key === "allow", pattern: val });
        }
      }
    }
  }

  private matchingRules(userAgent: string): RobotsRule[] {
    const ua = userAgent.toLowerCase();
    const specific: RobotsRule[] = [];
    const wildcard: RobotsRule[] = [];

    for (const group of this.groups) {
      if (group.agents.some(a => a !== "*" && ua.includes(a))) {
        specific.push(...group.rules);
      } else if (group.agents.includes("*")) {
        wildcard.push(...group.rules);
      }
    }
    return specific.length > 0 ? specific : wildcard;
  }

  isAllowed(targetUrl: string, userAgent = "sitecheckbot"): boolean {
    if (this.groups.length === 0) return true;

    let pathWithQuery = "/";
    try {
      const u = new URL(targetUrl);
      pathWithQuery = `${u.pathname}${u.search}`;
    } catch {
      return false;
    }

    const rules = this.matchingRules(userAgent);
    if (rules.length === 0) return true;

    let bestMatch: { allow: boolean; len: number } | null = null;
    for (const rule of rules) {
      const rx = patternToRegex(rule.pattern);
      if (rx.test(pathWithQuery)) {
        const len = rule.pattern.replace(/\*/g, "").length;
        if (!bestMatch || len > bestMatch.len || (len === bestMatch.len && rule.allow)) {
          bestMatch = { allow: rule.allow, len };
        }
      }
    }

    return bestMatch ? bestMatch.allow : true;
  }
}
