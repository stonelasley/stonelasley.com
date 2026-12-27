using System.Net;
using System.Net.Http.Json;

namespace StoneLasley.Api.FunctionalTests;

public sealed record WatchResponse(
    string Make,
    string? Reference,
    string? ModelName,
    IReadOnlyList<string> Variants,
    int? ProductionStart,
    int? ProductionEnd,
    bool InProduction,
    decimal? CaseDiameterMm,
    string? Calibre,
    string? CaseMaterial,
    int? WaterResistanceM,
    int? WaterResistanceFt,
    bool Concept,
    string? BasedOn);

public sealed record WatchPostResponse(string Id, string Slug, WatchResponse? Watch);

public sealed record WatchSummaryResponse(string Make, string? Reference, string? ModelName, IReadOnlyList<int> Decades, bool Concept, IReadOnlyList<string> Variants);

public sealed record WatchListItem(string Id, string Slug, WatchSummaryResponse? Watch);

public sealed record FacetsResponse(IReadOnlyList<string> Makes, IReadOnlyList<string> ModelNames, IReadOnlyList<int> Decades);

/// <summary>Each run sends the full set, so every test ingests exactly the Watches it reads.</summary>
public class WatchTests
{
    [Test]
    public async Task A_watch_is_read_with_its_typed_core_and_feet_calculated()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();
        var slug = TestPosts.NewSlug("watch");
        await Ingest.RunAsync(client, TestPosts.Markdown(TestPosts.NewUlid(), slug, area: "watches", extra: TestPosts.WatchCore(make: "Patek Philippe")));

        var post = await client.GetFromJsonAsync<WatchPostResponse>($"/areas/watches/posts/{slug}");

        var watch = post.ShouldNotBeNull().Watch.ShouldNotBeNull();
        watch.Make.ShouldBe("Patek Philippe");
        watch.Reference.ShouldBe("16610");
        watch.ModelName.ShouldBe("Submariner Date");
        watch.Variants.ShouldBe(["16610LV"]);
        watch.ProductionStart.ShouldBe(1988);
        watch.ProductionEnd.ShouldBe(2010);
        watch.InProduction.ShouldBeFalse();
        watch.CaseDiameterMm.ShouldBe(40m);
        watch.Calibre.ShouldBe("3135");
        watch.CaseMaterial.ShouldBe("Oystersteel");
        watch.WaterResistanceM.ShouldBe(300);
        watch.WaterResistanceFt.ShouldBe(984);
    }

    [Test]
    public async Task The_watches_index_carries_what_its_filters_need()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();
        var id = TestPosts.NewUlid();
        await Ingest.RunAsync(client, TestPosts.Markdown(id, TestPosts.NewSlug("watch"), area: "watches", extra: TestPosts.WatchCore()));

        var posts = await client.GetFromJsonAsync<List<WatchListItem>>("/areas/watches/posts");

        var watch = posts.ShouldNotBeNull().Single(p => p.Id == id).Watch.ShouldNotBeNull();
        watch.Make.ShouldBe("Rolex");
        watch.ModelName.ShouldBe("Submariner Date");
        watch.Decades.ShouldBe([1980, 1990, 2000, 2010]);
    }

    [Test]
    public async Task A_concept_is_read_and_listed_as_one()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();
        var (id, slug) = (TestPosts.NewUlid(), TestPosts.NewSlug("concept"));
        var real = TestPosts.NewUlid();
        await Ingest.RunAsync(
            client,
            TestPosts.Markdown(id, slug, title: "Rolex Submariner Concept", area: "watches", extra: TestPosts.ConceptCore()),
            TestPosts.Markdown(real, TestPosts.NewSlug("watch"), area: "watches", extra: TestPosts.WatchCore()));

        var watch = (await client.GetFromJsonAsync<WatchPostResponse>($"/areas/watches/posts/{slug}")).ShouldNotBeNull().Watch.ShouldNotBeNull();
        watch.Concept.ShouldBeTrue();
        watch.BasedOn.ShouldBe("126610LN");

        var listed = (await client.GetFromJsonAsync<List<WatchListItem>>("/areas/watches/posts")).ShouldNotBeNull();
        listed.Single(p => p.Id == id).Watch.ShouldNotBeNull().Concept.ShouldBeTrue();
        var based = listed.Single(p => p.Id == real).Watch.ShouldNotBeNull();
        based.Concept.ShouldBeFalse();
        based.Variants.ShouldBe(["16610LV"]);
    }

    [Test]
    public async Task Facets_list_each_make_model_name_and_decade_once()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();
        await Ingest.RunAsync(
            client,
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug("watch"), area: "watches", extra: TestPosts.WatchCore()),
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug("watch"), area: "watches", extra: TestPosts.WatchCore(reference: "116610LN", production: "productionStart: 2010")),
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug("watch"), area: "watches", extra: TestPosts.WatchCore(make: "Patek Philippe", reference: "5711", modelName: "Nautilus", production: "")),
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug("draft"), area: "watches", status: "draft", extra: TestPosts.WatchCore(modelName: "Explorer", production: "productionStart: 1950\nproductionEnd: 1955")));

        var facets = await client.GetFromJsonAsync<FacetsResponse>("/areas/watches/facets");

        facets.ShouldNotBeNull();
        facets.Makes.ShouldBe(["Patek Philippe", "Rolex"]);
        facets.ModelNames.ShouldBe(["Nautilus", "Submariner Date"]);
        facets.Decades.ShouldBe(Enumerable.Range(198, (DateTime.UtcNow.Year / 10) - 198 + 1).Select(d => d * 10));
    }

    [Test]
    public async Task A_make_post_is_read_with_no_reference()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();
        var id = TestPosts.NewUlid();
        var slug = TestPosts.NewSlug("make");
        await Ingest.RunAsync(client, TestPosts.Markdown(id, slug, area: "watches", extra: TestPosts.MakeCore()));

        var post = await client.GetFromJsonAsync<WatchPostResponse>($"/areas/watches/posts/{slug}");
        var watch = post.ShouldNotBeNull().Watch.ShouldNotBeNull();
        watch.Make.ShouldBe("Rolex");
        watch.Reference.ShouldBeNull();
        watch.ModelName.ShouldBeNull();

        var posts = await client.GetFromJsonAsync<List<WatchListItem>>("/areas/watches/posts");
        var summary = posts.ShouldNotBeNull().Single(p => p.Id == id).Watch.ShouldNotBeNull();
        summary.Reference.ShouldBeNull();
        summary.Decades.ShouldBeEmpty();
    }

    [Test]
    public async Task Facets_count_a_make_post_for_makes_only()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();
        await Ingest.RunAsync(
            client,
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug("watch"), area: "watches", extra: TestPosts.WatchCore()),
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug("make"), area: "watches", extra: TestPosts.MakeCore("Patek Philippe")));

        var facets = await client.GetFromJsonAsync<FacetsResponse>("/areas/watches/facets");

        facets.ShouldNotBeNull();
        facets.Makes.ShouldBe(["Patek Philippe", "Rolex"]);
        facets.ModelNames.ShouldBe(["Submariner Date"]);
        facets.Decades.ShouldBe([1980, 1990, 2000, 2010]);
    }

    // Other tests' Watches name Rolex and Patek Philippe, so every makes file here keeps them.
    private const string Makes = """
        - name: Rolex
        - name: Patek Philippe
        - name: TAG Heuer
          aliases: [TAG-Heuer]
        """;

    [TestCase("TAG Heuer")]
    [TestCase("tag heuer")]
    [TestCase("TAG-Heuer")]
    public async Task A_make_is_stored_under_the_name_the_makes_file_gives_it(string written)
    {
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();
        var id = TestPosts.NewUlid();
        var slug = TestPosts.NewSlug("watch");
        var markdown = TestPosts.Markdown(id, slug, area: "watches", extra: TestPosts.WatchCore(make: written));

        var manifest = await Ingest.ManifestAsync(client, Ingest.ById(markdown), makes: Makes);
        (await Ingest.UploadAsync(client, manifest.RunId, id, markdown)).EnsureSuccessStatusCode();
        (await Ingest.CommitAsync(client, manifest.RunId)).EnsureSuccessStatusCode();

        var post = await client.GetFromJsonAsync<WatchPostResponse>($"/areas/watches/posts/{slug}");
        post.ShouldNotBeNull().Watch.ShouldNotBeNull().Make.ShouldBe("TAG Heuer");
    }

    [Test]
    public async Task A_make_the_makes_file_does_not_declare_is_rejected()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();
        var id = TestPosts.NewUlid();
        var markdown = TestPosts.Markdown(id, TestPosts.NewSlug("watch"), area: "watches", extra: TestPosts.WatchCore(make: "Acme"));

        var manifest = await Ingest.ManifestAsync(client, Ingest.ById(markdown), dryRun: true, makes: Makes);
        var upload = await Ingest.UploadAsync(client, manifest.RunId, id, markdown);

        upload.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await upload.Content.ReadAsStringAsync()).ShouldContain("'make' Acme is not a declared make.");
    }

    [Test]
    public async Task Without_a_makes_file_the_stored_makes_apply()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();
        var id = TestPosts.NewUlid();
        var markdown = TestPosts.Markdown(id, TestPosts.NewSlug("watch"), area: "watches", extra: TestPosts.WatchCore(make: "Acme"));

        var manifest = await Ingest.ManifestAsync(client, Ingest.ById(markdown), dryRun: true);

        (await Ingest.UploadAsync(client, manifest.RunId, id, markdown)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task A_second_make_post_for_a_make_fails_the_run()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();

        var commit = await CommitWithMakesAsync(
            client,
            dryRun: true,
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug("make"), area: "watches", extra: TestPosts.MakeCore()),
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug("make"), area: "watches", extra: TestPosts.MakeCore()));

        commit.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await commit.Content.ReadAsStringAsync()).ShouldContain("are both Make Posts for Rolex.");
    }

    [Test]
    public async Task A_make_post_conflicts_with_a_stored_one_under_an_alias()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();
        var stored = TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug("make"), area: "watches", extra: TestPosts.MakeCore("TAG Heuer"));
        (await CommitWithMakesAsync(client, dryRun: false, stored)).EnsureSuccessStatusCode();

        var commit = await CommitWithMakesAsync(
            client,
            dryRun: false,
            stored,
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug("make"), area: "watches", extra: TestPosts.MakeCore("TAG-Heuer")));

        commit.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await commit.Content.ReadAsStringAsync()).ShouldContain("are both Make Posts for TAG Heuer.");
    }

    [Test]
    public async Task A_make_post_conflicts_with_a_stored_one_whose_make_was_renamed()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();
        var stored = TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug("make"), area: "watches", extra: TestPosts.MakeCore("Fixture Time"));
        (await CommitWithMakesFileAsync(client, dryRun: false, Makes + "\n- name: Fixture Time", stored)).EnsureSuccessStatusCode();

        var commit = await CommitWithMakesFileAsync(
            client,
            dryRun: false,
            Makes + "\n- name: Fixture Time Co\n  aliases: [Fixture Time]",
            stored,
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug("make"), area: "watches", extra: TestPosts.MakeCore("Fixture Time Co")));

        commit.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await commit.Content.ReadAsStringAsync()).ShouldContain("are both Make Posts for Fixture Time Co.");
    }

    [Test]
    public async Task Re_ingesting_a_make_post_with_a_new_slug_passes()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();
        var id = TestPosts.NewUlid();
        var slug = TestPosts.NewSlug("make");
        (await CommitWithMakesAsync(client, dryRun: false, TestPosts.Markdown(id, TestPosts.NewSlug("make"), area: "watches", extra: TestPosts.MakeCore())))
            .EnsureSuccessStatusCode();

        (await CommitWithMakesAsync(client, dryRun: false, TestPosts.Markdown(id, slug, area: "watches", extra: TestPosts.MakeCore())))
            .EnsureSuccessStatusCode();

        var post = await client.GetFromJsonAsync<WatchPostResponse>($"/areas/watches/posts/{slug}");
        post.ShouldNotBeNull().Id.ShouldBe(id);
    }

    // Manifest with the makes file, upload whatever is requested, then commit; the commit's response is the result.
    private static Task<HttpResponseMessage> CommitWithMakesAsync(HttpClient client, bool dryRun, params string[] markdowns) =>
        CommitWithMakesFileAsync(client, dryRun, Makes, markdowns);

    private static async Task<HttpResponseMessage> CommitWithMakesFileAsync(HttpClient client, bool dryRun, string makes, params string[] markdowns)
    {
        var byId = Ingest.ById(markdowns);
        var manifest = await Ingest.ManifestAsync(client, byId, dryRun: dryRun, makes: makes);
        foreach (var id in manifest.Requested)
        {
            (await Ingest.UploadAsync(client, manifest.RunId, id, byId[id])).EnsureSuccessStatusCode();
        }
        return await Ingest.CommitAsync(client, manifest.RunId);
    }

    [Test]
    public async Task An_invalid_makes_file_fails_the_manifest()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();
        var markdown = TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug("watch"), area: "watches", extra: TestPosts.WatchCore());

        var response = await client.PostAsJsonAsync(
            "/ingest/manifest?dryRun=true",
            new { posts = Ingest.ById(markdown).ToDictionary(p => p.Key, p => TestPosts.Hash(p.Value)), makes = "- name: Rolex\n- name: rolex" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldContain("declared more than once");
    }
}
