// ═══════════════════════════════════════════════════════════════════════════════
// Deterministic Frontend Framework Detector (Sprint P5.4)
//
// Adapts copy-paste fix prompts so a Vite/React SPA never receives Next.js
// instructions like `app/sitemap.ts` or `alternates.canonical`.
// ═══════════════════════════════════════════════════════════════════════════════

export type DetectedFramework =
  | "nextjs"
  | "vite_react"
  | "nuxt"
  | "sveltekit"
  | "remix"
  | "astro"
  | "wordpress"
  | "webflow"
  | "shopify"
  | "static_html"
  | "unknown";

export interface FrameworkInfo {
  id: DetectedFramework;
  label: string;
}

const FRAMEWORK_LABELS: Record<DetectedFramework, string> = {
  nextjs: "Next.js",
  vite_react: "Vite / React SPA",
  nuxt: "Nuxt",
  sveltekit: "SvelteKit",
  remix: "Remix",
  astro: "Astro",
  wordpress: "WordPress",
  webflow: "Webflow",
  shopify: "Shopify",
  static_html: "HTML / Static Site",
  unknown: "Web App",
};

export function detectFramework(input: {
  html?: string | null;
  scriptUrls?: string[];
  poweredByHeader?: string | null;
}): FrameworkInfo {
  const html = (input.html || "").slice(0, 120_000);
  const scripts = (input.scriptUrls || []).join(" ");
  const poweredBy = (input.poweredByHeader || "").toLowerCase();

  let id: DetectedFramework = "unknown";

  if (
    poweredBy.includes("next.js") ||
    html.includes("__NEXT_DATA__") ||
    scripts.includes("/_next/static/") ||
    html.includes("/_next/static/")
  ) {
    id = "nextjs";
  } else if (
    html.includes("__NUXT__") ||
    scripts.includes("/_nuxt/") ||
    html.includes("/_nuxt/")
  ) {
    id = "nuxt";
  } else if (
    html.includes("__sveltekit") ||
    scripts.includes("/_app/immutable/") ||
    html.includes("/_app/immutable/")
  ) {
    id = "sveltekit";
  } else if (
    html.includes("__remixContext") ||
    html.includes("window.__remixManifest")
  ) {
    id = "remix";
  } else if (
    /generator["']\s+content=["']Astro/i.test(html) ||
    scripts.includes("/_astro/") ||
    html.includes("/_astro/")
  ) {
    id = "astro";
  } else if (
    html.includes("cdn.shopify.com") ||
    html.includes("Shopify.theme")
  ) {
    id = "shopify";
  } else if (
    html.includes("wp-content/") ||
    /generator["']\s+content=["']WordPress/i.test(html)
  ) {
    id = "wordpress";
  } else if (
    html.includes("data-wf-site=") ||
    html.includes("website-files.com")
  ) {
    id = "webflow";
  } else if (
    /\/assets\/index-[A-Za-z0-9_-]+\.js/i.test(scripts) ||
    /\/assets\/index-[A-Za-z0-9_-]+\.js/i.test(html) ||
    html.includes('<div id="root"></div>') ||
    html.includes('<div id="app"></div>')
  ) {
    id = "vite_react";
  } else if (html.length > 0 && scripts.length === 0) {
    id = "static_html";
  }

  return { id, label: FRAMEWORK_LABELS[id] };
}

/**
 * Rewrites rule-level framework examples inside `fix` / `fixPrompt` strings
 * so they match the detected site stack instead of defaulting to Next.js.
 */
export function adaptTextForFramework(
  text: string,
  framework: FrameworkInfo | DetectedFramework | null | undefined
): string {
  const id: DetectedFramework =
    typeof framework === "string" ? framework : framework?.id ?? "unknown";
  if (!text || id === "nextjs") return text;

  if (id === "vite_react") {
    return text
      .replace(/\(e\.g\.,\s*app\/sitemap\.ts in Next\.js\)/gi, "(place public/sitemap.xml in your Vite app or generate it at build time)")
      .replace(/\(or app\/robots\.ts in Next\.js\)/gi, "(place public/robots.txt in your Vite app)")
      .replace(/\(e\.g\.,\s*productionBrowserSourceMaps:\s*false in next\.config or build\.sourcemap:\s*false in vite\.config\)/gi, "(set build.sourcemap: false in vite.config.ts)")
      .replace(/\(`alternates\.canonical` in Next\.js metadata\)/gi, "(add <link rel=\"canonical\" href=\"...\"> in index.html and update per route with react-helmet-async or prerendering)")
      .replace(/\(`alternates\.canonical` in Next\.js\)/gi, "(add <link rel=\"canonical\" href=\"...\"> per route via react-helmet-async or prerendering)")
      .replace(/and Next\.js metadata config /gi, "")
      .replace(/\(e\.g\.,\s*next\.config headers or middleware\)/gi, "(in your server/host response headers config, e.g., Render/Netlify/Nginx headers)")
      .replace(/Next\.js/g, "your Vite/React app");
  }

  if (id === "astro") {
    return text
      .replace(/app\/sitemap\.ts in Next\.js/gi, "@astrojs/sitemap integration")
      .replace(/or app\/robots\.ts in Next\.js/gi, "in public/robots.txt")
      .replace(/`alternates\.canonical` in Next\.js(?: metadata)?/gi, "<link rel=\"canonical\"> in your Astro base layout")
      .replace(/and Next\.js metadata config /gi, "")
      .replace(/next\.config headers or middleware/gi, "your Astro adapter/host headers config");
  }

  if (id === "wordpress" || id === "shopify" || id === "webflow") {
    const label = FRAMEWORK_LABELS[id];
    return text
      .replace(/\(e\.g\.,\s*app\/sitemap\.ts in Next\.js\)/gi, `(enable built-in sitemap generation in ${label} or your SEO plugin)`)
      .replace(/\(or app\/robots\.ts in Next\.js\)/gi, `(configure robots.txt in ${label})`)
      .replace(/\(`alternates\.canonical` in Next\.js(?: metadata)?\)/gi, `(set canonical URLs in ${label}'s SEO settings)`)
      .replace(/and Next\.js metadata config /gi, "")
      .replace(/\(e\.g\.,\s*next\.config headers or middleware\)/gi, `(in your host/CDN response headers config)`);
  }

  // Generic / unknown / Nuxt / SvelteKit / Remix — neutral wording, never assume Next.js
  return text
    .replace(/\(e\.g\.,\s*app\/sitemap\.ts in Next\.js\)/gi, "(generate a static public/sitemap.xml or use your framework's sitemap integration)")
    .replace(/\(or app\/robots\.ts in Next\.js\)/gi, "(serve public/robots.txt from your site root)")
    .replace(/\(`alternates\.canonical` in Next\.js(?: metadata)?\)/gi, "(add a <link rel=\"canonical\"> tag in each route's <head>)")
    .replace(/and Next\.js metadata config /gi, "")
    .replace(/\(e\.g\.,\s*productionBrowserSourceMaps:\s*false in next\.config or build\.sourcemap:\s*false in vite\.config\)/gi, "(disable production browser source maps in your bundler/build config)")
    .replace(/\(e\.g\.,\s*next\.config headers or middleware\)/gi, "(in your web server, framework, or CDN response headers config)");
}
