# Plan: Feed discovery — advertise /feed.xml and /feed.json in the page head

Spec: [`spec.md`](./spec.md) · Issue #161

## Approach

Use Next.js metadata `alternates.types`, which renders `<link rel="alternate" type="…" href="…" title="…">` in
`<head>`. Define the two entries once in `web/lib/metadata.ts` and reuse them:

```ts
export const feedAlternateTypes = {
  "application/rss+xml": [{ url: `${siteConfig.url}/feed.xml`, title: siteConfig.name }],
  "application/feed+json": [{ url: `${siteConfig.url}/feed.json`, title: siteConfig.name }],
};
```

- `constructMetadata()`: both return branches set `alternates`. The public branch becomes
  `alternates: { ...(path && { canonical: url }), types: feedAlternateTypes }`; the `privatePost` branch adds
  `alternates: { types: feedAlternateTypes }`.
- `web/app/layout.tsx`: add `alternates: { types: feedAlternateTypes }` to the root `metadata`, for pages that
  don't override `alternates` (not-found, the unlocked route's `{}` fallback). Pages that call
  `constructMetadata()` replace the layout's `alternates` wholesale (Next merges top-level keys shallowly),
  which is why `constructMetadata()` must carry `types` too.

Absolute URLs from `siteConfig.url` match how `canonical` and `og:url` are built.

## Files

| File                       | Change                                                                                        |
| -------------------------- | --------------------------------------------------------------------------------------------- |
| `web/lib/metadata.test.ts` | New `describe("constructMetadata")` tests for feed alternates (FR-004, FR-005, FR-007)        |
| `web/lib/metadata.ts`      | Export `feedAlternateTypes`; set `alternates.types` in both branches of `constructMetadata()` |
| `web/app/layout.tsx`       | Root `metadata.alternates.types = feedAlternateTypes` (FR-006)                                |
| `e2e/tests/seo.spec.ts`    | Home page head has both feed links with absolute URLs and site-name titles (FR-008)           |

No new dependencies. No data/API contract changes: the feed routes and `web/lib/feed.ts` are untouched.

## Data / contract changes

None to the API or Zod schemas. The only new public surface is the exported constant `feedAlternateTypes` and
two `<link rel="alternate">` elements on every page.

## Test strategy (test-first)

1. **Unit (Vitest)** — `web/lib/metadata.test.ts`, written before the production change and run red:
   - `constructMetadata({ path: "/recipes/oats" }).alternates` equals
     `{ canonical: "https://stonelasley.com/recipes/oats", types: { "application/rss+xml": [{ url:
"https://stonelasley.com/feed.xml", title: siteConfig.name }], "application/feed+json": [{ url:
"https://stonelasley.com/feed.json", title: siteConfig.name }] } }`.
   - `constructMetadata()` (no path) has `alternates.types` with both entries and no `canonical`.
   - `constructMetadata({ privatePost: true, title: "x" })` has both entries.
   - `constructMetadata({ noIndex: true, path: "/access" })` has both entries.
   - `feedAlternateTypes` (what the layout imports) equals the same literal `types` object, covering FR-006's
     source of truth.
2. **E2E (Playwright)** — `e2e/tests/seo.spec.ts`, new test "the home page advertises both feeds":
   `link[rel="alternate"][type="application/rss+xml"]` has `href` `${site}/feed.xml` and `title`
   `"Stone C. Lasley"` (`siteConfig.name`), likewise for `application/feed+json` →
   `${site}/feed.json`.
3. Run `npm run lint`, `npm run type-check`, `npm run test`; run the E2E spec where the API stack is available.

## Risks

- **Shallow metadata merge** dropping the links on pages that override `alternates` — mitigated by setting
  `types` in `constructMetadata()` itself and covering it in unit tests.
- **Canonical regression** when restructuring `alternates` — the unit test asserts `canonical` alongside
  `types`; existing E2E canonical tests stay green.
- **Next `types` typing**: `Metadata["alternates"]["types"]` accepts `string | { url, title }[]` per MIME type;
  type-check catches mismatches.
- **Site name assumption in E2E**: assert against the actual `siteConfig.name` value, not a guess.
