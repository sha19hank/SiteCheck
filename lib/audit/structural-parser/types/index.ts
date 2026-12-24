export interface Fact<T> {
  value: T;
  source: string;
  page: string;
  selector?: string;
  rawValue?: any;
  collectedAt: string;
  type: "raw" | "derived";
}

export interface ComponentFact {
  count: number;
  locations: string[];
  ids: string[];
  details?: Record<string, any>;
}

export interface ComponentInventory {
  buttons: Fact<ComponentFact>;
  forms: Fact<ComponentFact>;
  images: Fact<ComponentFact>;
  navigation: Fact<ComponentFact>;
  footers: Fact<ComponentFact>;
  testimonials: Fact<ComponentFact>;
  pricing: Fact<ComponentFact>;
  socialLinks: Fact<ComponentFact>;
}

export interface ContentMetrics {
  wordCount: Fact<number>;
  imageCount: Fact<number>;
  headingCount: Fact<number>;
  h2Count?: Fact<number>;
  h3Count?: Fact<number>;
  internalLinkCount?: Fact<number>;
}

export interface PageSignals {
  hasPrivacyPolicy: Fact<boolean>;
  hasTrustBadges: Fact<boolean>;
  hasAboutPage: Fact<boolean>;
  hasPhone: Fact<boolean>;
  hasAddress: Fact<boolean>;
  hasEmail: Fact<boolean>;
}

export interface TechnicalMetrics {
  hasViewport: Fact<boolean>;
  structuredData: Fact<string[]>;
}

export interface PageFact {
  id: string;
  url: Fact<string>;
  path: Fact<string>;
  depth: Fact<number>;
  title: Fact<string | null>;
  status: Fact<number>;
  pageType: Fact<string>;
  metadata: {
    description: Fact<string | null>;
    keywords: Fact<string[]>;
    openGraph: Fact<any>;
  };
  componentsPresent: Fact<string[]>;
  contentMetrics: ContentMetrics;
  technicalMetrics: TechnicalMetrics;
  signals?: PageSignals;
}

export interface CoverageFacts {
  pagesDiscovered: Fact<number>;
  pagesVisited: Fact<number>;
  pagesFailed: Fact<number>;
  blockedPages: Fact<number>;
  redirects: Fact<number>;
  coveragePercentage: Fact<number>;
  limitations: Fact<string[]>;
}

export interface PerformanceFacts {
  lcp: Fact<number>;
  cls: Fact<number>;
  fcp: Fact<number>;
  speedIndex: Fact<number>;
  ttfb: Fact<number>;
}

export interface SiteFacts {
  url: Fact<string>;
  domain: Fact<string>;
}

export interface StructuralFacts {
  site: SiteFacts;
  crawl: CoverageFacts;
  pages: {
    [url: string]: PageFact;
  };
  components: ComponentInventory;
  performance: PerformanceFacts;
}
