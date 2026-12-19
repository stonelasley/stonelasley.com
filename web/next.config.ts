import path from "node:path";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";
import { buildLabSnapshot } from "./lib/lab";

// Preview is never indexed. SITE_NOINDEX lets E2E check the header outside Vercel.
const noIndex = process.env.VERCEL_ENV === "preview" || process.env.SITE_NOINDEX === "true";

// Old URLs from the v1 site. A static list, with no redirect table in the API.
const legacyRedirects = [
  { source: "/blog", destination: "/ai-development" },
  { source: "/blog/:slug*", destination: "/ai-development" },
  { source: "/meal-prep", destination: "/recipes" },
  // The v1 slug was cut off; the Post now has the full one.
  {
    source: "/recipes/lemon-blueberry-high-protein-banana-brea",
    destination: "/recipes/lemon-blueberry-high-protein-banana-bread",
  },
];

const nextConfig: NextConfig = {
  async redirects() {
    // statusCode 301 rather than `permanent: true`, which sends 308.
    return legacyRedirects.map((redirect) => ({ ...redirect, statusCode: 301 }));
  },
  async headers() {
    return noIndex
      ? [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] }]
      : [];
  },
};

// Next loads this file three times a build, as fresh modules in two processes. The first load's snapshot is
// kept on globalThis for the rest of its process, and in process.env for the process Next starts next, so
// GitHub is asked once a build and every load inlines the same numbers.
const memo = globalThis as typeof globalThis & { labSnapshot?: Promise<string> };

export default async function config(phase: string): Promise<NextConfig> {
  if (phase !== PHASE_PRODUCTION_BUILD && phase !== PHASE_DEVELOPMENT_SERVER) {
    return nextConfig;
  }
  // /lab's ADRs and delivery numbers, inlined into the bundle (lib/lab.ts says why). The build runs in web/,
  // so ../docs is the repo's. Only production builds ask GitHub, and E2E turns that off (LAB_DELIVERY=off).
  memo.labSnapshot ??= process.env.LAB_SNAPSHOT
    ? Promise.resolve(process.env.LAB_SNAPSHOT)
    : buildLabSnapshot({
        adrDir: path.resolve(process.cwd(), "../docs/adr"),
        fetchNumbers: phase === PHASE_PRODUCTION_BUILD && process.env.LAB_DELIVERY !== "off",
      }).then((snapshot) => {
        console.log(
          `lab: ${snapshot.adrs.length} ADRs, delivery ${JSON.stringify(snapshot.delivery)}`
        );
        return (process.env.LAB_SNAPSHOT = JSON.stringify(snapshot));
      });
  return { ...nextConfig, env: { LAB_SNAPSHOT: await memo.labSnapshot } };
}
