# stonelasley.com addendum: /pr-review

- `npm run build` needs a live API (`web/scripts/warm-api.mjs` waits on `API_URL/health`), so it is
  not the build check; `npm run type-check` is.
- A diff touching `api/` also needs the .NET half of `.github/workflows/pr-gate.yml`:
  `dotnet format whitespace api/StoneLasley.slnx --verify-no-changes`, the `style`/`analyzers`
  checks at `--severity warn`, `dotnet test api/tests/Domain.UnitTests`, and
  `SL_FAKE_VECTORS=1 dotnet test api/tests/Api.FunctionalTests --filter "TestCategory!=LiveVectors&TestCategory!=SearchEval"`.
- `npm run test:e2e` starts the Worker (`wrangler dev`), the API and `next start`. If the box lacks
  .NET or Playwright's Chromium (`npx -w e2e playwright install chromium`), say so in the marker
  summary rather than recording `e2e=pass`.
- E2E fixtures in `e2e/fixtures/content/` must be made-up content: this repo is public.
