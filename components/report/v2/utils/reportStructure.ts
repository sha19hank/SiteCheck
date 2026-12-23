export const REPORT_STRUCTURE = {
  FREE: [
    { id: "audit-snapshot", title: "Website Health Snapshot" },
    { id: "executive-summary", title: "Executive Summary" },
    { id: "60-second-assessment", title: "Website in 60 Seconds" },
    { id: "opportunities-section", title: "Key Growth Opportunities" },
    { id: "featured-recommendations", title: "Featured Recommendations" },
  ],
  PREMIUM: [
    { id: "score-breakdown", title: "Growth Score Breakdown" },
    { id: "evidence-ledger", title: "Evidence Ledger" },
    { id: "root-cause-narrative", title: "Root Cause Analysis" },
    { id: "priority-matrix", title: "Opportunity Prioritization" },
    { id: "strategic-recommendations", title: "Strategic Recommendations" },
    { id: "roadmap-builder", title: "Implementation Roadmap" },
    { id: "audit-appendix", title: "Technical Appendix" },
  ]
};

/** Canonical v3.1 report structure: 3 Free + 8 high-signal Paid sections. */
export const REPORT_STRUCTURE_V3 = {
  FREE: [
    { id: "health-snapshot", title: "Health Snapshot" },
    { id: "website-60s", title: "Website in 60 Seconds" },
    { id: "top-quick-wins", title: "Top 3 Quick Wins" },
  ],
  PAID: [
    { id: "progress-diff", title: "What Changed" },
    { id: "security-exposure", title: "Security & Exposure" },
    { id: "site-health", title: "Site Health Audit" },
    { id: "speed-lab", title: "Core Web Vitals" },
    { id: "experience-diagnosis", title: "Experience Diagnosis" },
    { id: "fix-playbook", title: "Fix Playbook & Prompts" },
    { id: "implementation-roadmap", title: "Roadmap & Tracker" },
    { id: "technical-appendix", title: "Appendix & Evidence" },
  ],
};
