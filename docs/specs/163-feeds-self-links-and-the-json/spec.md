# Spec: Feeds — self links and the JSON Feed media type

Issue: #163 · Branch: `163-feeds-self-links-and-the-json`

## Summary

`web/lib/feed.ts` builds the site feed with the `feed` package but sets no `feedLinks`, so the RSS 2.0
output (`/feed.xml`) has no `<atom:link rel="self">` and the JSON Feed (`/feed.json`) has no `feed_url`.
Both are recommended by their specs and flagged by feed validators. `/feed.json` is also served as
`application/json; charset=utf-8`, while the JSON Feed spec registers `application/feed+json`. This change
sets `feedLinks` to the absolute feed URLs and serves `/feed.json` as `application/feed+json; charset=utf-8`.

## User scenarios

1. **Validator checks the RSS feed.** A feed validator fetches `https://stonelasley.com/feed.xml` and finds
   `<atom:link href="https://stonelasley.com/feed.xml" rel="self" type="application/rss+xml"/>` in the
   channel, so it no longer warns about a missing self link.
2. **Validator checks the JSON Feed.** A JSON Feed validator fetches `/feed.json`, sees the
   `application/feed+json` content type and a top-level `feed_url` of `https://stonelasley.com/feed.json`.
3. **Reader re-finds a moved feed.** A feed reader that was handed a feed's content (e.g. via a proxy or
   redirect) uses the self link / `feed_url` to store the canonical subscription URL.
4. **Existing subscribers notice nothing.** Items, titles, summaries and the RSS content type are unchanged.

## Functional requirements

- **FR-001**: `buildFeed()` in `web/lib/feed.ts` passes `feedLinks: { rss: "${siteConfig.url}/feed.xml",
  json: "${siteConfig.url}/feed.json" }` to the `Feed` constructor, built from `siteConfig.url` (absolute).
- **FR-002**: The RSS output (`feed.rss2()`) contains an `atom:link` element with
  `href="https://stonelasley.com/feed.xml"`, `rel="self"` and `type="application/rss+xml"`.
- **FR-003**: The JSON Feed output (`feed.json1()`) has a top-level `feed_url` equal to
  `https://stonelasley.com/feed.json`.
- **FR-004**: `GET /feed.json` (`web/app/feed.json/route.ts`) responds with
  `Content-Type: application/feed+json; charset=utf-8`.
- **FR-005**: `GET /feed.xml` keeps its current `Content-Type: application/xml; charset=utf-8` and its items;
  `/feed.json` keeps its items (FR-001–FR-004 add, they do not remove).
- **FR-006**: Unit tests in `web/lib/feed.test.ts` (with `./api`'s `getAllPosts` mocked) assert FR-002 and
  FR-003 against `buildFeed()`'s output.
- **FR-007**: `e2e/tests/seo.spec.ts` asserts, against the running site, the `/feed.xml` self link (FR-002),
  the `/feed.json` `feed_url` (FR-003) and the `/feed.json` content type (FR-004).

## Edge cases

- **No published Posts**: the self link and `feed_url` are channel-level, so they are present even when the
  item list is empty (covered by the unit test with an empty `getAllPosts`).
- **Static build**: both routes are `force-static`; the header set on the `Response` is what the static
  output serves (asserted by the E2E test against `next start`).
- **Site URL change**: links derive from `siteConfig.url`, so they follow a change there; no hard-coded host
  in `web/lib/feed.ts`.
- **No Atom feed**: the site serves no `/feed.atom`, so no `atom` entry is added to `feedLinks`.

## Assumptions

- The installed `feed` package (`^5.1.0`) writes `feedLinks.rss` as the RSS `<atom:link rel="self">` (with
  `type="application/rss+xml"`) and `feedLinks.json` as the JSON Feed `feed_url`, as in v4. The unit test
  pins the exact output; if v5 differs, the test is adjusted to what the library emits for a self link.
- Absolute URLs are built from `siteConfig.url` (`https://stonelasley.com`), as every other feed URL is.
- The E2E site URL is `https://stonelasley.com` (the `site` constant already used by `seo.spec.ts`).

## Out of scope

- Changing `/feed.xml`'s content type to `application/rss+xml` (the issue asks only about `/feed.json`; the
  existing E2E assertion on `application/xml` stays).
- An Atom feed, WebSub `hub` links, or per-area feeds.
- Feed discovery `<link rel="alternate">` tags (done in #161).
- Feed item content changes.

## Clarifications

- **Q: Should `/feed.xml` also switch to `application/rss+xml`?** A: No — out of scope; the issue names
  only the JSON Feed media type, and `seo.spec.ts` already asserts `application/xml` for RSS.
- **Q: Should `feedLinks` include an `atom` entry?** A: No — there is no Atom route; a link to a missing
  feed would be wrong.
- **Q: How strict is the E2E content-type assertion?** A: Exact: `toBe("application/feed+json; charset=utf-8")`,
  matching the issue's acceptance wording.
- **Q: Where do unit tests live?** A: A new `web/lib/feed.test.ts` beside `feed.ts`, following the
  `web/lib/*.test.ts` convention, mocking `./api` with `vi.mock` as other tests mock modules.
