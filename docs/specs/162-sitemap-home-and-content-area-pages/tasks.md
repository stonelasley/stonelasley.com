# Tasks: Sitemap — home and Content Area pages report their newest Post date, not build time

Spec: `docs/specs/162-sitemap-home-and-content-area-pages/spec.md` · Plan: `docs/specs/162-sitemap-home-and-content-area-pages/plan.md`

## Phase 1: Tests first (red)

- [ ] T001 [P] Create `web/lib/sitemap.test.ts` with `describe("newestPostDate")` importing `newestPostDate` from `./sitemap` and a local `post(slug, area, date, draft = false)` `PostSummary` factory: empty array → `undefined` with and without an area; an area with no Posts while other areas have Posts → `undefined`; Drafts ignored (a newer Draft doesn't win overall or in its area; an area with only Drafts → `undefined`); newest wins with unsorted input, per area and overall, and equals `new Date("YYYY-MM-DD")` of that Post (FR-001–FR-005, FR-008). Run `npm run test` and confirm it fails (module missing).
- [ ] T002 [P] Add test "the sitemap dates the home and area pages by their newest Post" to the SEO block of `e2e/tests/seo.spec.ts`: fetch `/sitemap.xml`, split into `<url>` blocks, and assert `<lastmod>` is `2026-10-01T00:00:00.000Z` for `${site}` and `${site}/ai-development`, `2026-09-20T00:00:00.000Z` for `${site}/recipes`, `2026-08-03T00:00:00.000Z` for `${site}/watches`, and that the `${site}/training` block has no `<lastmod>` (FR-006, FR-009).

## Phase 2: Implementation (green)

- [ ] T003 Create `web/lib/sitemap.ts` exporting `newestPostDate(posts: PostSummary[], area?: AreaSlug): Date | undefined` with type-only imports from `./api` and `./areas`: skip Drafts and other areas, keep the greatest `date` string, return `new Date(date)` or `undefined` (FR-001–FR-005). Run `npm run test` until T001 passes.
- [ ] T004 In `web/app/sitemap.ts`, import `newestPostDate` from `@/lib/sitemap`; set the home entry's `lastModified` from `newestPostDate(posts)` and each area entry's from `newestPostDate(posts, area.slug)`, spreading the key in only when defined; leave URL order, `changeFrequency`, `priority`, `/lab`'s `new Date()` and Post entries unchanged (FR-006, FR-007). Covered by T001 (helper) and T002 (rendered sitemap).

## Phase 3: Verify

- [ ] T005 Run `npm run lint`, `npm run type-check` and `npm run test`; fix any failures.
- [ ] T006 Run `npm run test:e2e -- e2e/tests/seo.spec.ts` (needs Worker + API stack) and confirm T002 and the existing "the sitemap lists public, published Posts only" test pass; confirm `git diff` of `web/app/sitemap.ts` touches only the home and area `lastModified` lines and the import (FR-007).
