# stonelasley.com addendum: /pr-review

- `npm run build` needs a live API (`web/scripts/warm-api.mjs` waits on `API_URL/health`), so it is
  not the build check; `npm run type-check` is.
- A diff touching `api/` also needs the .NET half of `.github/workflows/pr-gate.yml`:
  `dotnet format whitespace api/StoneLasley.slnx --verify-no-changes`, the `style`/`analyzers`
  checks at `--severity warn`, `dotnet test api/tests/Domain.UnitTests`, and
  `SL_FAKE_VECTORS=1 dotnet test api/tests/Api.FunctionalTests --filter "TestCategory!=LiveVectors&TestCategory!=SearchEval"`.
- `npm run test:e2e` starts the Worker (`wrangler dev`), the API and `next start`. Run it when the
  box has .NET and Playwright's Chromium (`npx -w e2e playwright install chromium`).
- **E2E waiver (repo-specific):** when the box cannot run `test:e2e`, record `e2e=waived` only if the
  `PR Gate` check (`.github/workflows/pr-gate.yml`, which runs `npm run test:e2e`) succeeded on the
  PR's current head SHA. The marker summary says "E2E waived: PR Gate ran it on <sha>; not run on the
  merge here". PR Gate pending or failed → no waiver: wait, or post the failure as blocking.
- E2E fixtures in `e2e/fixtures/content/` must be made-up content: this repo is public.
