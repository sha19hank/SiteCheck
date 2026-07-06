// ═══════════════════════════════════════════════════════════════════════════════
// Content Analyzer
// ═══════════════════════════════════════════════════════════════════════════════

import type { ExtractedFeatures, ContentProfile, Evidence } from "../types";
import { createEvidence, computeConfidence } from "../utils/evidence";

export function analyzeContent(features: ExtractedFeatures): ContentProfile {
  const evidence: Evidence[] = [];

  if (features.wordCount > 0) evidence.push(createEvidence(`word_count_${features.wordCount}`, "features", 1));
  if (features.headingCount > 0) evidence.push(createEvidence(`heading_count_${features.headingCount}`, "features", 1));
  if (features.imageCount > 0) evidence.push(createEvidence(`image_count_${features.imageCount}`, "features", 0.5));

  const headingHierarchy: "valid" | "invalid" | "missing" =
    features.headingCount === 0 ? "missing" :
    features.headingHierarchyValid ? "valid" : "invalid";

  const readingComplexity: "simple" | "moderate" | "complex" =
    features.wordCount < 300 ? "simple" :
    features.wordCount < 1500 ? "moderate" : "complex";

  const contentDepth: "shallow" | "moderate" | "deep" =
    features.wordCount < 200 && features.headingCount < 3 ? "shallow" :
    features.wordCount >= 1000 || features.headingCount >= 8 ? "deep" : "moderate";

  return {
    informationDensity: features.contentDensity,
    visualDensity: features.imageDensity,
    headingHierarchy,
    readingComplexity,
    contentDepth,
    wordCount: features.wordCount,
    imageCount: features.imageCount,
    headingCount: features.headingCount,
    confidence: computeConfidence(evidence, 3)
  };
}
