import { PerformanceFacts } from "../types";
import { createFact } from "../utils/fact";
import { PageSpeedData } from "@/types";

export function buildPerformanceFacts(url: string, pageSpeed: PageSpeedData): PerformanceFacts {
  return {
    lcp: createFact(pageSpeed.lcp, "pagespeed_api", url, "raw"),
    cls: createFact(pageSpeed.cls, "pagespeed_api", url, "raw"),
    fcp: createFact(pageSpeed.fcp, "pagespeed_api", url, "raw"),
    speedIndex: createFact(pageSpeed.speedIndex, "pagespeed_api", url, "raw"),
    ttfb: createFact(pageSpeed.ttfb, "pagespeed_api", url, "raw")
  };
}
