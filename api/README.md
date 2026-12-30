# api

The .NET API: the only reader and writer of Cloudflare data (ADR 0001). It reaches D1 through the Worker data proxy in `../worker`, authenticating with a bearer secret.

| Project              | Role                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------- |
| `src/Domain`         | Domain model: Post, Content Area, and Markdown frontmatter parsing                      |
| `src/Application`    | Use cases and the ports they need, such as `ID1Database`                                |
| `src/Infrastructure` | Adapters for those ports, such as the Worker client                                     |
| `src/Api`            | ASP.NET Core host. `/health` is healthy only when a query reaches D1 through the Worker |
| `src/Cli`            | Admin CLI (`sl`): `health`, `ingest <dir>`. Calls the API, never the Worker             |
| `src/AppHost`        | Aspire: runs the Worker, the API and `next dev` together                                |

## Run everything locally

```bash
npm install                                  # from the repo root, once
dotnet run --project api/src/AppHost         # Worker on :8787, API on :5180, web on an Aspire-assigned port
```

The AppHost hands the same `worker-secret` parameter to the API and the Worker, and the `ingest-token` parameter to the API. They default to `local-dev-secret` and `local-ingest-token` in `appsettings.json`.

## Endpoints

| Route                                 | Auth                                                   | Does                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`                         | none                                                   | Healthy only when `SELECT 1` reaches D1 through the Worker                                                                                                                                                                                                                                                                                                                                                       |
| `GET /areas/{area}`                   | none                                                   | `{ slug, intro }`: the area's intro Markdown, or null                                                                                                                                                                                                                                                                                                                                                            |
| `GET /areas/{area}/posts`             | none                                                   | Public, published Posts in a Content Area, newest first                                                                                                                                                                                                                                                                                                                                                          |
| `GET /areas/{area}/posts/{slug}`      | none                                                   | One published Post with its Markdown body (and `recipe` or `watch` typed core). Private Posts need `X-Access-Session`, checked against the grant on every request                                                                                                                                                                                                                                                |
| `GET /areas/watches/facets`           | none                                                   | `{ makes, modelNames, decades }` across public Watches, for the index filters                                                                                                                                                                                                                                                                                                                                    |
| `GET /posts/latest?area=&limit=`      | none                                                   | The newest public, published Posts (limit 1 to 50, default 5), across areas or within one                                                                                                                                                                                                                                                                                                                        |
| `GET /search?q=&area=`                | none                                                   | Keyword search (FTS5, weighted bm25 from `Search:Bm25`) over public, published Posts: `{ query, area, results: [{ id, title, slug, area, date, excerpt: [{ text, match }] }], counts: { area: n } }`. Query words are escaped and OR-joined                                                                                                                                                                      |
| `POST /ask`                           | none (per reader and site-wide limits, via the Worker) | `{ question, area? }` → `{ question, answered, answer, sources: [{ number, id, title, slug, area }] }`. Answered by Azure OpenAI from public Posts' chunks at or above the cosine floor, citing `[n]`; `answered: false` when none is close or the answer cites none (ADR 0005). Question 1 to 300 characters; the reader's IP comes in `X-Visitor-Ip`. 429 when a limit is reached or the model is over its own |
| `POST /access/exchange`               | none (Turnstile, 10/min per IP)                        | `{ code, turnstileToken }` → `{ session, clientName }`; any failure is the same 401                                                                                                                                                                                                                                                                                                                              |
| `POST /access/setup`                  | none (Turnstile, same limit)                           | `{ token, email, code, turnstileToken }` → `{ session, clientName, maxAgeSeconds }` from an invite or reset link. 400 `{ error, minLength }` says what to fix                                                                                                                                                                                                                                                    |
| `POST /access/sign-in`                | none (Turnstile, same limit)                           | `{ email, code, turnstileToken }` → as setup; any failure is the same 401. Five wrong codes lock the login for 15 minutes                                                                                                                                                                                                                                                                                        |
| `POST /access/reset`                  | none (Turnstile, same limit)                           | `{ email, turnstileToken }`: emails a reset link if the address has a login. Always 202                                                                                                                                                                                                                                                                                                                          |
| `GET /owner/clients`                  | the owner's `X-Access-Session`                         | Every Client with their access status, and every Private Post. 404 for anyone else, as for the two below                                                                                                                                                                                                                                                                                                         |
| `POST /owner/clients/{ulid}/invites`  | the owner's `X-Access-Session`                         | `{ clientId, link, expiresAt }`: a one-use link that works for 7 days, replacing any open one                                                                                                                                                                                                                                                                                                                    |
| `DELETE /owner/clients/{ulid}/access` | the owner's `X-Access-Session`                         | End a Client's access: login, Access Code and open invite                                                                                                                                                                                                                                                                                                                                                        |
| `POST /admin/clients/{ulid}/invites`  | admin token                                            | The same invite, for the owner's first login                                                                                                                                                                                                                                                                                                                                                                     |
| `POST /admin/clients/{ulid}/codes`    | admin token                                            | `{ email }` → `{ clientId, code, link }`: emails the Client a one-click link to a new Access Code, then stores only its hash and revokes any earlier one. 400 for a missing or malformed address; 502 if the email didn't send (nothing changes)                                                                                                                                                                 |
| `DELETE /admin/clients/{ulid}/codes`  | admin token                                            | End a Client's access: login, Access Code and open invite                                                                                                                                                                                                                                                                                                                                                        |
| `POST /ingest/manifest`               | ingest token                                           | `{ posts: { ulid: hash }, intros?: { area: markdown }, clients?: yaml, makes?: yaml, foods?: yaml }` → `{ runId, requested }`, new or changed IDs. `?dryRun=true`, `?includeDrafts=true`                                                                                                                                                                                                                         |
| `PUT /ingest/runs/{run}/posts/{ulid}` | ingest token                                           | `{ markdown, images?: [{ path, content (base64) }] }`: parses, validates, stores referenced images in R2 under content-hash keys, rewrites their links, and stages one requested Post. 400 lists every error                                                                                                                                                                                                     |
| `POST /ingest/runs/{run}/commit`      | ingest token                                           | Validates the set (slugs unique per area), then in one transaction upserts staged Posts and deletes Posts missing from the manifest. Returns `{ dryRun, upserted, deleted }`; a dry run writes no Posts                                                                                                                                                                                                          |

The ingest token (`Ingest__Token`) and the admin token (`Admin__Token`) are separate bearer tokens, and neither is the Worker secret. `Access__SessionKey` signs Client sessions.

## Logins

Clients set up their own login from an invite link (ADR 0010). The owner creates links on the site's `/clients` page. His own first login, once per environment, starts from the CLI:

```bash
SL_API_URL=… SL_ADMIN_TOKEN=… dotnet run --project api/src/Cli -- invite <client-ulid>
```

It prints `<Access__SiteUrl>/access/setup#invite=…`. `_clients.yaml` must mark that Client `owner: true` first.

## Access Codes

Kept until every Client has a login.

```bash
SL_API_URL=… SL_ADMIN_TOKEN=… dotnet run --project api/src/Cli -- issue <client-ulid> <email>
SL_API_URL=… SL_ADMIN_TOKEN=… dotnet run --project api/src/Cli -- revoke <client-ulid>
```

`sl issue` emails the Client a link that unlocks the site in one click, `<Access__SiteUrl>/access#code=XXXX-…`, with the code written out as a fallback. It then prints the code on the first line, the link on the second, and `Sent to <email>.` The code is printed once and only its hash is stored. The code rides in the URL's fragment, which browsers never send, so it stays out of request logs, analytics and Referer headers. On `/access`, `AccessCodeFromLink` moves it into the form and submits it (after Turnstile, when there's a widget).

The email goes first. Only once Resend accepts it does the API store the new code and revoke the earlier one, so a failed send prints nothing, changes nothing, and the Client's current code keeps working. The address isn't stored anywhere (not D1, not `_clients.yaml`, not logs), so re-issuing means giving it again.

| Setting                      | What it is                                                                                                              |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `Resend__ApiKey`             | Resend API key. Without it, issuing answers 502                                                                         |
| `Resend__From`               | The sender, on the domain verified in Resend, e.g. `Stone Lasley <access@stonelasley.com>`                              |
| `Access__SiteUrl`            | The site links point at. The deploy sets it to the environment's own site; the AppHost and E2E set it to the local site |
| `Resend__Fake`               | `true` accepts every email without sending it (AppHost, E2E). Never set in a deployed environment                       |
| `Access__ExchangesPerMinute` | Code exchanges allowed per IP per minute, default 10. E2E raises it: all its exchanges come from the one Next server    |

Codes are per environment: each has its own D1, so a production code doesn't work on preview.

## Ingest a directory of Posts

```bash
SL_API_URL=http://localhost:5180 SL_INGEST_TOKEN=local-ingest-token \
  dotnet run --project api/src/Cli -- ingest e2e/fixtures/content [--dry-run] [--include-drafts]
```

The manifest is the whole content set: any stored Post missing from it is deleted. `_areas/{area}.md` files are sent as Content Area intros, and nothing under a `_` folder is read as a Post. `sl ingest` refuses an empty directory for that reason. Without `--include-drafts`, `status: draft` Posts are not stored, and a published Post turned Draft is removed.

On macOS the first run asks for Keychain access to the ASP.NET Core dev certificate. Choose "Always Allow", or the AppHost exits with `User canceled the operation`.

## Run the API alone

```bash
Worker__BaseUrl=http://127.0.0.1:8787 Worker__Secret=local-dev-secret Ingest__Token=local-ingest-token \
  dotnet run --project api/src/Api
```

## Tests

```bash
dotnet test api/tests/Domain.UnitTests       # pure domain logic
dotnet test api/tests/Api.FunctionalTests    # API in WebApplicationFactory against a real `wrangler dev`
```

The functional tests start their own `wrangler dev` on a free port, with migrations applied to a throwaway local D1. Run `npm install` at the root first so `wrangler` is available.

Vectorize and Workers AI have no local simulation. Most tests use the API's in-process vector fake; `VectorSearchTests` and `VectorIndexMaintenanceTests` bind them remotely to the `posts-v1-ci` index, in a namespace per run that's deleted by id afterwards. That needs a Cloudflare login (`wrangler login` locally, `CLOUDFLARE_API_TOKEN` in CI). Without one, set `SL_FAKE_VECTORS=1`: the Worker runs `--local` and those tests are skipped, as on fork PRs.

### Search eval

`SearchEvalTests` measures search quality: it ingests the frozen corpus in `tests/Api.FunctionalTests/SearchEval/corpus/` into the ci index, runs the graded queries in `queries.json` through `/search` in every mode, and gates on nDCG@5 against `scores.json` (ADR 0004). It is `[Explicit]`, so the ordinary run skips it. The Search Eval workflow runs it on PRs that touch the API or Worker, and nightly. It needs the real index, so it fails rather than skipping under `SL_FAKE_VECTORS=1`.

```bash
dotnet test tests/Api.FunctionalTests --filter TestCategory=SearchEval
SL_EVAL_WRITE_SCORES=1 dotnet test tests/Api.FunctionalTests --filter TestCategory=SearchEval  # accept a deliberate change as the new baseline
```

`SL_EVAL_REPORT_DIR` sets where the report, scores and status file land (default: the test run's work directory). The corpus is public: `CorpusTests` fails if a snapshot Post isn't public and published.

The same run scores "Ask" answers on the seeded corpus (`SearchEvalTests.Answers.cs`): every query in `queries.json` goes through `/ask` with the real model, and `answer-eval-report.md` gives, per query type, how many questions were answered, how many answers cite a judged Post (grounded), the share of each answer's citations that are judged (precision), and how many of the 'none' queries were refused, then lists every answer. It only reports, never gates (ADR 0005). It needs `AzureOpenAI__Endpoint` and `AzureOpenAI__ApiKey`; without them it is inconclusive and the search eval still runs.
