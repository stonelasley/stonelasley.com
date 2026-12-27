# stonelasley.com

Stone C. Lasley's personal website: development work, plus recipes, mechanical watches and training. Some Posts are private, shared with coaching clients through an Access Code.

It's also an experiment. AI agents write all of the code, and Stone provides the vision, requirements and judgment. The site documents itself at [stonelasley.com/lab](https://stonelasley.com/lab).

## Architecture

![Architecture: the browser reads from a Next.js site on Vercel, which reads from a .NET API on Azure Container Apps, which reaches Cloudflare D1, R2, Vectorize and Workers AI through a Worker. Posts are ingested from a private content repo by GitHub Actions.](docs/images/architecture.svg)

- **The API is the only gateway to the data.** The site never talks to Cloudflare's data services itself, apart from browsers loading Post images straight from R2 ([ADR 0001](docs/adr/0001-dotnet-api-is-the-single-gateway-to-cloudflare.md)).
- **Public pages are static.** They're prerendered from the API at build time, and again when an ingest changes something. Search, Ask and Private Posts call the API per request.
- **Content lives elsewhere.** Posts are Markdown files in a private repo, and merging there publishes them ([ADR 0002](docs/adr/0002-posts-authored-as-markdown-in-a-private-content-repo.md)).

| Layer   | Built with                                                                        |
| ------- | --------------------------------------------------------------------------------- |
| Site    | Next.js 16, React 19, TypeScript, Tailwind CSS 4, Zod, Shiki                      |
| API     | .NET 10, ASP.NET Core, Aspire for local orchestration                             |
| Data    | Cloudflare Workers, D1, R2, Vectorize, Workers AI                                 |
| Hosting | Vercel (site), Azure Container Apps (API), Cloudflare (data)                      |
| Testing | Vitest, Playwright, .NET unit and functional tests, a scored search-quality suite |

The reasoning behind these choices is in the [decision records](docs/adr).

## How it gets built

![Creation process: Stone sets direction; agents write the issue, plan it, and build it test first; GitHub Actions checks it and deploys a preview; agents review and fix; Stone judges and merges; GitHub Actions ships to production.](docs/images/creation-process.svg)

1. **Direction.** Stone decides what's worth building and what good looks like.
2. **Issue, spec and plan.** Agents turn that into a GitHub issue with acceptance checks. Work that goes through the issue pipeline also gets a spec, plan and task list in [`docs/specs`](docs/specs).
3. **Build.** An agent writes the tests, then the code, and opens a pull request.
4. **Check and preview.** The PR Gate runs lint, types, unit, functional and end-to-end tests. Search Eval scores ranking when the API or Worker changes. Changes to the app also deploy to a preview environment.
5. **Review and fix.** Agents work through review findings, failed checks and merge conflicts.
6. **Merge.** Stone makes the call. A merge to `master` deploys migrations, Worker, API and site in order, then runs smoke tests ([`docs/deploy.md`](docs/deploy.md)).

The agents' instructions are in the repo too: [`CLAUDE.md`](CLAUDE.md), [`GLOSSARY.md`](GLOSSARY.md), [`.agents/skills`](.agents/skills) and [`.factory`](.factory).

## Features

- Four Content Areas: Recipes, Watches, AI & Development, and Training
- Keyword and semantic search, and "Ask", which answers questions from public Posts and cites them
- Recipes that scale by batch, switch units and show macros per serving
- Watch filters, Concepts (imagined watches, labelled as such), and links between a make and its References
- Private Posts, unlocked by an emailed link
- Light, dark and system themes
- RSS (`/feed.xml`), JSON Feed (`/feed.json`), a sitemap and structured data

## Repository layout

| Path                    | What's there                                                      |
| ----------------------- | ----------------------------------------------------------------- |
| [`web/`](web)           | Next.js site                                                      |
| [`api/`](api/README.md) | .NET API, the `sl` CLI and the Aspire AppHost                     |
| [`worker/`](worker)     | Cloudflare Worker data proxy and D1 migrations                    |
| [`e2e/`](e2e)           | Playwright end-to-end and smoke tests, with made-up fixture Posts |
| [`docs/`](docs)         | Decision records, specs, and deploy, content and analytics guides |

`web`, `worker` and `e2e` are npm workspaces. `api` is a separate .NET solution.

## Run it locally

You need Node.js 22, the .NET 10 SDK and a Cloudflare login (`npx wrangler login`), because Vectorize and Workers AI have no local simulation.

```bash
npm install
dotnet run --project api/src/AppHost
```

That starts the Worker, the API (`http://localhost:5180`) and the site. The site's address is in the Aspire dashboard, whose link is printed in the terminal.

The database starts empty. With the stack running, load the fixture Posts from a second terminal:

```bash
SL_API_URL=http://localhost:5180 SL_INGEST_TOKEN=local-ingest-token \
  dotnet run --project api/src/Cli -- ingest e2e/fixtures/content
```

An ingest is a full set: it deletes stored Posts that aren't in the directory.

To run only the site against an API that's already up, set `API_URL` in `web/.env.local` and use `npm run dev`. [`api/README.md`](api/README.md) covers the API's endpoints, settings and Access Codes.

## Commands

Run these from the repo root.

| Command                                  | Does                                                |
| ---------------------------------------- | --------------------------------------------------- |
| `npm run dev`                            | Site only, in development mode                      |
| `npm run build`                          | Production build of the site; needs the API running |
| `npm run lint`                           | ESLint                                              |
| `npm run format:check`                   | Prettier (`npm run format` to fix)                  |
| `npm run type-check`                     | TypeScript, all workspaces                          |
| `npm run test -- --run`                  | Site unit tests, once                               |
| `npm run test:e2e`                       | Playwright; starts its own Worker, API and site     |
| `dotnet test api/tests/Domain.UnitTests` | API domain tests ([the rest](api/README.md#tests))  |

## Docs

- [Deploying](docs/deploy.md): stages, secrets, environments and rollback
- [Writing content](docs/content-repo.md): frontmatter, makes, foods and publishing
- [Analytics and consent](docs/gtm.md)
- [Glossary](GLOSSARY.md): what Post, Client, Make and the other terms mean here

## Contact

[stonelasley.com](https://stonelasley.com) · [@stonelasley](https://github.com/stonelasley) · website@lasley.io

All rights reserved.
