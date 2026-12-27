# Spec: Sitemap — home and Content Area pages report their newest Post date, not build time

Issue: #162 · Branch: `162-sitemap-home-and-content-area-pages`

## Summary

`web/app/sitemap.ts` sets `lastModified: new Date()` on the home page and the four Content Area pages, so every
rebuild tells crawlers all five changed, even when no content did. Instead, each area page reports the date of
its newest public, published Post, and the home page reports the newest such date across all areas. An area
with no Posts (and a home page with no Posts at all) omits `lastModified`. The calculation is a pure function in
`web/lib/sitemap.ts`, unit-tested with Vitest. The rest of the sitemap output is unchanged.

## User scenarios

1. **Rebuild with no new content.** A deploy re-runs the build without any ingest. The sitemap's `<lastmod>` for
   `/`, `/recipes`, `/watches`, `/ai-development` and `/training` is identical to the previous build's, so
   crawlers don't re-fetch pages that didn't change.
2. **New Post in one area.** A Recipe dated 2026-12-01 is published. `/recipes` and `/` now report 2026-12-01;
   the other area pages keep their earlier dates.
3. **Area with nothing public yet.** An area has only Private Posts (never in the public API list) or no Posts.
   Its `<url>` entry is still listed but carries no `<lastmod>`.
4. **Draft newer than any published Post.** A Draft dated later than every published Post (seen when the API
   returns Drafts, e.g. on preview) does not move any area's or the home page's date.

## Functional requirements

- **FR-001**: `web/lib/sitemap.ts` exports a pure function `newestPostDate(posts: PostSummary[], area?: AreaSlug): Date | undefined`.
  It performs no I/O and does not read the clock.
- **FR-002**: With `area` given, `newestPostDate` returns the date of the newest Post whose `area` matches; with
  `area` omitted, it returns the newest across all given Posts.
- **FR-003**: `newestPostDate` ignores Posts with `draft: true`.
- **FR-004**: `newestPostDate` returns `undefined` when no non-draft Post matches (empty input, an area with no
  Posts, or an area whose only Posts are Drafts).
- **FR-005**: "Newest" is the greatest `date` (`YYYY-MM-DD`) regardless of input order; the result is
  `new Date(post.date)`, the same conversion the sitemap already uses for Post entries.
- **FR-006**: In `web/app/sitemap.ts`, the home entry's `lastModified` is `newestPostDate(posts)`, and each
  Content Area entry's is `newestPostDate(posts, area.slug)`; when the result is `undefined` the entry has no
  `lastModified` key, so no `<lastmod>` is rendered.
- **FR-007**: Every other part of the sitemap is unchanged: the same URLs in the same order, the same
  `changeFrequency` and `priority` values, `/lab` keeps `lastModified: new Date()`, and Post entries keep
  `lastModified: new Date(post.date)` and the existing Draft filter.
- **FR-008**: `web/lib/sitemap.test.ts` covers at least: empty input → `undefined`; area with no Posts →
  `undefined`; Drafts ignored (a newer Draft doesn't win, an area of only Drafts → `undefined`); newest wins
  regardless of input order, per area and overall.
- **FR-009**: An E2E test in `e2e/tests/seo.spec.ts` asserts, against the fixture content, that the sitemap's
  `<lastmod>` for `/` is `2026-10-01T00:00:00.000Z` (newest published public Post, not the newer 2026-10-02
  Draft), for `/recipes` is `2026-09-20T00:00:00.000Z`, for `/watches` is `2026-08-03T00:00:00.000Z`, for
  `/ai-development` is `2026-10-01T00:00:00.000Z`, and that the `/training` entry (only Private Posts in the
  fixtures) has no `<lastmod>`.

## Edge cases

- **No Posts at all**: the home entry also omits `lastModified` (same rule as an empty area).
- **Unsorted input**: `getAllPosts()` happens to return newest first, but the function must not rely on order.
- **Ties**: several Posts on the same newest date yield that date; which Post wins is irrelevant.
- **Private Posts**: never in the public API lists, so they never influence a date (the training fixture area
  exercises this).
- **Drafts**: filtered in the sitemap already; the function filters them too, so it is correct on its own.
- **Time zone**: `new Date("YYYY-MM-DD")` parses as UTC midnight, matching Post entries; output is stable across
  build machines.

## Assumptions

- The function lives in a new module `web/lib/sitemap.ts` (issue: "a pure function in `web/lib/`"), next to its
  test `web/lib/sitemap.test.ts`, following the `lib/*.ts` + `lib/*.test.ts` convention.
- One function with an optional `area` covers both the home and area cases, rather than two functions.
- Returning `Date` (not the raw string) keeps `sitemap.ts` a direct assignment and matches Post entries.
- The home page uses the newest public Post across all four areas, not the newest of the four area dates
  computed separately (equivalent result, simpler code).
- `/lab` is not a home or Content Area page; its build-time `lastModified` stays (its numbers change per build).

## Out of scope

- Changing Post entries' `lastModified`, `changeFrequency` or `priority`.
- Adding an "updated" date to Posts or to the API.
- Changing `/lab`'s `lastModified`, `robots.ts`, feeds, or adding new sitemap URLs.
- Area intro edits influencing `lastModified` (the API exposes no intro modified date).

## Clarifications

### Session 2026-12-19

- Q: When there are no public Posts at all, what does the home page report? → A: Omits `lastModified`, applying
  the issue's empty-area rule to the home page too (FR-004, FR-006).
- Q: Does `/lab` change too? → A: No. The issue names only the home and area pages, and "sitemap output is
  otherwise unchanged"; `/lab`'s comment says its numbers are as of each build (FR-007).
- Q: Where does the function live and what is its shape? → A: `web/lib/sitemap.ts`,
  `newestPostDate(posts, area?) → Date | undefined`, ignoring Drafts itself so the "drafts ignored" test is
  meaningful in isolation (FR-001–FR-005).
- Q: Should "newest" rely on `getAllPosts()`'s order? → A: No; compare `date` strings so any order works, which
  the "newest wins" test checks with unsorted input (FR-005, FR-008).
- Q: Is an E2E check needed beyond the unit tests? → A: Yes, one assertion block in the existing sitemap section
  of `e2e/tests/seo.spec.ts`, since the fixtures already contain every case (newer Draft, Private-only area)
  (FR-009).
