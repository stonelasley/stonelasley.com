# Plan: Sitemap — home and Content Area pages report their newest Post date, not build time

Spec: [`spec.md`](./spec.md) · Issue #162

## Approach

Add a pure helper in a new module, `web/lib/sitemap.ts`:

```ts
import type { PostSummary } from "./api";
import type { AreaSlug } from "./areas";

/** The newest non-draft Post's date (in `area`, or across all), or undefined when there is none. */
export function newestPostDate(posts: PostSummary[], area?: AreaSlug): Date | undefined {
  let newest: string | undefined;
  for (const post of posts) {
    if (post.draft || (area && post.area !== area)) continue;
    if (!newest || post.date > newest) newest = post.date; // YYYY-MM-DD compares as text
  }
  return newest ? new Date(newest) : undefined;
}
```

`web/app/sitemap.ts` keeps fetching `getAllPosts()` once and filtering Drafts for the Post entries. The home
and area entries spread the date in only when it exists, so an empty area has no `lastModified` key:

```ts
const lastModified = (date: Date | undefined) => (date ? { lastModified: date } : {});
// home:  { url: siteConfig.url, ...lastModified(newestPostDate(posts)), changeFrequency: "weekly", priority: 1 }
// area:  { url: `${siteConfig.url}/${area.slug}`, ...lastModified(newestPostDate(posts, area.slug)), … }
```

Everything else in `sitemap.ts` (URL order, `changeFrequency`, `priority`, `/lab`'s `new Date()`, Post entries)
stays as is. Importing types only from `./api` keeps the helper free of `node:http` at test time (type imports
are erased), as `ExploreAreas.test.ts` already does with `PostSummary`.

## Files

| File                      | Change                                                                                        |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| `web/lib/sitemap.test.ts` | New: Vitest tests for `newestPostDate` (FR-001–FR-005, FR-008)                                |
| `web/lib/sitemap.ts`      | New: `newestPostDate(posts, area?)` (FR-001–FR-005)                                           |
| `web/app/sitemap.ts`      | Home and area entries use `newestPostDate`; no `lastModified` when undefined (FR-006, FR-007) |
| `e2e/tests/seo.spec.ts`   | New SEO test: `<lastmod>` of `/` and each area against fixtures (FR-009)                      |

No new dependencies. CLAUDE.md's directory listing names only core `lib/` files, so it needs no update.

## Data / contract changes

None. No API, Zod schema or fixture change. The only new surface is the exported `newestPostDate`.
Sitemap XML change: `<lastmod>` for the home and area URLs becomes the newest Post date as UTC midnight
ISO (`2026-10-01T00:00:00.000Z`), or is absent.

## Test strategy

- **Unit (Vitest)**, `web/lib/sitemap.test.ts` (FR-001–FR-005, FR-008), with a local `post(slug, area, date, draft?)` factory like
  `ExploreAreas.test.ts`'s:
  - empty array → `undefined` (overall and per area);
  - area with no Posts while others have some → `undefined`;
  - Drafts ignored: a newer Draft doesn't win overall or in its area; an area with only Drafts → `undefined`;
  - newest wins with unsorted input, per area and overall; result equals `new Date("YYYY-MM-DD")`.
- **E2E (Playwright)**, `e2e/tests/seo.spec.ts`: fetch `/sitemap.xml`, split into `<url>` blocks, find each by
  `<loc>`, assert `<lastmod>` for `/` = `2026-10-01T00:00:00.000Z`, `/ai-development` = same, `/recipes` =
  `2026-09-20T00:00:00.000Z`, `/watches` = `2026-08-03T00:00:00.000Z`, and the `/training` block has no
  `<lastmod>`. The existing sitemap test (Posts listed, Draft excluded) guards "otherwise unchanged" for Posts.
- `npm run lint`, `npm run type-check`, `npm run test`; E2E needs the Worker + API stack.

## Risks

- **Next serialisation of `lastModified`**: Next renders a `Date` with `toISOString()` and skips `<lastmod>`
  when the field is falsy. The E2E test pins this; if Next renders differently, adjust the expected strings,
  not the helper.
- **Explicit `lastModified: undefined`** may type-check but is less clear than omitting the key; the spread
  helper omits it (FR-006).
- **Fixture drift**: new fixture Posts would change the E2E dates; the test names the fixture source of each.
