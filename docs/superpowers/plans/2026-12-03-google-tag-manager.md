# Google Tag Manager Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Load GTM (feeding GA4) on every page with consent mode v2, a corner consent card, and a typed dataLayer event contract, plus a setup guide for building the container in the GTM UI.

**Architecture:** One inline `<head>` script (like `lib/theme.ts`'s `themeScript`) creates `dataLayer`, sets the consent default, re-applies a stored choice, pushes `user_theme`, then loads `gtm.js` with the right Environment parameters. Everything else goes through `web/lib/analytics.ts`, the only code that writes to `window.dataLayer`. Components call its `track*` functions. GTM renders only when `resolveGtm()` returns a config, so local dev and builds without the vars render nothing.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript strict, Tailwind 4, Vitest + Testing Library (jsdom), Playwright. No new dependencies. The snippet is hand-written, not `@next/third-parties`.

**Spec:** `docs/superpowers/specs/2026-12-03-google-tag-manager-design.md`

## Global Constraints

- Zero new npm dependencies.
- Env vars: `NEXT_PUBLIC_GTM_ID`, `NEXT_PUBLIC_GTM_AUTH`, `NEXT_PUBLIC_GTM_PREVIEW`. The bare ID (no auth/preview) loads only when `VERCEL_ENV === 'production'`.
- Event names are fixed snake_case, exactly as in spec §4: `post_view`, `post_read_progress`, `post_read`, `outbound_click`, `search`, `search_no_results`, `search_result_click`, `recipe_print`, `watch_filter`, `theme_change`, `access_unlock`.
- The consent default sets `analytics_storage`, `ad_storage`, `ad_user_data` and `ad_personalization` to `denied` and runs before `gtm.js` is requested.
- "Allow" grants `analytics_storage` only. The three ad signals always move together.
- Never push a Client name, Client ULID, Access Code or session value to `dataLayer`.
- `gtag()` must push the `arguments` object, not an array. GTM ignores consent commands pushed as arrays.
- Every `localStorage` access is wrapped in try/catch, as in `lib/theme.ts`.
- The card works in light and dark mode (CSS variables from `globals.css`), is keyboard reachable, and has labelled controls.
- Commit messages are conventional commits ending with `Claude-Session: https://claude.ai/code/session_01VMovAX2bedpPpmHxwd83ZP`.

## Review Focus

1. **Client-side navigation between Posts.** `post_view` and the scroll thresholds must reset per Post. Navigating A→B in the SPA fires B's `post_view` and B's thresholds afresh (Task 5 test `resets on slug change`).
2. **Returning visitor with a stored choice.** The first page view must already carry the stored consent, and the card must not flash (Task 3 E2E `stored choice applied before gtm.js`; Task 4 E2E `card stays hidden after a choice`).
3. **`localStorage` throws** (Safari private mode, blocked storage). The boot script must not throw, the card shows, and everything stays denied (Task 1 test `readConsent returns null when storage throws`; Task 3 test `boot script tolerates throwing storage`).
4. **Short Posts.** When the whole body fits the viewport, all four thresholds and `post_read` fire once on load, never twice (Task 5 test `fires each threshold once`).
5. **Rapid typing in search.** One `search` per settled query, none for stale responses that `setResult` discards (Task 7 test `stale response pushes nothing`).

---

### Task 1: Consent store

**Files:**

- Create: `web/lib/consent.ts`
- Test: `web/lib/consent.test.ts`

**Interfaces:**

- Produces:
  - `export const consentStorageKey = "consent"`, `export const consentVersion = 1`
  - `export type ConsentChoice = { analytics: boolean; ads: boolean }`
  - `export type ConsentState = { analytics_storage: "granted" | "denied"; ad_storage: …; ad_user_data: …; ad_personalization: … }`
  - `readConsent(): ConsentChoice | null`. Returns null when nothing is stored, when the stored version ≠ `consentVersion`, when the JSON is malformed, or when storage throws.
  - `saveConsent(choice: ConsentChoice): void`. Stores `{"v":1,"analytics":…,"ads":…}` and swallows errors.
  - `toConsentState(choice: ConsentChoice | null): ConsentState`. Null means all denied. The ad trio follows `ads`.
  - `export const allowChoice: ConsentChoice = { analytics: true, ads: false }`, `export const declineChoice = { analytics: false, ads: false }`

- [ ] **Step 1: Write the failing tests** (`// @vitest-environment jsdom` at the top)

```ts
test("round-trips a choice", () => {
  saveConsent({ analytics: true, ads: false });
  expect(readConsent()).toEqual({ analytics: true, ads: false });
});
test("ignores an older version", () => {
  localStorage.setItem("consent", '{"v":0,"analytics":true,"ads":true}');
  expect(readConsent()).toBeNull();
});
test("ignores malformed JSON", () => {
  localStorage.setItem("consent", "{");
  expect(readConsent()).toBeNull();
});
test("readConsent returns null when storage throws", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error();
  });
  expect(readConsent()).toBeNull();
});
test("saveConsent swallows storage errors", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error();
  });
  expect(() => saveConsent(allowChoice)).not.toThrow();
});
test("null is all denied", () =>
  expect(toConsentState(null)).toEqual({
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  }));
test("allow grants analytics only", () =>
  expect(toConsentState(allowChoice)).toEqual({
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  }));
test("ads moves the trio together", () =>
  expect(toConsentState({ analytics: false, ads: true })).toMatchObject({
    ad_storage: "granted",
    ad_user_data: "granted",
    ad_personalization: "granted",
  }));
```

Clear `localStorage` and restore mocks in `afterEach`.

- [ ] **Step 2: Run it and see it fail.** `cd web && npx vitest run lib/consent.test.ts`. Expected: FAIL, the module is not found.
- [ ] **Step 3: Implement `web/lib/consent.ts`** to the interfaces above.
- [ ] **Step 4: Run it and see it pass.** Same command. Expected: 8 passed.
- [ ] **Step 5: Commit.** `feat: consent store for GTM consent mode`

---

### Task 2: Analytics module (the dataLayer contract)

**Files:**

- Create: `web/lib/analytics.ts`
- Test: `web/lib/analytics.test.ts`

**Interfaces:**

- Consumes: `ConsentChoice`, `toConsentState` from Task 1.
- Produces:
  - `declare global { interface Window { dataLayer?: unknown[] } }`
  - `gtag(...args: unknown[]): void`. Pushes the `arguments` object into `window.dataLayer`, creating it if missing. Use a `function` declaration so `arguments` exists.
  - `updateConsent(choice: ConsentChoice): void`. Calls `gtag("consent", "update", toConsentState(choice))`.
  - `type PostRef = { area: string; slug: string; tags: string[]; title: string; audience: "public" | "private" }`
  - `trackPostView(post: PostRef)` → `{ event: "post_view", area, slug, tags: tags.join(","), post_title: title, audience }`
  - `trackReadProgress(post: PostRef, percent: 25 | 50 | 75 | 100)` → `{ event: "post_read_progress", area, slug, percent, audience }`
  - `trackPostRead(post: PostRef)` → `{ event: "post_read", area, slug, tags: joined, audience }`
  - `trackOutboundClick(p: { url: string; domain: string; text: string; location: string })` → `{ event: "outbound_click", link_url, link_domain, link_text, location }`
  - `trackSearch(p: { term: string; area: string | null; resultCount: number })` → pushes `{ event: "search", search_term, area_filter: area ?? "all", result_count }`, and **also** `{ event: "search_no_results", search_term, area_filter }` when `resultCount === 0`.
  - `trackSearchResultClick(p: { term: string; area: string; slug: string; position: number })` → `{ event: "search_result_click", search_term, area, slug, position }`
  - `trackRecipePrint(p: { slug: string; title: string })` → `{ event: "recipe_print", slug, post_title }`
  - `trackWatchFilter(p: { type: "make" | "model" | "decade"; value: string; resultCount: number })` → `{ event: "watch_filter", filter_type, filter_value, result_count }`
  - `trackThemeChange(theme: "light" | "dark" | "system")` → `{ event: "theme_change", theme }`, then `{ user_theme: theme }`
  - `trackAccessUnlock(result: "success" | "failure")` → `{ event: "access_unlock", result }`
  - Every `track*` is a no-op when `window.dataLayer` is undefined (GTM not configured), so components never need to check. `gtag` still creates `dataLayer`, because the boot script is what calls it first.

- [ ] **Step 1: Write the failing tests** (jsdom, reset `window.dataLayer = []` in `beforeEach`)
  - `gtag pushes an Arguments object`: `gtag("consent","update",{})`, then `Object.prototype.toString.call(window.dataLayer[0]) === "[object Arguments]"`.
  - `updateConsent sends the mapped state`: the last entry's `[0..2]` are `"consent"`, `"update"`, `toConsentState(allowChoice)`.
  - One test per `track*` asserting the exact object, with the spec's names. For example, `trackPostView({area:"recipes",slug:"x",tags:["a","b"],title:"X",audience:"private"})` pushes `{event:"post_view",area:"recipes",slug:"x",tags:"a,b",post_title:"X",audience:"private"}`.
  - `search with zero results also pushes search_no_results`: two entries, in that order. `area: null` gives `area_filter: "all"`.
  - `theme change sets the user property`: the entries are `{event:"theme_change",theme:"dark"}` then `{user_theme:"dark"}`.
  - `track functions are no-ops without dataLayer`: `delete window.dataLayer; trackRecipePrint(...)`, then `window.dataLayer` is still undefined.
- [ ] **Step 2: Run it and see it fail.** `npx vitest run lib/analytics.test.ts`
- [ ] **Step 3: Implement `web/lib/analytics.ts`.** A private `push(entry: Record<string, unknown>)` holds the no-op guard.
- [ ] **Step 4: Run it and see it pass.**
- [ ] **Step 5: Commit.** `feat: typed dataLayer event contract`

---

### Task 3: GTM boot script, environment resolution, layout, E2E plumbing

**Files:**

- Create: `web/lib/gtm.ts`
- Test: `web/lib/gtm.test.ts`
- Modify: `web/app/layout.tsx` (render the boot script in `<head>` after `themeScript`, plus the `<noscript>` iframe at the top of `<body>`)
- Modify: `e2e/playwright.config.ts` (web env, Chromium host blocking, default storage state)
- Create: `e2e/tests/gtm.spec.ts`

**Interfaces:**

- Consumes: `consentStorageKey`, `consentVersion` (Task 1); `themeStorageKey` (`lib/theme.ts`).
- Produces:
  - `type GtmConfig = { id: string; auth?: string; preview?: string }`
  - `resolveGtm(env: Record<string, string | undefined>): GtmConfig | null`. With no `NEXT_PUBLIC_GTM_ID` it returns null. ID + auth + preview gives `{id, auth, preview}`. ID alone gives `{id}` only if `env.VERCEL_ENV === "production"`, else null. Auth without preview, or the reverse, gives null.
  - `gtmScriptUrl(config: GtmConfig): string` → `https://www.googletagmanager.com/gtm.js?id=ID` plus `&gtm_auth=…&gtm_preview=…&gtm_cookies_win=x` when an Environment is set (all URL-encoded).
  - `gtmNoscriptUrl(config): string`. The same parameters on `/ns.html`.
  - `gtmBootScript(config: GtmConfig): string`. An IIFE string, dependency-free, wrapped in try, that does the following in order:
    1. `window.dataLayer=window.dataLayer||[]; function gtag(){dataLayer.push(arguments)}`
    2. `gtag('consent','default',{all four:'denied', wait_for_update:500})`
    3. Reads `localStorage[consentStorageKey]`. If the JSON has `v===consentVersion`, it calls `gtag('consent','update',…)` with the mapped state. It repeats `toConsentState`'s rule: say so in a comment, and "change both together", as `themeScript` does.
    4. `dataLayer.push({user_theme: stored theme || 'system'})`
    5. `dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'})`, then appends an async `<script src=gtmScriptUrl(config)>`.
       Steps 3–4 each have their own try, so throwing storage still lets step 5 run.
  - `export const gtm = resolveGtm(process.env)`. The layout uses it. It's evaluated at build, since the layout is static.

- [ ] **Step 1: Write the failing unit tests** (`gtm.test.ts`)
  - `resolveGtm`: `{}` → null. `{NEXT_PUBLIC_GTM_ID:"GTM-X"}` → null. The same with `VERCEL_ENV:"production"` → `{id:"GTM-X"}`. `VERCEL_ENV:"preview"` → null. ID+AUTH+PREVIEW (any VERCEL_ENV) → all three. ID+AUTH with no PREVIEW → null.
  - `gtmScriptUrl({id:"GTM-X",auth:"a b",preview:"env-3"})` equals `https://www.googletagmanager.com/gtm.js?id=GTM-X&gtm_auth=a%20b&gtm_preview=env-3&gtm_cookies_win=x`. Live has no `gtm_` parameters.
  - Boot script (jsdom; run with `new Function(gtmBootScript(cfg))()`, then read `window.dataLayer` and `document.head` scripts):
    - `consent default is first`: entry 0 is Arguments `["consent","default",{…denied…, wait_for_update:500}]`.
    - `stored choice applied before gtm.js`: after `localStorage.consent='{"v":1,"analytics":true,"ads":false}'`, entry 1 is a consent `update` with `analytics_storage:"granted"`, and the `gtm.js` event comes after it.
    - `pushes user_theme`: with `localStorage.theme="dark"`, the dataLayer contains `{user_theme:"dark"}`. Without it, `"system"`.
    - `boot script tolerates throwing storage`: with `getItem` throwing, it doesn't throw, has no update entry, and still appends the gtm script with the expected `src`.
- [ ] **Step 2: Run it and see it fail.** `npx vitest run lib/gtm.test.ts`
- [ ] **Step 3: Implement `web/lib/gtm.ts`** and wire `layout.tsx`. When `gtm` is set, render `<script dangerouslySetInnerHTML={{ __html: gtmBootScript(gtm) }} />` after the theme script, and as the first child of `<body>` render `<noscript><iframe src={gtmNoscriptUrl(gtm)} height="0" width="0" style={{display:"none",visibility:"hidden"}} /></noscript>`. When `gtm` is null, render nothing.
- [ ] **Step 4: Run it and see it pass.**
- [ ] **Step 5: E2E plumbing** in `e2e/playwright.config.ts`:
  - In the `web` server's `env`, add `NEXT_PUBLIC_GTM_ID: "GTM-E2ETEST"`, `NEXT_PUBLIC_GTM_AUTH: "e2e"`, `NEXT_PUBLIC_GTM_PREVIEW: "env-e2e"`, with a comment that these stand in for a GTM Environment and are blocked from the network.
  - On the chromium project, add `launchOptions: { args: ["--host-resolver-rules=MAP www.googletagmanager.com ~NOTFOUND"] }`, so E2E never reaches Google.
  - At top-level `use`, add `storageState: { cookies: [], origins: [{ origin: \`http://localhost:${webPort}\`, localStorage: [{ name: "consent", value: '{"v":1,"analytics":false,"ads":false}' }] }] }`, with a comment that existing specs start with a choice already made so the card never overlaps them. Consent specs override it.
- [ ] **Step 6: Write `e2e/tests/gtm.spec.ts`.** It uses `test.use({ storageState: { cookies: [], origins: [] } })`.
  - `loads the Environment container after the consent default`: `page.goto("/")`. A `script[src*="gtm.js?id=GTM-E2ETEST"]` exists, its src contains `gtm_auth=e2e`, and `window.dataLayer[0]` is the consent default with all four denied.
  - `stored choice applied before gtm.js`: an `addInitScript` sets the consent JSON (analytics granted), then goto `/`. The first `update` entry's index is lower than the index of `{event:"gtm.js"}`.
  - Read dataLayer with `page.evaluate(() => JSON.parse(JSON.stringify((window.dataLayer ?? []).map(e => Object.prototype.toString.call(e) === "[object Arguments]" ? Array.from(e) : e))))`. Put this in a helper `readDataLayer(page)` in `e2e/tests/datalayer.ts`, which later tasks reuse.
- [ ] **Step 7: Run the full E2E suite** (`npm run test:e2e` from the repo root). Expected: all existing specs still pass, plus the new ones.
- [ ] **Step 8: Commit.** `feat: load GTM with consent default and Environment support`

---

### Task 4: Corner consent card and "Privacy choices"

**Files:**

- Create: `web/components/ConsentCard.tsx` (client)
- Create: `web/components/PrivacyChoicesButton.tsx` (client)
- Modify: `web/app/layout.tsx` (render `<ConsentCard />` in `<body>` when `gtm` is set)
- Modify: `web/components/Footer.tsx` (render `<PrivacyChoicesButton />` next to the copyright line when `gtm` is set. Import `gtm` from `lib/gtm`.)
- Test: `web/components/ConsentCard.test.tsx`, `e2e/tests/consent.spec.ts`

**Interfaces:**

- Consumes: `readConsent`, `saveConsent`, `allowChoice`, `declineChoice` (Task 1); `updateConsent` (Task 2).
- Produces: `export const openConsentEvent = "consent:open"`. `PrivacyChoicesButton` dispatches it on `window`, and `ConsentCard` listens for it.

Behaviour:

- After mount, the card is visible if and only if `readConsent()` is null. Mount state starts hidden, so the server render and first paint never show it. Returning visitors never see a flash.
- Collapsed view: the text "Okay to count your visit in Google Analytics?" and the buttons **Allow**, **Decline**, **Details**. Allow and Decline have identical styling.
- Details view: two labelled switches (`role="switch"`, `aria-checked`), _Analytics_ ("Counts which pages get read.") and _Ads_ ("There are no ads here; this stays off unless you turn it on."), plus **Save**. When opened from Privacy choices, the switches reflect the stored choice. Otherwise both are off.
- Allow, Decline or Save calls `saveConsent(choice)` and `updateConsent(choice)`, hides the card, and returns focus to the trigger if it was opened from the footer.
- It's a `role="dialog"` with `aria-label="Privacy choices"` and isn't modal: no focus trap and no backdrop. It sits `fixed bottom-4 right-4`, `max-w-xs`, using `bg-background border-border` tokens and `print:hidden`. Escape closes it without saving only when it was opened from the footer. A first-visit card needs a choice.

- [ ] **Step 1: Write the failing component tests** (jsdom, Testing Library)
  - `shows when no choice is stored` / `stays hidden when a choice is stored`
  - `Allow saves analytics-only and updates consent`: the stored JSON is `{"v":1,"analytics":true,"ads":false}`, and the last dataLayer entry is a consent `update` with `analytics_storage:"granted"`, `ad_storage:"denied"`
  - `Decline saves all denied`
  - `Details then Save with Ads on grants the ad trio`
  - `reopens from the openConsentEvent with the stored choice selected`
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement both components** and wire them into the layout and footer.
- [ ] **Step 4: Run them and see them pass.**
- [ ] **Step 5: Write `e2e/tests/consent.spec.ts`** (with storage cleared via `test.use`): `card appears on first visit`; `card stays hidden after a choice` (click Allow, reload, card not visible, and the dataLayer has an `update` before `gtm.js`); `Privacy choices reopens it` (click the footer button, the card is visible, and the Analytics switch is checked after a prior Allow); `card is usable in dark mode` (emulate dark, card visible, buttons have accessible names).
- [ ] **Step 6: Run the E2E suite.** Expected: all pass.
- [ ] **Step 7: Commit.** `feat: corner consent card with granular choices`

---

### Task 5: Post view and read depth

**Files:**

- Create: `web/components/PostAnalytics.tsx` (client)
- Modify: `web/components/PostView.tsx` (wrap `<Prose>` in `<div className="relative" data-analytics-location="post_body">` and render `<PostAnalytics key={post.slug} post={…} />` inside that wrapper)
- Test: `web/components/PostAnalytics.test.tsx`, `e2e/tests/analytics.spec.ts` (new; later tasks add to it)

**Interfaces:**

- Consumes: `PostRef`, `trackPostView`, `trackReadProgress`, `trackPostRead` (Task 2).
- Produces: `PostAnalytics({ post }: { post: PostRef })`. `PostView` builds the `PostRef` as `{ area: area.slug, slug: post.slug, tags: post.tags, title: post.title, audience: post.audiencePublic ? "public" : "private" }`.

Approach: on mount, call `trackPostView`. Render four zero-height `aria-hidden` sentinels, absolutely positioned at `top: 25% / 50% / 75% / 100%` of the wrapper. One `IntersectionObserver` fires `trackReadProgress` for each sentinel the first time it intersects, then unobserves it. The 100% sentinel also fires `trackPostRead`. Track the fired thresholds in a `useRef<Set>`. The `key={post.slug}` remount is what resets everything on client navigation.

- [ ] **Step 1: Write the failing component tests.** Mock `IntersectionObserver` with a controllable fake that exposes `trigger(target)`.
  - `pushes post_view once on mount` with the `audience` value
  - `fires each threshold once`: trigger the 50% sentinel twice, and exactly one `post_read_progress` with `percent:50` is pushed
  - `100% also pushes post_read`
  - `resets on slug change`: rerender with a different `key`/slug, and a second `post_view` plus fresh thresholds fire
- [ ] **Step 2: Run them and see them fail.** **Step 3: Implement.** **Step 4: Run them and see them pass.**
- [ ] **Step 5: E2E in `analytics.spec.ts`**
  - `public Post pushes post_view with audience public`: goto a public fixture Post and find a `post_view` entry with the right `area`/`slug`/`audience:"public"`.
  - `scrolling to the end pushes post_read`: scroll to the bottom, then `post_read` is present and `post_read_progress` percents are `[25,50,75,100]`, each once.
  - `client navigation fires a new post_view`: from an area list, click a Post, go back, click another, and there are two `post_view` entries with different slugs.
  - `Private Post pushes audience private and no Client identifiers`: unlock as in `private-hygiene.spec.ts`, goto `/training/fixture-alex-plan`, find `post_view` with `audience:"private"`, and check that `JSON.stringify(dataLayer)` contains neither `clientAlex` (the ULID from `../stack`) nor the issued code. (The Post's title does reach GA by design, as spec §2 says. Don't assert on it.)
- [ ] **Step 6: Run the E2E suite.** **Step 7: Commit.** `feat: post view and read-depth events`

---

### Task 6: Outbound link clicks

**Files:**

- Create: `web/components/OutboundLinkTracker.tsx` (client, renders null). Rendered once in `layout.tsx` when `gtm` is set.
- Modify: `web/components/SocialNav.tsx` (root `data-analytics-location="social_nav"`), `web/components/InstagramFeed.tsx` (root `data-analytics-location="instagram_feed"`). `post_body` was added in Task 5.
- Create: `web/lib/outbound.ts`, `web/lib/outbound.test.ts`

**Interfaces:**

- Consumes: `trackOutboundClick` (Task 2).
- Produces: `outboundLink(anchor: HTMLAnchorElement, siteHost: string): { url: string; domain: string; text: string; location: string } | null`. Returns null unless the protocol is `http:`/`https:` and `hostname !== siteHost`, so subdomains count as outbound. `text` is the trimmed `textContent`, falling back to `aria-label`, truncated to 100 chars. `location` comes from the closest `[data-analytics-location]`, else `"other"`.

The tracker adds one capture-phase `click` listener on `document`, finds `event.target.closest("a[href]")`, and calls `outboundLink(a, location.hostname)`, tracking the result when it's non-null. Note: `MakeLinks` links are internal, so the spec's mention of it produces no events. That's expected.

- [ ] **Step 1: Write the failing tests** for `outboundLink`: an internal link gives null; `mailto:` gives null; `tel:` gives null; `https://github.com/x` inside `[data-analytics-location=social_nav]` gives `{domain:"github.com", location:"social_nav"}`; `https://cdn.stonelasley.com/a` with siteHost `stonelasley.com` is outbound; an icon link with no text uses `aria-label`; a link with no location ancestor gives `"other"`.
- [ ] **Step 2: Run them and see them fail.** **Step 3: Implement** `outbound.ts` and the tracker. **Step 4: Run them and see them pass.**
- [ ] **Step 5: E2E (`analytics.spec.ts`)** `outbound click from the footer social nav`: route-abort the GitHub URL, click the GitHub link with modifiers so the page stays, and an `outbound_click` entry has `location:"social_nav"`.
- [ ] **Step 6: Commit.** `feat: outbound click events`

---

### Task 7: Search events

**Files:**

- Modify: `web/components/SearchPalette.tsx`
- Test: `e2e/tests/analytics.spec.ts` (palette search behaviour already has E2E coverage in `palette.spec.ts`, so assert the events there)

**Interfaces:**

- Consumes: `trackSearch`, `trackSearchResultClick` (Task 2).

Approach: call `trackSearch({ term, area, resultCount: data.results.length })` in the same `.then` that calls `setResult({ term, area, data })`, after the abort check, so aborted or stale responses push nothing. In `go(item)`, when the item is a search hit (not "All results" or a latest Post), call `trackSearchResultClick({ term, area: hit.area, slug: hit.slug, position: index + 1 })`. Add the hit's index to the `Item` type as an optional `hit?: { area; slug; position }`, so `go` doesn't need to look it up.

- [ ] **Step 1: Write the failing E2E tests**
  - `a settled query pushes one search`: open the palette, type a fixture term character by character, wait for results, and there's exactly one `search` entry with that `search_term` and the right `result_count`.
  - `zero results also pushes search_no_results`: type `zzzzqqq` and both events are present.
  - `stale response pushes nothing`: type two characters, then immediately a third, and no `search` entry for the two-character term exists. If timing makes this flaky, assert that every `search` entry's `search_term` matches a result set that was rendered.
  - `choosing a hit pushes search_result_click with position 1`.
- [ ] **Step 2: Run them and see them fail.** **Step 3: Implement.** **Step 4: Run them and see them pass.** Also run `palette.spec.ts` and `search.spec.ts`.
- [ ] **Step 5: Commit.** `feat: search events from the palette`

---

### Task 8: Recipe print, watch filter, theme change, access unlock

**Files:**

- Modify: `web/components/PrintButton.tsx`. It takes `{ slug, title }` props. Find its caller (`rg -n "PrintButton" web`) and pass them. It calls `trackRecipePrint` before `window.print()`.
- Modify: `web/components/WatchIndex.tsx`. In `setFilter`, after computing the next params, call `trackWatchFilter({ type: name, value, resultCount })`, where `resultCount` is `posts.filter(…matchesWatchFilters(watch, nextFilters)).length`. Skip it when `value` is empty (clearing a filter).
- Modify: `web/lib/theme.ts`. `chooseTheme` calls `trackThemeChange(theme)`.
- Create: `web/components/AccessUnlockEvent.tsx` (client). `({ result }: { result: "success" | "failure" })` calls `trackAccessUnlock(result)` once in an effect.
- Modify: `web/app/access/page.tsx`. Render `<AccessUnlockEvent result="success" />` when `unlocked`, and `result="failure"` when `error`. Pass nothing else: not `clientName`.
- Test: `web/lib/theme.test.ts` (new) and `e2e/tests/analytics.spec.ts`

- [ ] **Step 1: Write the failing tests**
  - Unit: `chooseTheme pushes theme_change and user_theme` (jsdom, `window.dataLayer=[]`, stub `matchMedia`).
  - E2E: `print pushes recipe_print` (stub `window.print` with an init script, click "Print recipe" on a fixture Recipe); `watch filter pushes watch_filter with result_count` (pick a make on `/watches`); `theme toggle pushes theme_change`; `failed unlock pushes access_unlock failure` (submit a bad code); `successful unlock pushes success and nothing identifying` (the flow from `private-hygiene.spec.ts`: an `access_unlock` entry with `result:"success"`, and the serialized dataLayer contains neither the client's display name from `e2e/fixtures/content/_clients.yaml` nor the code).
- [ ] **Step 2: Run them and see them fail.** **Step 3: Implement.** **Step 4: Run them and see them pass,** then the full `npm run test` and `npm run test:e2e`.
- [ ] **Step 5: Commit.** `feat: recipe print, watch filter, theme and unlock events`

---

### Task 9: Setup guide and project docs

**Files:**

- Create: `docs/gtm.md`
- Modify: `CLAUDE.md` (Environment Variables: add the three GTM vars and the production-only rule. Change the Analytics line to "Vercel Web Analytics plus GTM → GA4; see `docs/gtm.md`". Add a Gotcha: "`gtmBootScript` repeats `toConsentState`'s rule; change both together.")
- Modify: `web/.env.example` if it exists (`ls web/.env*`). Add the three vars, commented.

Content of `docs/gtm.md`, in this order, written as instructions to Stone (the spec's §5 is the checklist):

1. **GA4**: create the property and web data stream. In Enhanced Measurement, turn **off** scrolls, outbound clicks and site search; leave page views on with "page changes based on browser history events" enabled.
2. **GTM container and Environments**: create the container. Under Admin → Environments, create "Vercel Preview" and "Local". Then the variable matrix: Vercel Production gets `NEXT_PUBLIC_GTM_ID` only. Vercel Preview gets the ID plus Preview's auth/preview. `web/.env.local` gets the ID plus Local's auth/preview. These come from the Environment's "Get snippet" URL (`gtm_auth`, `gtm_preview`).
3. **Container build**: a Google tag with the measurement ID, firing on Initialization – All Pages, with consent settings left to built-in checks. One Data Layer Variable per parameter in the §4 table, listed. One Custom Event trigger per event name. GA4 Event tags, showing both approaches (one tag per event, or one tag named `{{Event}}` firing on a regex trigger `^(post_view|…)$` with a shared parameter list). Recommend one tag per event for learning. A user property `user_theme` from a DLV.
4. **GA4 custom dimensions**: event-scoped `area`, `slug`, `tags`, `percent`, `audience`, `location`, `link_domain`, `filter_type`, `filter_value`, `result`, `area_filter`, `position`. User-scoped `user_theme`. Mark `post_read` as a key event.
5. **Testing loop**: Tag Assistant Preview against `npm run dev` with Local's vars. Check Consent state before and after the card in Tag Assistant's Consent tab. Publish to Vercel Preview, test a preview deploy, then publish Live.
6. **Rules**: never put a Client's name in a Private Post title or slug, because GA collects both automatically. Search terms are what visitors typed. The event contract lives in `web/lib/analytics.ts`; change it and this guide together.

- [ ] **Step 1: Write `docs/gtm.md`.** Check every event and parameter name against `web/lib/analytics.ts` (`rg -o 'event: "[a-z_]+"' web/lib/analytics.ts`).
- [ ] **Step 2: Update `CLAUDE.md`** (and `.env.example` if present).
- [ ] **Step 3: Run `npm run lint && npm run type-check && npm run test` from the repo root.** Expected: clean.
- [ ] **Step 4: Commit.** `docs: GTM and GA4 setup guide`
