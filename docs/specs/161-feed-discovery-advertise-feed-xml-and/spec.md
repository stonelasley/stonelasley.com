# Spec: Feed discovery — advertise /feed.xml and /feed.json in the page head

Issue: #161 · Branch: `161-feed-discovery-advertise-feed-xml-and`

## Summary

The site serves an RSS feed at `/feed.xml` (`web/app/feed.xml/route.ts`) and a JSON Feed at `/feed.json`
(`web/app/feed.json/route.ts`), but no page links to them, so feed readers and browsers cannot auto-discover
them. Every page's `<head>` should carry two `<link rel="alternate">` elements — `application/rss+xml` →
`/feed.xml` and `application/feed+json` → `/feed.json` — each titled with the site name, emitted through
Next.js `alternates.types` metadata built in `web/lib/metadata.ts`.

## User scenarios

1. **Feed reader subscribes from the home page.** A reader is given `https://stonelasley.com`; it fetches the
   page, finds the `rel="alternate"` links in `<head>` and offers the RSS and JSON feeds by name.
2. **Reader subscribes from a Post.** A visitor pastes a Post URL (e.g. `/ai-development/testing-at-the-seams`)
   into a reader; the same two feed links are present, so the reader finds the site feeds.
3. **Browser extension shows a feed icon.** A feed-detection extension sees the links on any page, including
   area indexes, search, and access pages.
4. **Visitor notices nothing.** A visitor browsing the site sees no new UI; the change is head-only.

## Functional requirements

- **FR-001**: `web/lib/metadata.ts` exports the feed alternates as a single definition (e.g. `feedAlternateTypes`)
  of shape `{ "application/rss+xml": [{ url, title }], "application/feed+json": [{ url, title }] }`.
- **FR-002**: The RSS entry's URL is the absolute `${siteConfig.url}/feed.xml`; the JSON Feed entry's URL is
  the absolute `${siteConfig.url}/feed.json`.
- **FR-003**: Both entries' `title` is `siteConfig.name`.
- **FR-004**: `constructMetadata()` returns `alternates.types` equal to the FR-001 definition for every call —
  with or without `path`, with `noIndex`, and with `privatePost: true`.
- **FR-005**: When `path` is given, `constructMetadata()` still returns `alternates.canonical` (the existing
  canonical URL) alongside `alternates.types`; when `path` is omitted, no `canonical` key is added.
- **FR-006**: The root layout's `metadata` (`web/app/layout.tsx`) also carries `alternates.types` from the
  FR-001 definition, so pages that don't call `constructMetadata()` (e.g. the not-found page, or the unlocked
  route's `{}` fallback) still advertise the feeds.
- **FR-007**: Unit tests in `web/lib/metadata.test.ts` assert both entries (type, absolute URL, title) for
  `constructMetadata()` with and without `path`, and for `privatePost: true`, and that `canonical` remains.
- **FR-008**: An E2E test in `e2e/tests/seo.spec.ts` asserts the home page `<head>` has
  `link[rel="alternate"][type="application/rss+xml"]` with `href="https://stonelasley.com/feed.xml"` and
  `link[rel="alternate"][type="application/feed+json"]` with `href="https://stonelasley.com/feed.json"`, each
  with `title` equal to the site name.
- **FR-009**: No visible UI change: no component, page body, or stylesheet is modified.

## Edge cases

- **Next.js metadata merging is shallow per top-level key**: a page's `alternates` replaces the layout's
  entirely, so `constructMetadata()` must include `types` itself (FR-004) and cannot rely on the layout.
- **Pages with a canonical URL**: `alternates` must merge `canonical` and `types` into one object (FR-005).
- **Private Posts** (`privatePost: true`): the feeds are public and list only public Posts, so advertising them
  leaks nothing about the Private Post; links are included (FR-004).
- **`noIndex` pages** (`/access`, `/your-content`): links included; `noindex` concerns the page, not the feeds.
- **Unlocked route returning `{}`** (Post not found): inherits the layout's metadata, covered by FR-006.
- **Preview deployments**: URLs use `siteConfig.url` (production), consistent with canonical and og:url.

## Assumptions

- Absolute URLs are built from `siteConfig.url` directly rather than relying on `metadataBase` resolution, matching
  how `canonical` and `og:url` are built today and making the unit test deterministic.
- Both links share the plain site name as title (the issue says "titled with the site name"); no "RSS"/"JSON"
  suffix.
- "Every page" includes Private Post, `noIndex`, and not-found pages (see Edge cases).
- The feed route handlers and `web/lib/feed.ts` need no change.

## Out of scope

- Changes to feed contents, formats, or routes; per-area feeds.
- A visible feed/RSS link or icon in the UI.
- Atom feed (`application/atom+xml`).
- Sitemap or robots changes.

## Clarifications

### Session 2026-12-18

- Q: Should Private Post pages (the `privatePost` early-return branch) advertise the feeds? → A: Yes. The issue
  says "every page", and the feeds list only public Posts, so nothing private leaks (FR-004).
- Q: Must the root layout also carry the links, given pages that never call `constructMetadata()`? → A: Yes; one
  exported definition is reused in `web/app/layout.tsx` so not-found and fallback pages are covered (FR-001, FR-006).
- Q: Relative paths resolved by `metadataBase`, or absolute URLs? → A: Absolute from `siteConfig.url`, matching
  existing canonical/og:url code and the E2E acceptance "absolute URLs" (FR-002).
- Q: Title per link — site name alone or with a format suffix? → A: Site name alone, as the issue states (FR-003).
