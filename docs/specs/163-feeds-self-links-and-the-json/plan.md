# Plan: Feeds — self links and the JSON Feed media type

Spec: `docs/specs/163-feeds-self-links-and-the-json/spec.md`

## Approach

A two-line production change, test-first:

1. In `web/lib/feed.ts`, add ``feedLinks: { rss: `${siteConfig.url}/feed.xml`, json: `${siteConfig.url}/feed.json` }``
   to the `Feed` options. The `feed` package then writes the RSS `<atom:link rel="self">` and the JSON Feed
   `feed_url` itself (FR-001–FR-003).
2. In `web/app/feed.json/route.ts`, change the `Content-Type` header to
   `application/feed+json; charset=utf-8` (FR-004).

`web/app/feed.xml/route.ts` is not touched (FR-005).

## Files

| File                         | Change                                                                                                                                                                                                                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `web/lib/feed.test.ts`       | **New.** `vi.mock("./api", …)` returning one fixture Post (and an empty list for the edge case); asserts `rss2()` contains `<atom:link href="https://stonelasley.com/feed.xml" rel="self" type="application/rss+xml"/>` and `JSON.parse(json1()).feed_url === "https://stonelasley.com/feed.json"`. |
| `web/lib/feed.ts`            | Add `feedLinks`.                                                                                                                                                                                                                                                                                    |
| `e2e/tests/seo.spec.ts`      | In `describe("Feeds")`: the `/feed.xml` test also asserts the self link; the `/feed.json` test asserts `content-type` is exactly `application/feed+json; charset=utf-8` and `feed.feed_url` is `${site}/feed.json`.                                                                                 |
| `web/app/feed.json/route.ts` | Content-Type header.                                                                                                                                                                                                                                                                                |

## Data / contract changes

- JSON Feed gains top-level `feed_url`; RSS channel gains `atom:link rel="self"` (and the `xmlns:atom`
  namespace the library adds with it).
- `/feed.json` media type changes from `application/json` to `application/feed+json`. Clients that check for
  `application/json` exactly could be affected; JSON Feed readers expect the new type.

## Test strategy

- **Unit (Vitest)**: `web/lib/feed.test.ts` exercises `buildFeed()` with the API mocked — no network, fast.
  Covers FR-002, FR-003 and the empty-feed edge case.
- **E2E (Playwright)**: extend the two existing Feeds tests in `e2e/tests/seo.spec.ts` to cover the served
  output, including the route header (FR-004, FR-007), and keep the existing `application/xml` assertion
  for RSS (FR-005).
- Run `npm run lint`, `npm run type-check`, `npm run test`, then `npm run test:e2e -- e2e/tests/seo.spec.ts`.

## Risks

- **Library output differs in v5** (attribute order or self-closing form of `atom:link`). Mitigation: write
  the unit test, run it red, and if needed assert on the element's attributes via a regex rather than an
  exact string — the requirement is the attributes, not their order.
- **Mocking `./api`**: `feed.ts` imports `./api`, which imports `node:http`; `vi.mock` replaces the module
  before import, so no real request is made.
- **Year in `copyright`** varies with the date; tests don't assert it.
