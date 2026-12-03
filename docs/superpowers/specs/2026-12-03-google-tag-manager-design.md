# Google Tag Manager feeding GA4, with consent mode and custom events

## Intent

Stone's employer runs Google Tag Manager, and he needs to stay fluent in it. This site is his deliberately overbuilt test bed, so GTM goes in even though GA4 could load directly. The aim is hands-on practice with the parts his company uses: **custom events, the dataLayer, and consent mode**. The analytics data is a bonus. That means the setup should look like a company's setup: the site pushes named events into the dataLayer, and Stone builds the tags, triggers and variables himself in the GTM web UI.

## Goals

- GTM loads on public pages and sends to a GA4 property, configured by Stone in the GTM web UI.
- Consent mode v2: everything is denied by default until the visitor chooses, using a corner-card prompt.
- The site pushes a fixed, documented set of custom events with typed parameters.
- Vercel preview deployments load a separate **GTM Environment**, so preview traffic never reaches production data.
- A setup guide in the repo lists exactly what to create in GTM and GA4 to match the events the code pushes.

## Non-goals

- E-commerce events. They're out of scope for now.
- Keeping the container in version control (exported JSON, the GTM API, Terraform). The container lives in the GTM UI, the way Stone's company works.
- Server-side tagging.
- Replacing Vercel Web Analytics. `<Analytics />` stays as it is.
- Ads. There are no ad tags; `ad_storage` exists in the consent UI only so the granular signals get exercised.

## Anti-goals (failure even if it works)

- **The site itself pushing anything that identifies a Client.** Clients are tracked exactly like other visitors (Stone's decision), but no Client name, Client ULID, Access Code or session value is ever written to the dataLayer. GA's terms forbid PII.
- Tags firing, or analytics cookies being set, before the visitor allows them.
- Local dev or E2E runs sending data anywhere.
- A banner that covers content or that nags. The card is small, asks once, and stays gone.

## Constraints and context

- Next.js 16 App Router, React 19, Tailwind 4, grayscale design system with light and dark themes (`web/app/globals.css`). The card must work in both themes and meet the site's accessibility bar: keyboard reachable, focus visible, labelled controls.
- No CSP header exists today (`web/next.config.ts`), so nothing blocks `googletagmanager.com`. If a CSP is ever added, GTM's domains need allowing.
- Server components by default; only the pieces that must touch `window` are client components.
- `VERCEL_ENV` is `production` / `preview` / `development` on Vercel. Locally it's unset.
- Prefer zero dependencies (CLAUDE.md). `@next/third-parties` has a `GoogleTagManager` component that takes `gtmId`, `auth` and `preview` (the Environment parameters). Using it or writing the snippet by hand is the builder's call, provided the consent default runs **before** GTM loads.

## What gets built

### 1. Loading GTM, per environment

Configuration is held in env vars, which the builder names. Suggested: `NEXT_PUBLIC_GTM_ID`, plus `NEXT_PUBLIC_GTM_AUTH` and `NEXT_PUBLIC_GTM_PREVIEW` for the Environment.

- **Production** (Vercel Production env vars): container ID only, which loads the Live (published) version.
- **Preview** (Vercel Preview env vars): the same container ID plus the Environment's `gtm_auth` and `gtm_preview`, which loads whatever Stone last published to that Environment.
- **Local / E2E**: no ID set, so nothing renders and nothing loads. This is the default, and the safe one.
- **Local GTM practice**: Stone creates a second Environment ("Local") and puts its ID, auth and preview values in `web/.env.local`. The code loads the bare Live container only when `VERCEL_ENV === 'production'`. Anywhere else, an ID without Environment parameters loads nothing, so local dev can never send hits to the Live container by accident. _(My call.)_

Stone creates the Environment in GTM (Admin → Environments, named e.g. "Vercel Preview") and pastes its parameters into Vercel. The setup guide covers this.

### 2. Clients and Private Posts

**Clients are tracked the same as anyone else** (Stone's decision). GTM, the consent default and the card live in the root layout and render on every page, including `/access`, `/your-content` and the `/unlocked/*` route (`web/proxy.ts` rewrites a cookie-holder's Post requests there, and the browser URL stays `/{area}/{slug}`). Clients see the same card and make the same consent choice. No User-ID is set.

Post events on `/unlocked` pages carry the same parameters as public ones (`area`, `slug`, `tags`, `post_title`). Add one parameter to `post_view`, `post_read_progress` and `post_read`: `audience`, with the value `public` or `private` _(my call)_. That lets GA split private from public reading without identifying who the audience is. It's derived only from whether the Post is public, never from the Client's ULID.

Known exposure, accepted: GA4 collects `document.title` and the URL automatically, so a Private Post's title and slug reach GA. That's fine as long as Stone doesn't put Client names in Private Post titles or slugs. The setup guide states this rule. The "Unlocked for {clientName}" text on `/access` is page content, not the title, so it isn't collected.

### 3. Consent mode and the corner card

Mockup chosen: **B, corner card**, bottom-right, small, never covering content.

- Before GTM loads, `gtag('consent', 'default', …)` sets `analytics_storage`, `ad_storage`, `ad_user_data` and `ad_personalization` to `denied`. _(My call: advanced consent mode, meaning GTM loads and sends cookieless pings while denied. That's the variant companies run and the one worth learning.)_
- The card reads "Okay to count your visit in Google Analytics?" with **Allow**, **Decline** and **Details**. Allow and Decline carry equal weight.
- **Details** expands the card to two toggles: _Analytics_ (`analytics_storage`) and _Ads_ (`ad_storage`, `ad_user_data`, `ad_personalization` together), each with a one-line explanation, plus Save. _Ads_ is off by default.
- Allow means analytics granted and ads still denied. _(My call: there are no ads, so "Allow" shouldn't grant them.)_ Decline means everything stays denied.
- A choice sends `gtag('consent', 'update', …)` and is stored in `localStorage` (versioned, so a future change to the categories can ask again). On later visits the stored choice is applied in the same pre-GTM script as the default, so a returning visitor's first page view already carries their consent state, and the card doesn't show.
- A **"Privacy choices"** link in the footer reopens the card with the current choice selected.
- When `localStorage` is unavailable, the card shows each visit and everything stays denied until the visitor chooses.

### 4. The dataLayer event contract

A single typed module (e.g. `web/lib/analytics.ts`) is the only code that writes to `window.dataLayer`. Components call it and never push directly. Each event is `{ event: <name>, ...params }`. Names are snake_case and fixed. These names and parameters are the contract the GTM container is built against, so changing one means updating the setup guide.

| Event                 | Fires when                                                                                                                                                                        | Parameters                                                                                            |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `post_view`           | A Post page renders on the client                                                                                                                                                 | `area`, `slug`, `tags` (comma-joined string), `post_title`, `audience` (§2)                           |
| `post_read_progress`  | Scroll passes 25/50/75/100% of the Post body, once per threshold per page view                                                                                                    | `area`, `slug`, `percent`                                                                             |
| `post_read`           | The visitor reaches the end of the body, which is the same moment as 100%                                                                                                         | `area`, `slug`, `tags`                                                                                |
| `outbound_click`      | Click on an `http(s)` link whose hostname differs from the site's, subdomains included (body links, social nav, Instagram feed, MakeLinks). `mailto:`/`tel:` excluded _(my call)_ | `link_url`, `link_domain`, `link_text`, `location` (e.g. `post_body`, `social_nav`, `instagram_feed`) |
| `search`              | A palette query settles and its results arrive. Uses the existing 250 ms debounce and 2-char minimum, so each keystroke doesn't count                                             | `search_term`, `area_filter` (or `all`), `result_count`                                               |
| `search_no_results`   | Same moment, when `result_count` is 0                                                                                                                                             | `search_term`, `area_filter`                                                                          |
| `search_result_click` | A palette result is chosen                                                                                                                                                        | `search_term`, `area`, `slug`, `position`                                                             |
| `recipe_print`        | `PrintButton` click                                                                                                                                                               | `slug`, `post_title`                                                                                  |
| `watch_filter`        | A WatchIndex filter changes (make, model name, decade)                                                                                                                            | `filter_type`, `filter_value`, `result_count`                                                         |
| `theme_change`        | The visitor picks Light/Dark/System in `ThemeToggle`                                                                                                                              | `theme`                                                                                               |
| `access_unlock`       | `/access` loads with `?unlocked=1` or `?error=1`                                                                                                                                  | `result` (`success` / `failure`). **Nothing else.**                                                   |

Also: on every page, before the GTM snippet, push the current theme preference as a user-scoped value (e.g. `{ user_theme: 'dark' }`) so Stone can map it to a GA4 **user property**. That's a different pattern from the event-scoped parameters above.

Notes for the builder:

- GA4 already has reserved/enhanced-measurement names (`page_view`, `scroll`, `click`, `search`, `file_download`). `search` deliberately matches GA4's recommended event name, which uses `search_term`. The setup guide must tell Stone to **turn off Enhanced Measurement's scroll, outbound clicks and site search** in the GA4 data stream, or he'll get duplicates.
- Next.js client navigation doesn't reload the page. Page views come from GA4's "page changes based on browser history events" (Enhanced Measurement, left **on**), and `post_view` must fire on client-side navigation as well as on first load.
- The `search_term` is whatever the visitor typed. That's acceptable (GA4 standard), but the setup guide should note it.

### 5. Setup guide (`docs/gtm.md`)

A how-to Stone follows in the GTM and GA4 UIs, written against §4. It covers:

1. Creating the GA4 property and web data stream, and adjusting Enhanced Measurement as above.
2. Creating the GTM container, the "Vercel Preview" Environment, and which IDs go into which Vercel env vars.
3. In GTM: a Google tag (GA4 config) with the measurement ID and consent settings; built-in consent checks; one **Data Layer Variable** per parameter; one **Custom Event trigger** per event; one **GA4 Event tag** per event (or one tag with `{{Event}}` as the name and a shared parameter list; the guide should show both and say which the doc recommends); the `user_theme` user property.
4. In GA4: registering custom dimensions (event-scoped: `area`, `slug`, `tags`, `percent`, `location`, `filter_type`, `filter_value`, `result`, `area_filter`, `position`; `audience`; user-scoped: `user_theme`) and marking `post_read` as a key event.
5. Testing: GTM Preview mode (Tag Assistant) against `npm run dev` with an ID set locally, checking consent state before and after the card, then publishing to the Environment, checking a Vercel preview, then publishing Live.

The guide names _what_ to create and why. It doesn't need screenshots.

## Testing

- Unit (Vitest): the analytics module pushes the right shapes; the consent store reads/writes/versions correctly and handles a throwing `localStorage`; thresholds fire once each.
- E2E (Playwright): with a fake GTM ID set and the network request to `googletagmanager.com` stubbed or blocked, assert `window.dataLayer` contents. The consent default is the first consent entry; the card appears, and Allow/Decline/Details produce the right `update`; the choice persists across reloads; `post_view`, `search`, `search_no_results` and `theme_change` arrive with correct params; a Private Post read through `/unlocked` pushes `post_view` with `audience: 'private'` and no Client name or ULID anywhere in `dataLayer`; `/access?unlocked=1` pushes `access_unlock` with `result: 'success'` only. Without an ID set (the E2E default) nothing renders, so existing tests are unaffected.

## Left to the builder

- Env var names, file and component names, and whether to use `@next/third-parties` or a hand-written snippet.
- The exact card copy beyond the opening question, and its visual styling within the grayscale system.
- How scroll depth is measured (IntersectionObserver sentinels in the body are the obvious choice).
- Which outbound links get a `location` value, provided the four listed sources are covered.

## Housekeeping

- Add `.superpowers/` to `.gitignore` (brainstorm mockups live there).
- Update `CLAUDE.md`'s Environment Variables section with the new vars, and the "Analytics" line.
- Add `GLOSSARY.md` entries if the builder introduces domain terms. "Consent" and "Privacy choices" probably don't need entries.
