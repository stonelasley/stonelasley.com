import { test, expect } from "@playwright/test";

const site = "https://stonelasley.com";
const post = "/ai-development/testing-at-the-seams";

test.describe("SEO", () => {
  test("the home page advertises both feeds", async ({ page }) => {
    await page.goto("/");

    for (const [type, file] of [
      ["application/rss+xml", "feed.xml"],
      ["application/feed+json", "feed.json"],
    ]) {
      const link = page.locator(`link[rel="alternate"][type="${type}"]`);
      await expect(link).toHaveAttribute("href", `${site}/${file}`);
      await expect(link).toHaveAttribute("title", "Stone C. Lasley");
    }
  });

  test("a Post has a canonical URL and OpenGraph tags", async ({ page }) => {
    await page.goto(post);

    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${site}${post}`);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
      "content",
      `${site}${post}`
    );
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "article");
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
      "content",
      "Testing at the seams"
    );
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
      "content",
      "A fixture Post for the end-to-end suite."
    );
  });

  test("a non-Recipe Post emits JSON-LD BlogPosting", async ({ page }) => {
    await page.goto(post);

    const jsonLd = JSON.parse(
      (await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}"
    );
    expect(jsonLd["@type"]).toBe("BlogPosting");
    expect(jsonLd.headline).toBe("Testing at the seams");
    expect(jsonLd.datePublished).toBe("2026-10-01");
    expect(jsonLd.url).toBe(`${site}${post}`);
    expect(jsonLd.description).toBe("A fixture Post for the end-to-end suite.");
    expect(jsonLd.author["@id"]).toBe(`${site}/#person`);
  });

  test("the home page has a canonical URL", async ({ page }) => {
    await page.goto("/");

    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", site);
  });

  test("the home page describes Stone as a Person on a ProfilePage", async ({ page }) => {
    await page.goto("/");

    const jsonLd = JSON.parse(
      (await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}"
    );
    const types = jsonLd["@graph"].map((node: { "@type": string }) => node["@type"]);
    expect(types).toEqual(["WebSite", "ProfilePage", "Person"]);
    const person = jsonLd["@graph"][2];
    expect(person.name).toBe("Stone C. Lasley");
    expect(person.sameAs).toContain("https://github.com/stonelasley");
  });

  test("a page without its own photo previews with the site card", async ({ page, request }) => {
    await page.goto("/watches");

    const image = await page.locator('meta[property="og:image"]').getAttribute("content");
    expect(image).toContain("/opengraph-image");
    const response = await request.get(new URL(image!).pathname);
    expect(response.headers()["content-type"]).toBe("image/png");
  });

  test("an area index has a canonical URL", async ({ page }) => {
    await page.goto("/watches");

    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${site}/watches`);
  });

  test("the sitemap lists public, published Posts only", async ({ request }) => {
    const sitemap = await (await request.get("/sitemap.xml")).text();

    expect(sitemap).toContain(`<loc>${site}${post}</loc>`);
    expect(sitemap).toContain(`<loc>${site}/recipes/fixture-protein-oats</loc>`);
    expect(sitemap).not.toContain("an-unpublished-idea");
  });

  test("the sitemap dates the home and area pages by their newest Post", async ({ request }) => {
    const sitemap = await (await request.get("/sitemap.xml")).text();
    const block = (loc: string) => {
      const entry = sitemap.split("<url>").find((entry) => entry.includes(`<loc>${loc}</loc>`));
      expect(entry, `${loc} is in the sitemap`).toBeDefined();
      return entry!;
    };

    expect(block(site)).toContain("<lastmod>2026-10-01T00:00:00.000Z</lastmod>");
    expect(block(`${site}/ai-development`)).toContain(
      "<lastmod>2026-10-01T00:00:00.000Z</lastmod>"
    );
    expect(block(`${site}/recipes`)).toContain("<lastmod>2026-09-20T00:00:00.000Z</lastmod>");
    expect(block(`${site}/watches`)).toContain("<lastmod>2026-08-03T00:00:00.000Z</lastmod>");
    expect(block(`${site}/training`)).not.toContain("<lastmod>");
  });

  test("robots points at the sitemap", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();

    expect(robots).toContain(`Sitemap: ${site}/sitemap.xml`);
  });
});

test.describe("Feeds", () => {
  test("/feed.xml lists public, published Posts", async ({ request }) => {
    const response = await request.get("/feed.xml");
    const rss = await response.text();

    expect(response.headers()["content-type"]).toContain("application/xml");
    expect(rss).toMatch(
      new RegExp(
        `<atom:link[^>]*href="${site}/feed.xml"[^>]*rel="self"[^>]*type="application/rss\\+xml"|<atom:link[^>]*rel="self"[^>]*href="${site}/feed.xml"`
      )
    );
    expect(rss).toContain(`<link>${site}${post}</link>`);
    expect(rss).toContain("<title><![CDATA[Fixture protein oats]]></title>");
    expect(rss).not.toContain("an-unpublished-idea");
  });

  test("/feed.json lists public, published Posts", async ({ request }) => {
    const response = await request.get("/feed.json");
    const feed = await response.json();

    expect(response.headers()["content-type"]).toBe("application/feed+json; charset=utf-8");
    expect(feed.feed_url).toBe(`${site}/feed.json`);
    const urls = feed.items.map((item: { url: string }) => item.url);

    expect(urls).toContain(`${site}${post}`);
    expect(urls).not.toContain(`${site}/ai-development/an-unpublished-idea`);
    expect(feed.items.find((item: { url: string }) => item.url === `${site}${post}`).summary).toBe(
      "A fixture Post for the end-to-end suite."
    );
  });
});

test.describe("Redirects", () => {
  for (const [from, to] of [
    ["/blog", "/ai-development"],
    ["/blog/learning-a-new-topic-with-keyword-mind-mapping", "/ai-development"],
    ["/meal-prep", "/recipes"],
  ]) {
    test(`${from} 301s to ${to}`, async ({ request }) => {
      const response = await request.get(from, { maxRedirects: 0 });

      expect(response.status()).toBe(301);
      expect(new URL(response.headers()["location"], "http://x").pathname).toBe(to);
    });
  }
});
