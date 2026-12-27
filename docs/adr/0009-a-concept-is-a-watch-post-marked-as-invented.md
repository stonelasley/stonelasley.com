---
status: accepted
date: 2026-12-26
---

# A Concept is a Watch Post marked as invented

Stone imagines watches that real makes never built, such as a Rolex in bronze, and gives them made-up references. Each one is a Watch Post with `concept: true`, in the same grid as the real References. `basedOn` optionally names the real Reference it starts from.

Its reference looks real and its images are photorealistic, so ingest rejects a Concept that could pass for a real watch: the title must contain the word "Concept", it needs a (made-up) `reference`, and it can't have production years. The title rule does most of the work. Lists, search, feeds, link previews, structured data and the passages Ask answers from all show the title, so none of them needs its own label.

## Considered Options

- **A separate route and list.** Rejected: it repeats the grid, the make filter and the make links for what is another kind of Watch.
- **In Watches, hidden until a reader filters for them.** Rejected: few readers would find them.
- **Add "(Concept)" to the title wherever it's shown.** Rejected: every surface that shows a title would have to remember to, and the search index and Ask would still store the bare one.

## Consequences

- The Watches index has a Real / Concept filter, shown once a Concept exists. Make Posts count as real.
- A make's Concepts are listed under their own heading on its Make Post and on its other Concepts. A real Reference's page never lists them.
- Ask is told which Posts are Concepts and to say so when it uses one.
- `basedOn` without `concept: true` fails ingest, so a forgotten flag can't publish a Concept as real.
- No migration: the Watch is stored as JSON, and one stored without the field isn't a Concept.
