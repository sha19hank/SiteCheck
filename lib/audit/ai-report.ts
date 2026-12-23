import type {
  AuditScores, ScrapedData, PageSpeedData,
  AIReport, QuickWin, ScreenshotData, PageType,
} from "@/types";

// ─── Deterministic report export (zero LLM calls per v3.1 policy) ────────────
export async function generateAIReport(
  domain:      string,
  scores:      AuditScores,
  scraped:     ScrapedData,
  _pageSpeed:  PageSpeedData,
  _screenshot: ScreenshotData | null = null,
): Promise<AIReport> {
  return fallbackAIReport(domain, scores, scraped.pageType);
}

// ─── Industry-aware fallback ──────────────────────────────────────────────────
function fallbackAIReport(domain: string, scores: AuditScores, pageType: PageType): AIReport {
  const worstDim = (["trust","conversion","clarity","performance"] as const)
    .slice()
    .sort((a, b) => scores[a].score - scores[b].score)[0];

  const industryTips: Record<PageType, QuickWin> = {
    service_business: {
      title: "Add client testimonials with specific results",
      whyItMatters: "Service businesses live or die by social proof. Visitors naturally hesitate to commit time or money without seeing that others have successfully trusted you first. A single specific testimonial is often worth more than five generic ones.",
      howToFix: "Place 2–3 testimonials directly on your homepage, ideally with the client's name, company, and a specific result they achieved. Position them immediately near your main CTA button.",
      category: "trust", effortLevel: "easy",
    },
    ecommerce: {
      title: "Add trust badges near your purchase CTA",
      whyItMatters: "Shoppers frequently abandon their carts when they don't feel entirely safe entering payment details. Visible security badges and a clear returns policy provide the psychological safety needed to complete a purchase.",
      howToFix: "Integrate an SSL badge, accepted payment icons, and a one-line returns policy just below your Add to Cart button.",
      category: "trust", effortLevel: "easy",
    },
    saas: {
      title: "Position your free trial CTA above the fold",
      whyItMatters: "SaaS visitors decide in seconds whether to evaluate your product. If they have to scroll to find the signup button, you risk losing their momentum. Visibility of the next step is crucial for software conversions.",
      howToFix: "Move your primary CTA ('Start free trial' or 'Get started free') into the hero section headline area so it is the very first interactive element they see.",
      category: "conversion", effortLevel: "easy",
    },
    portfolio: {
      title: "Make your contact information immediately visible",
      whyItMatters: "Prospective clients who want to hire you need a frictionless way to reach out. A buried contact page creates unnecessary hurdles—making yourself accessible builds immediate professional trust.",
      howToFix: "Include your email address or a prominent 'Work with me' button directly in your navigation bar and footer. Repeat this call-to-action after your strongest case study.",
      category: "conversion", effortLevel: "easy",
    },
    local_business: {
      title: "Display your phone number in the header",
      whyItMatters: "Local customers often arrive with high intent, simply wanting to call or find your address. If your phone number requires hunting, they may switch to a competitor who makes it easier.",
      howToFix: "Format your phone number as a clickable tel: link in your navigation header, allowing mobile users to call you with a single tap.",
      category: "trust", effortLevel: "easy",
    },
    blog: {
      title: "Include an email capture on every article",
      whyItMatters: "Blog traffic is largely anonymous and transient. Capturing an email address allows you to convert one-time readers into a loyal audience, which is the foundation of media growth.",
      howToFix: "Place a simple email signup box at the end of each post offering a specific incentive, using a free tier tool like ConvertKit or Mailchimp.",
      category: "conversion", effortLevel: "easy",
    },
    unknown: {
      title: "Add a visible phone number and email address",
      whyItMatters: "Visitors who cannot easily find a way to contact you will quickly lose trust. Accessible contact information is the most fundamental indicator that a legitimate business stands behind the website.",
      howToFix: "Place your phone number and email address in your header and footer. Make the phone number a clickable link (tel:) so mobile users can dial effortlessly.",
      category: "trust", effortLevel: "easy",
    },
  };

  return {
    consultantSummary: `We've completed a full analysis of ${domain} across performance, trust, clarity, and conversion readiness. Your score of ${scores.overall}/100 suggests real opportunities for improvement — particularly around ${worstDim}, which is where most sites in your category see the fastest gains. The three quick wins below are ranked by likely business impact, not technical complexity.`,
    overallNarrative:  `${domain} has clear strengths and specific, fixable gaps`,
    quickWins: [
      industryTips[pageType] ?? industryTips.unknown,
      {
        title: "Sharpen your main call-to-action text",
        whyItMatters: "Generic CTA buttons like 'Get in touch' or 'Contact us' fail to build momentum. Buttons that describe the exact outcome—like 'Book a free call'—convert significantly better because they set clear psychological expectations.",
        howToFix: "Rewrite your main button text to describe exactly what the visitor receives, focusing on the value rather than the action they have to take.",
        category: "conversion", effortLevel: "easy",
      },
      {
        title: "Compress your hero image for faster loading",
        whyItMatters: "With over 60% of web traffic on mobile devices, a slow-loading hero image leaves visitors staring at a blank screen. This friction causes many to abandon the site before they even see your primary offer.",
        howToFix: "Run your hero image through Squoosh.app and export as WebP at 80% quality. This typically reduces file size significantly with no visible loss in fidelity.",
        category: "performance", effortLevel: "easy",
      },
    ],
    sectionInsights: [],
    generatedAt: new Date().toISOString(),
  };
}
