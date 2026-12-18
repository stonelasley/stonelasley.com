# Tasks: Feed discovery — advertise /feed.xml and /feed.json in the page head

Spec: `docs/specs/161-feed-discovery-advertise-feed-xml-and/spec.md` · Plan: `docs/specs/161-feed-discovery-advertise-feed-xml-and/plan.md`

## Phase 1: Tests first (red)

- [X] T001 [P] Add `describe("constructMetadata")` to `web/lib/metadata.test.ts`: with `path: "/recipes/oats"`, `alternates` equals `{ canonical: "https://stonelasley.com/recipes/oats", types: { "application/rss+xml": [{ url: "https://stonelasley.com/feed.xml", title: "Stone C. Lasley" }], "application/feed+json": [{ url: "https://stonelasley.com/feed.json", title: "Stone C. Lasley" }] } }`; with no `path`, `alternates.types` has both entries and no `canonical`; with `noIndex: true` and with `privatePost: true`, `alternates.types` has both entries; and `feedAlternateTypes` (imported from `web/lib/metadata.ts`) equals the same `types` object (FR-001–FR-005, FR-007). Run `npm run test` and confirm these fail.
- [X] T002 [P] Add test "the home page advertises both feeds" to `e2e/tests/seo.spec.ts`: on `/`, `link[rel="alternate"][type="application/rss+xml"]` has `href` `${site}/feed.xml` and `title` `Stone C. Lasley`, and `link[rel="alternate"][type="application/feed+json"]` has `href` `${site}/feed.json` and the same `title` (FR-008).

## Phase 2: Implementation (green)

- [X] T003 In `web/lib/metadata.ts`, export `feedAlternateTypes` built from `siteConfig.url` and `siteConfig.name`; in `constructMetadata()` set `alternates: { ...(path && { canonical: url }), types: feedAlternateTypes }` on the public branch and `alternates: { types: feedAlternateTypes }` on the `privatePost` branch (FR-001–FR-005). Run `npm run test` until T001 passes.
- [X] T004 In `web/app/layout.tsx`, import `feedAlternateTypes` from `@/lib/metadata` and add `alternates: { types: feedAlternateTypes }` to the root `metadata` (FR-006); covered by T001's `feedAlternateTypes` assertion and T002's E2E check.

## Phase 3: Verify

- [X] T005 Run `npm run lint`, `npm run type-check` and `npm run test`; fix any failures.
- [X] T006 Run `npm run test:e2e -- e2e/tests/seo.spec.ts` (needs Worker + API stack) and confirm T002 and the existing canonical tests pass; confirm `git diff --stat` touches no component, page body or stylesheet (FR-009).
