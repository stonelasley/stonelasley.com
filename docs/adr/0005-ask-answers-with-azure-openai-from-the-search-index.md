---
status: accepted
date: 2026-12-18
---

# "Ask" answers with Azure OpenAI, from the search index, and refuses before the model when nothing is close

"Ask my site" (#30) answers a reader's question from public Posts. It retrieves through the vector leg's index and its 0.7 cosine floor (ADR 0004): the nearest chunks at or above the floor, at most eight, go to the model as numbered Posts. If no chunk clears the floor, the API refuses without calling the model. The model is `gpt-4o-mini` on the Azure OpenAI resource `oai-stonelasley`, in `rg-proof-of-concepts` beside the API, called by the API over REST. It must cite each claim as `[n]`. The API drops any marker that names a Post it wasn't given, and an answer left citing nothing becomes a refusal too. The Worker rate-limits questions per visitor and for the whole site: 4 and 8 a minute in production, 2 and 2 on preview.

The issue planned generation on Workers AI through the Worker. We chose Azure OpenAI instead, for answer quality. The API calls it directly, because the Worker exists to reach Cloudflare's bindings (ADR 0001), and Azure isn't one of them.

## Considered Options

- **Workers AI (Llama 3.1 8B) through the Worker.** It fits the original plan and the free tier, but its answers and citation-following are weaker than `gpt-4o-mini`'s.
- **Let the model decide when to refuse.** It catches partial answers, but the outcome is nondeterministic and every off-topic question costs a call. The cosine floor already says "nothing is close", and it's testable.
- **The Azure OpenAI resource in FreshByte's subscription.** It's FreshByte's bill and tenant, not this site's.
- **Rate limiting in ASP.NET.** With Container Apps scaling replicas, an in-memory limiter is per replica. The Worker's binding is shared.

## Consequences

- The API won't start in a deployed environment without `AzureOpenAI__ApiKey` (GitHub secret `AZURE_OPENAI_API_KEY`). Local dev and E2E use `Ask__Fake=true`, a fixed answer citing the closest Post.
- Answers use only the vector leg. A question that keyword search would match but whose chunks score below the floor is refused. Revisit if the eval shows exact-reference questions ("116610") being refused.
- The deployment's 10,000 tokens a minute cover about nine questions, since Azure counts each prompt plus its 300 `max_tokens`, and production, preview and the answer eval all share it. That capacity is the hard cap on spend, whatever happens to the Worker's limits. Production's site-wide 8 and preview's 2 roughly fill it, so in normal use the Worker refuses first; when the model is busy anyway, `/ask` answers 429, as it does for its own limits. The answer eval takes most of the deployment for about five minutes a run (nightly, and on PRs that touch the API), so production may answer 429 then. Raising capacity costs nothing until it's used, but it raises the cap on spend with it.
- The site sends the reader's IP as `X-Visitor-Ip`, because otherwise every reader would share the site server's IP. Anyone calling the API directly can set that header, so the site-wide limit, and behind it the model's capacity, is what bounds cost.
- Answer quality is measured, not gated. The search eval's run also asks its graded queries through `/ask` and reports, per query type, how often an answer cites a judged Post and how often the 'none' queries are refused. Answers vary from run to run, and with five 'none' queries one flip moves the refusal rate by 0.2, so a quality gate would fail PRs on noise. Add one once the query set is large enough to hold a baseline.
