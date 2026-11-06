---
status: accepted
---

# "Ask" answers with Azure OpenAI, from the search index, and refuses before the model when nothing is close

"Ask my site" (#30) answers a reader's question from public Posts. It retrieves through the vector leg's index and its 0.7 cosine floor (ADR 0004): the nearest chunks at or above the floor, at most eight, go to the model as numbered Posts. If no chunk clears the floor, the API refuses without calling the model. The model is `gpt-4o-mini` on the Azure OpenAI resource `oai-stonelasley`, in `rg-proof-of-concepts` beside the API, called by the API over REST. It must cite each claim as `[n]`. The API drops any marker that names a Post it wasn't given, and an answer left citing nothing becomes a refusal too. The Worker rate-limits questions: 10 a minute per visitor and 60 a minute for the whole site.

The issue planned generation on Workers AI through the Worker. We chose Azure OpenAI instead, for answer quality. The API calls it directly, because the Worker exists to reach Cloudflare's bindings (ADR 0001), and Azure isn't one of them.

## Considered Options

- **Workers AI (Llama 3.1 8B) through the Worker.** It fits the original plan and the free tier, but its answers and citation-following are weaker than `gpt-4o-mini`'s.
- **Let the model decide when to refuse.** It catches partial answers, but the outcome is nondeterministic and every off-topic question costs a call. The cosine floor already says "nothing is close", and it's testable.
- **The Azure OpenAI resource in FreshByte's subscription.** It's FreshByte's bill and tenant, not this site's.
- **Rate limiting in ASP.NET.** With Container Apps scaling replicas, an in-memory limiter is per replica. The Worker's binding is shared.

## Consequences

- The API won't start in a deployed environment without `AzureOpenAI__ApiKey` (GitHub secret `AZURE_OPENAI_API_KEY`). Local dev and E2E use `Ask__Fake=true`, a fixed answer citing the closest Post.
- Answers use only the vector leg. A question that keyword search would match but whose chunks score below the floor is refused. Revisit if the eval shows exact-reference questions ("116610") being refused.
- The site sends the reader's IP as `X-Visitor-Ip`, because otherwise every reader would share the site server's IP. Anyone calling the API directly can set that header, so the site-wide limit is what bounds cost.
- Answer quality isn't measured yet. The search eval's graded queries are the starting point for an answer eval: 'none' queries must refuse, and answerable ones must cite a judged Post.
