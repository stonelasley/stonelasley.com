import http from "node:http";
import https from "node:https";
import { z } from "zod";
import { contentAreas, type AreaSlug } from "./areas";

// The site reads content only from the .NET API (ADR 0001), at build time for public pages.

// What the Watches index shows and filters on.
const watchSummarySchema = z.object({
  make: z.string(),
  reference: z.string().nullable(), // null for a Make Post
  modelName: z.string().nullable(),
  decades: z.array(z.number()), // 1980 for the 1980s
  concept: z.boolean().default(false), // an imagined watch with an invented reference (ADR 0009)
  variants: z.array(z.string()).default([]), // a Concept based on one links to its Post
});

// A Recipe's macros per serving, computed by the API from the content repo's foods (ADR 0007).
const macrosSchema = z.object({
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
  kcal: z.number(),
});

const postSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  slug: z.string(),
  area: z.enum(contentAreas.map((area) => area.slug)),
  date: z.string(), // YYYY-MM-DD
  tags: z.array(z.string()),
  excerpt: z.string(), // opening prose as plain text
  hero: z.string().nullable(), // the first image stored with the Post
  watch: watchSummarySchema.nullable(),
  draft: z.boolean().default(false), // only on preview, which shows Drafts
  macros: macrosSchema.nullable().default(null), // a Recipe's, null when an ingredient isn't declared, and outside Recipes
});

const ingredientSchema = z.object({
  quantity: z.number().nullable(),
  unit: z.string().nullable(),
  name: z.string(),
  note: z.string().nullable(),
  optional: z.boolean(),
});

// The Recipe typed core, with total time (prep + cook + rest) and °F derived by the API.
const recipeSchema = z.object({
  prepTimeMin: z.number(),
  cookTimeMin: z.number(),
  restTimeMin: z.number().default(0), // chilling, cooling, rising: counted in the total
  totalTimeMin: z.number(),
  servings: z.number(),
  difficulty: z.enum(["Easy", "Medium", "Veteran"]),
  ovenTempC: z.number().nullable(),
  ovenTempF: z.number().nullable(),
  ingredients: z.array(ingredientSchema),
});

// The Watch typed core, metric-only, with feet and "in production" derived by the API.
const watchSchema = z.object({
  make: z.string(),
  reference: z.string().nullable(), // null for a Make Post, which has no specs
  modelName: z.string().nullable(),
  variants: z.array(z.string()),
  productionStart: z.number().nullable(),
  productionEnd: z.number().nullable(),
  inProduction: z.boolean(),
  caseDiameterMm: z.number().nullable(),
  calibre: z.string().nullable(),
  caseMaterial: z.string().nullable(),
  waterResistanceM: z.number().nullable(),
  waterResistanceFt: z.number().nullable(),
  concept: z.boolean().default(false),
  basedOn: z.string().nullable().default(null), // the real reference a Concept starts from
});

const postSchema = postSummarySchema.omit({ watch: true, hero: true }).extend({
  audiencePublic: z.boolean().default(true), // false for a Private Post
  body: z.string(), // Markdown
  recipe: recipeSchema.nullable(),
  watch: watchSchema.nullable(),
});

const watchFacetsSchema = z.object({
  makes: z.array(z.string()),
  modelNames: z.array(z.string()),
  decades: z.array(z.number()),
});

const areaSchema = z.object({
  slug: z.string(),
  intro: z.string().nullable(), // Markdown
});

export type PostSummary = z.infer<typeof postSummarySchema>;
export type Post = z.infer<typeof postSchema>;
export type Recipe = z.infer<typeof recipeSchema>;
export type Ingredient = z.infer<typeof ingredientSchema>;
export type Macros = z.infer<typeof macrosSchema>;
export type Watch = z.infer<typeof watchSchema>;
export type WatchFacets = z.infer<typeof watchFacetsSchema>;

function apiUrl(): string {
  if (process.env.VERCEL && !process.env.API_URL) {
    throw new Error("API_URL is not set.");
  }
  return (process.env.API_URL ?? "http://localhost:5180").replace(/\/$/, "");
}

// Plain node:http, not fetch. Next caches every fetch made while prerendering a static page and reuses it
// in later builds (and Vercel keeps that cache across deployments), so a rebuild after an ingest would
// render the old content. Pages stay static either way; revalidation re-renders them from fresh API data.
function request(
  url: string,
  {
    method = "GET",
    headers = {},
    body,
  }: { method?: string; headers?: Record<string, string>; body?: string } = {}
): Promise<{ status: number; body: string }> {
  const client = url.startsWith("https:") ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.request(
      url,
      { method, headers: { accept: "application/json", ...headers }, timeout: 30_000 },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
      }
    );
    req.on("timeout", () => req.destroy(new Error(`${method} ${url} timed out`)));
    req.on("error", reject);
    req.end(body);
  });
}

async function get<T>(
  path: string,
  schema: z.ZodType<T>,
  headers?: Record<string, string>
): Promise<T | null> {
  const response = await request(`${apiUrl()}${path}`, { headers });
  if (response.status === 404) {
    return null;
  }
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`GET ${path} failed: ${response.status} ${response.body}`);
  }
  try {
    return schema.parse(JSON.parse(response.body));
  } catch (error) {
    throw new Error(`GET ${path} returned an unexpected body`, { cause: error });
  }
}

/** Public Posts in one Content Area, newest first. */
export async function getPostsByArea(area: AreaSlug): Promise<PostSummary[]> {
  const posts = await get(`/areas/${area}/posts`, z.array(postSummarySchema));
  if (posts === null) {
    throw new Error(`The API does not know the Content Area '${area}'.`);
  }
  return posts;
}

/** Public Posts across every Content Area, newest first. */
export async function getAllPosts(): Promise<PostSummary[]> {
  const byArea = await Promise.all(contentAreas.map((area) => getPostsByArea(area.slug)));
  return byArea.flat().sort((a, b) => b.date.localeCompare(a.date));
}

/** A Post by area and slug. With an Access session, Private Posts the Client may read come back too. */
export async function getPost(
  area: AreaSlug,
  slug: string,
  session?: string
): Promise<Post | null> {
  return get(
    `/areas/${area}/posts/${encodeURIComponent(slug)}`,
    postSchema,
    session ? { "x-access-session": session } : undefined
  );
}

const exchangedSchema = z.object({ session: z.string(), clientName: z.string() });

/** The unlocked Client's name for a session, or null if it isn't live. */
export async function getAccessClientName(session: string): Promise<string | null> {
  const response = await request(`${apiUrl()}/access/me`, {
    headers: { "x-access-session": session },
  });
  if (response.status === 401) return null;
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`GET /access/me failed: ${response.status} ${response.body}`);
  }
  return z.object({ clientName: z.string() }).parse(JSON.parse(response.body)).clientName;
}

/** Trades an Access Code (plus a Turnstile token) for a session value, or null if the code didn't work. */
export async function exchangeAccessCode(
  code: string,
  turnstileToken: string
): Promise<z.infer<typeof exchangedSchema> | null> {
  const response = await request(`${apiUrl()}/access/exchange`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, turnstileToken }),
  });
  if (response.status === 401 || response.status === 429) return null;
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`POST /access/exchange failed: ${response.status} ${response.body}`);
  }
  return exchangedSchema.parse(JSON.parse(response.body));
}

const signedInSchema = z.object({
  session: z.string(),
  clientName: z.string(),
  maxAgeSeconds: z.number(),
});

export type SignedIn = z.infer<typeof signedInSchema>;

const postJson = (path: string, body: unknown) =>
  request(`${apiUrl()}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

/** A session for a Client's email and the code they chose, or null if the pair didn't work. */
export async function signIn(
  email: string,
  code: string,
  turnstileToken: string
): Promise<SignedIn | null> {
  const response = await postJson("/access/sign-in", { email, code, turnstileToken });
  if (response.status === 401 || response.status === 429) return null;
  if (response.status !== 200) throw new Error(`POST /access/sign-in failed: ${response.status}`);
  return signedInSchema.parse(JSON.parse(response.body));
}

const setupProblemSchema = z.object({
  error: z.enum(["link", "email", "emailTaken", "codeTooShort", "codeTooLong"]),
  minLength: z.number(),
});

export type SetupProblem =
  | z.infer<typeof setupProblemSchema>
  | { error: "refused"; minLength?: undefined };

/** Sets a Client's email and code from an invite or reset link, and signs them in. */
export async function setUpLogin(
  token: string,
  email: string,
  code: string,
  turnstileToken: string
): Promise<SignedIn | SetupProblem> {
  const response = await postJson("/access/setup", { token, email, code, turnstileToken });
  if (response.status === 401 || response.status === 429) return { error: "refused" };
  if (response.status === 400) return setupProblemSchema.parse(JSON.parse(response.body));
  if (response.status !== 200) throw new Error(`POST /access/setup failed: ${response.status}`);
  return signedInSchema.parse(JSON.parse(response.body));
}

/** Emails a link to choose a new code, if the address has a login. The API never says whether it does. */
export async function requestReset(email: string, turnstileToken: string): Promise<void> {
  const response = await postJson("/access/reset", { email, turnstileToken });
  if (response.status !== 202 && response.status !== 429) {
    throw new Error(`POST /access/reset failed: ${response.status}`);
  }
}

const clientListSchema = z.object({
  clients: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      owner: z.boolean(),
      hasLogin: z.boolean(),
      hasAccessCode: z.boolean(), // an older code Stone issued, still working
      inviteExpiresAt: z.string().nullable(),
    })
  ),
  posts: z.array(
    z.object({
      clientId: z.string().nullable(), // null for the library every Client reads
      title: z.string(),
      slug: z.string(),
      area: z.enum(contentAreas.map((area) => area.slug)),
      date: z.string(),
      draft: z.boolean(),
    })
  ),
});

export type ClientList = z.infer<typeof clientListSchema>;

/** Every Client and Private Post, or null unless the session is the owner's. */
export async function getClients(session: string): Promise<ClientList | null> {
  return get("/owner/clients", clientListSchema, { "x-access-session": session });
}

const inviteSchema = z.object({ link: z.string(), expiresAt: z.string() });

/** A new invite link for a Client, or null unless the session is the owner's. */
export async function createInvite(
  session: string,
  clientId: string
): Promise<z.infer<typeof inviteSchema> | null> {
  const path = `/owner/clients/${encodeURIComponent(clientId)}/invites`;
  const response = await request(`${apiUrl()}${path}`, {
    method: "POST",
    headers: { "x-access-session": session },
  });
  if (response.status === 404) return null;
  if (response.status !== 200) throw new Error(`POST ${path} failed: ${response.status}`);
  return inviteSchema.parse(JSON.parse(response.body));
}

/** Ends all of a Client's access. False unless the session is the owner's. */
export async function revokeAccess(session: string, clientId: string): Promise<boolean> {
  const path = `/owner/clients/${encodeURIComponent(clientId)}/access`;
  const response = await request(`${apiUrl()}${path}`, {
    method: "DELETE",
    headers: { "x-access-session": session },
  });
  if (response.status === 404) return false;
  if (response.status !== 204) throw new Error(`DELETE ${path} failed: ${response.status}`);
  return true;
}

/** A Content Area's intro from the content repo, if it has one. */
export async function getAreaIntro(area: AreaSlug): Promise<string | null> {
  const found = await get(`/areas/${area}`, areaSchema);
  return found?.intro ?? null;
}

/** Every make, model name and production decade the Watches index can filter by. */
export async function getWatchFacets(): Promise<WatchFacets> {
  const facets = await get("/areas/watches/facets", watchFacetsSchema);
  if (facets === null) {
    throw new Error("The API has no Watch facets.");
  }
  return facets;
}

const searchResultSchema = z.object({
  query: z.string(),
  area: z.string().nullable(),
  results: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      slug: z.string(),
      area: z.enum(contentAreas.map((area) => area.slug)),
      date: z.string(),
      // Matched words are flagged, so the page can highlight them without rendering HTML from the API.
      excerpt: z.array(z.object({ text: z.string(), match: z.boolean() })),
      hero: z.string().nullable(),
      // What a Watch's stand-in shows until it has a hero.
      watch: z.object({ make: z.string(), reference: z.string().nullable() }).nullable(),
    })
  ),
  counts: z.record(z.string(), z.number()),
});

export type SearchResult = z.infer<typeof searchResultSchema>;
export type SearchHit = SearchResult["results"][number];

/** Keyword search over public Posts, optionally within one Content Area. */
export async function searchPosts(query: string, area?: AreaSlug): Promise<SearchResult> {
  const params = new URLSearchParams({ q: query });
  if (area) params.set("area", area);
  const result = await get(`/search?${params}`, searchResultSchema);
  if (result === null) {
    throw new Error(`The API does not know the Content Area '${area}'.`);
  }
  return result;
}

const askResultSchema = z.object({
  question: z.string(),
  // False when no Post is close enough to the question, or the answer cited none: say so instead.
  answered: z.boolean(),
  answer: z.string().nullable(), // plain text with [n] markers, each one a source below
  sources: z.array(
    z.object({
      number: z.number(),
      id: z.string(),
      title: z.string(),
      slug: z.string(),
      area: z.enum(contentAreas.map((area) => area.slug)),
    })
  ),
});

export type AskResult = z.infer<typeof askResultSchema>;

/**
 * Asks the site a question, answered from public Posts (#30). "limited" when this reader (or the whole site) is
 * over the rate limit, "invalid" when the API won't take the question (empty or too long). `visitor` is the
 * reader's IP, so the API limits each reader, not this server.
 */
export async function askSite(
  question: string,
  area: AreaSlug | undefined,
  visitor: string | undefined
): Promise<AskResult | "limited" | "invalid"> {
  const response = await request(`${apiUrl()}/ask`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(visitor ? { "x-visitor-ip": visitor } : {}),
    },
    body: JSON.stringify({ question, area }),
  });
  if (response.status === 429) return "limited";
  if (response.status === 400) return "invalid";
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`POST /ask failed: ${response.status} ${response.body}`);
  }
  return askResultSchema.parse(JSON.parse(response.body));
}

/** The newest public Posts, across every area or within one. */
export async function getLatestPosts(area?: AreaSlug, limit = 5): Promise<PostSummary[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (area) params.set("area", area);
  const posts = await get(`/posts/latest?${params}`, z.array(postSummarySchema));
  if (posts === null) {
    throw new Error(`The API does not know the Content Area '${area}'.`);
  }
  return posts;
}

const yourContentSchema = z.object({
  clientName: z.string(),
  owner: z.boolean().default(false), // Stone, signed in through his login
  posts: z.array(postSummarySchema),
});

/** An unlocked Client's Private Posts, or null when the session isn't live. */
export async function getYourContent(
  session: string
): Promise<z.infer<typeof yourContentSchema> | null> {
  const response = await request(`${apiUrl()}/access/posts`, {
    headers: { "x-access-session": session },
  });
  if (response.status === 401) return null;
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`GET /access/posts failed: ${response.status} ${response.body}`);
  }
  return yourContentSchema.parse(JSON.parse(response.body));
}

const instagramSchema = z.array(
  z.object({
    id: z.string(),
    imageUrl: z.string(),
    permalink: z.string(),
    caption: z.string().nullable(),
    timestamp: z.string(),
  })
);

/** Stone's recent Instagram posts, as the API last cached them (newest first). */
export async function getInstagramMedia(): Promise<z.infer<typeof instagramSchema>> {
  return (await get("/instagram/media", instagramSchema)) ?? [];
}
