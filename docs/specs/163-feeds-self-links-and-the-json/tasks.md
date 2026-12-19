# Tasks: Feeds — self links and the JSON Feed media type

Spec: `docs/specs/163-feeds-self-links-and-the-json/spec.md` · Plan: `docs/specs/163-feeds-self-links-and-the-json/plan.md`

## Phase 1: Tests first (red)

- [ ] T001 [P] Create `web/lib/feed.test.ts`: `vi.mock("./api", () => ({ getAllPosts: vi.fn() }))`; with one published fixture Post, assert `(await buildFeed()).rss2()` contains an `atom:link` with `href="https://stonelasley.com/feed.xml"`, `rel="self"` and `type="application/rss+xml"`, and `JSON.parse((await buildFeed()).json1()).feed_url` is `https://stonelasley.com/feed.json`; with `getAllPosts` resolving `[]`, both are still present (FR-002, FR-003, FR-006, empty-feed edge case). Run `npm run test` and confirm these fail.
- [ ] T002 [P] In `e2e/tests/seo.spec.ts` `describe("Feeds")`: extend "/feed.xml lists public, published Posts" to assert the body contains the `atom:link` self link to `${site}/feed.xml` (keep the `application/xml` content-type assertion); extend "/feed.json lists public, published Posts" to assert `response.headers()["content-type"]` is exactly `application/feed+json; charset=utf-8` and `feed.feed_url` is `${site}/feed.json` (FR-002–FR-005, FR-007).

## Phase 2: Implementation (green)

- [ ] T003 In `web/lib/feed.ts`, add `` feedLinks: { rss: `${siteConfig.url}/feed.xml`, json: `${siteConfig.url}/feed.json` } `` to the `Feed` options (FR-001). Run `npm run test` until T001 passes; if the library's `atom:link` attribute order differs, assert attributes rather than an exact string (do not change the requirement).
- [ ] T004 In `web/app/feed.json/route.ts`, set `Content-Type` to `application/feed+json; charset=utf-8` (FR-004); covered by T002. Leave `web/app/feed.xml/route.ts` unchanged (FR-005).

## Phase 3: Verify

- [ ] T005 Run `npm run lint`, `npm run type-check` and `npm run test`; fix any failures.
- [ ] T006 Run `npm run test:e2e -- e2e/tests/seo.spec.ts` (needs the Worker + API stack) and confirm T002's assertions and the existing Feeds tests pass.
