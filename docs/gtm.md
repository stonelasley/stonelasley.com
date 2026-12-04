# Google Tag Manager and GA4

The site pushes events into `window.dataLayer`; the GTM container, built by hand in the GTM web UI, turns them into GA4 events. This guide is the contract between the two halves. The code side lives in:

- `web/lib/gtm.ts`: which container loads, and the inline boot script (consent default, stored choice, `user_theme`, then `gtm.js`)
- `web/lib/consent.ts` and `web/components/ConsentCard.tsx`: the visitor's choice and the "Privacy choices" card. Analytics is on by default (opt-out); there's no first-visit prompt
- `web/lib/analytics.ts`: every event the site pushes. **Change an event there and here together.**

Design: `docs/superpowers/specs/2026-12-03-google-tag-manager-design.md`.

## 1. GA4

1. Create a GA4 property and a **Web** data stream for `https://stonelasley.com`. Note the measurement ID (`G-…`).
2. In the stream's **Enhanced measurement** settings:
   - Leave **Page views** on, with **Page changes based on browser history events** checked. Next.js navigates without reloading, and this is what records those page views.
   - Turn **off** **Scrolls**, **Outbound clicks** and **Site search**. The site sends its own `post_read_progress`, `outbound_click` and `search`, and leaving these on double-counts.
   - The rest (form interactions, video, file downloads) can stay as they are.

## 2. Container, Environments and Vercel

1. Create a **Web** container for the site and note its ID (`GTM-…`).
2. Under **Admin → Environments**, create two: **Vercel Preview** and **Local**. For each, **Actions → Get Snippet** shows a URL with `gtm_auth=…` and `gtm_preview=env-…`. Those two values are what the site needs.
3. Set the variables:

| Where              | `NEXT_PUBLIC_GTM_ID` | `NEXT_PUBLIC_GTM_AUTH`      | `NEXT_PUBLIC_GTM_PREVIEW`      |
| ------------------ | -------------------- | --------------------------- | ------------------------------ |
| Vercel, Production | `GTM-…`              | not set                     | not set                        |
| Vercel, Preview    | `GTM-…`              | Vercel Preview's `gtm_auth` | Vercel Preview's `gtm_preview` |
| `web/.env.local`   | `GTM-…`              | Local's `gtm_auth`          | Local's `gtm_preview`          |

The ID on its own loads the **Live** container, but only when `VERCEL_ENV` is `production`. Anywhere else, an ID without both Environment values loads nothing, so local traffic can't reach Live by mistake. No ID at all (the default for local and E2E) renders no GTM, no card and no "Privacy choices" link. The values are read at build time, so redeploy after changing them.

Publishing works per Environment: **Submit → Publish to Environment** sends a version to Vercel Preview or Local without touching Live.

## 3. Build the container

### Google tag

- **Tag**: Google tag, with the GA4 measurement ID as the tag ID.
- **Trigger**: **Initialization – All Pages**.
- **Consent**: leave **Additional consent checks** at _Not set_. The Google tag has built-in consent checks and reads the consent state the site sets. Don't require extra consent: with advanced consent mode, GA sends cookieless pings for visitors who opted out.
- **Shared event settings / user properties**: add `user_theme` = `{{DLV - user_theme}}` (see below).

### Data Layer Variables

Create one **Data Layer Variable** per parameter (version 2). Name them `DLV - <name>`:

`area`, `slug`, `tags`, `post_title`, `audience`, `percent`, `link_url`, `link_domain`, `link_text`, `location`, `search_term`, `area_filter`, `result_count`, `position`, `filter_type`, `filter_value`, `theme`, `result`, `user_theme`

### Events

| Event                 | When                                                                                | Parameters                                                                                                |
| --------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `post_view`           | A Post renders, including after client-side navigation                              | `area`, `slug`, `tags` (comma-joined), `post_title`, `audience` (`public`/`private`)                      |
| `post_read_progress`  | The reader passes 25/50/75/100% of the body, once each per view                     | `area`, `slug`, `percent`, `audience`                                                                     |
| `post_read`           | The reader reaches the end of the body                                              | `area`, `slug`, `tags`, `audience`                                                                        |
| `outbound_click`      | A click on an http(s) link to another hostname (subdomains count; mailto/tel don't) | `link_url`, `link_domain`, `link_text`, `location` (`post_body`, `social_nav`, `instagram_feed`, `other`) |
| `search`              | A search in the palette settles and its results arrive                              | `search_term`, `area_filter` (`all` or an area), `result_count`                                           |
| `search_no_results`   | Same moment, when there are no results                                              | `search_term`, `area_filter`                                                                              |
| `search_result_click` | A palette result is chosen                                                          | `search_term`, `area`, `slug`, `position` (1-based)                                                       |
| `recipe_print`        | "Print recipe" is clicked                                                           | `slug`, `post_title`                                                                                      |
| `watch_filter`        | A Watches filter is set (clearing one isn't an event)                               | `filter_type` (`make`/`model`/`decade`), `filter_value`, `result_count`                                   |
| `theme_change`        | The visitor picks Light/Dark/System                                                 | `theme`                                                                                                   |
| `access_unlock`       | `/access` after an unlock attempt                                                   | `result` (`success`/`failure`)                                                                            |

`user_theme` isn't an event. The boot script pushes it on every page, and `theme_change` pushes it again, so map it as a **user property**, not an event parameter.

For each event:

1. **Trigger**: Custom Event, with the event name exactly as above.
2. **Tag**: **Google Analytics: GA4 Event**, measurement ID as the Google tag's, event name the same, and its parameters mapped to their DLVs.

There are two ways to set this up:

- **One tag per event** (recommended here): eleven tags and eleven triggers. They're explicit and easy to read in Tag Assistant, and they match how most company containers are organized, which is the point of this site.
- **One tag for everything**: a Custom Event trigger with **Use regex matching** on `^(post_view|post_read_progress|post_read|outbound_click|search|search_no_results|search_result_click|recipe_print|watch_filter|theme_change|access_unlock)$`, a GA4 Event tag with event name `{{Event}}`, and every parameter mapped once (an unset DLV is simply omitted). It's less to maintain, but harder to see what fired.

## 4. GA4 custom dimensions

GA4 won't report a parameter until it's registered. Under **Admin → Custom definitions**:

- **Event-scoped**: `area`, `slug`, `tags`, `post_title`, `audience`, `percent`, `location`, `link_domain`, `area_filter`, `position`, `filter_type`, `filter_value`, `result`, `theme`
- **User-scoped**: `user_theme`
- `search_term` is a built-in GA4 dimension, so it doesn't need registering.

Under **Admin → Key events**, mark `post_read` as a key event. It's the closest thing this site has to a conversion.

## 5. Test

1. Put the **Local** Environment's values in `web/.env.local` and run `npm run dev`.
2. In GTM, click **Preview** and connect Tag Assistant to `http://localhost:3000`.
3. On a fresh visit (clear site data), the **Consent** tab shows `analytics_storage` _Granted_ and the three ad signals _Denied_ (the default). Open **Privacy choices** in the footer, turn Analytics off and Save: `analytics_storage` becomes _Denied_, and stays that way on the next page.
4. Exercise each event: read a Post to the end, search in the palette (⌘K), click a footer social link, print a Recipe, filter `/watches`, change the theme, and try a bad Access Code. Check that each tag fires with its parameters filled.
5. **Publish to Environment → Vercel Preview**, open a preview deployment and repeat a few of the checks (GA4's **DebugView** shows them too).
6. **Publish** to Live.

## Rules

- **Never put a Client's name in a Private Post's title or slug.** Clients are tracked like everyone else, and GA collects page titles and URLs automatically. The site itself never pushes a Client's name, ULID, Access Code or session.
- Links in a Private Post's body send only their origin and domain in `outbound_click` (empty `link_text`), so a share-by-link URL or a Client's name in link text never reaches GA.
- `search_term` is whatever the visitor typed.
- Analytics is on for everyone until they opt out, EU visitors included: a deliberate choice for a personal site, not an oversight. The ad signals stay denied unless a visitor turns them on, and the site runs no ads.
