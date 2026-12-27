using StoneLasley.Domain.Posts;

namespace StoneLasley.Domain.UnitTests.Posts;

public class WatchTests
{
    private const string ValidWatch = """
        ---
        id: 01JBX5Q7Z9K3M8N2P4R6T0V1W5
        title: Rolex Submariner Date 16610
        slug: rolex-submariner-16610
        area: watches
        date: 2026-08-01
        audience: public
        status: published
        make: Rolex
        reference: "16610"
        modelName: Submariner Date
        variants: [16610LV, 16610T]
        productionStart: 1988
        productionEnd: 2010
        caseDiameterMm: 40
        calibre: "3135"
        caseMaterial: Oystersteel
        waterResistanceM: 300
        ---
        The last aluminium-bezel Submariner Date.
        """;

    [Test]
    public void Parses_the_watch_typed_core()
    {
        var watch = Parse(ValidWatch).Watch.ShouldNotBeNull();

        watch.Make.ShouldBe("Rolex");
        watch.Reference.ShouldBe("16610");
        watch.ModelName.ShouldBe("Submariner Date");
        watch.Variants.ShouldBe(["16610LV", "16610T"]);
        watch.ProductionStart.ShouldBe(1988);
        watch.ProductionEnd.ShouldBe(2010);
        watch.CaseDiameterMm.ShouldBe(40m);
        watch.Calibre.ShouldBe("3135");
        watch.CaseMaterial.ShouldBe("Oystersteel");
        watch.WaterResistanceM.ShouldBe(300);
    }

    [Test]
    public void Only_make_reference_and_model_name_are_required()
    {
        var minimal = """
            ---
            id: 01JBX5Q7Z9K3M8N2P4R6T0V1W6
            title: Patek Philippe Calatrava 96
            slug: patek-philippe-calatrava-96
            area: watches
            date: 2026-08-01
            audience: public
            status: published
            make: Patek Philippe
            reference: "96"
            modelName: Calatrava
            ---
            """;

        var watch = Parse(minimal).Watch.ShouldNotBeNull();

        watch.Make.ShouldBe("Patek Philippe");
        watch.Variants.ShouldBeEmpty();
        watch.ProductionStart.ShouldBeNull();
        watch.InProduction.ShouldBeFalse();
    }

    [Test]
    public void A_watch_with_a_start_and_no_end_is_still_in_production()
    {
        var watch = Parse(ValidWatch.Replace("productionEnd: 2010\n", "")).Watch!;

        watch.InProduction.ShouldBeTrue();
    }

    [TestCase(300, 984)]
    [TestCase(100, 328)]
    [TestCase(30, 98)]
    public void Water_resistance_converts_to_feet(int metres, int feet)
    {
        Watch.ToFeet(metres).ShouldBe(feet);
    }

    [TestCase(1988, 2010, new[] { 1980, 1990, 2000, 2010 })]
    [TestCase(2020, null, new[] { 2020 })]
    public void Covers_every_decade_it_was_produced_in(int start, int? end, int[] decades)
    {
        var watch = Parse(ValidWatch.Replace("productionStart: 1988", $"productionStart: {start}")
            .Replace("productionEnd: 2010\n", end is null ? "" : $"productionEnd: {end}\n")).Watch!;

        watch.Decades(currentYear: 2026).ShouldBe(decades);
    }

    [Test]
    public void A_watch_with_no_production_years_has_no_decades()
    {
        var watch = Parse(ValidWatch.Replace("productionStart: 1988\n", "").Replace("productionEnd: 2010\n", "")).Watch!;

        watch.Decades(currentYear: 2026).ShouldBeEmpty();
    }

    [TestCase("make: Rolex", "make: ''", "'make' is required.")]
    [TestCase("modelName: Submariner Date", "modelName: ''", "'modelName' is required.")]
    [TestCase("productionStart: 1988", "productionStart: eighties", "'productionStart' must be a year.")]
    [TestCase("productionEnd: 2010", "productionEnd: 1980", "'productionEnd' must not be before 'productionStart'.")]
    [TestCase("caseDiameterMm: 40", "caseDiameterMm: big", "'caseDiameterMm' must be a number above 0.")]
    [TestCase("waterResistanceM: 300", "waterResistanceM: deep", "'waterResistanceM' must be a whole number, 1 or more.")]
    public void Rejects_an_invalid_typed_core_field(string valid, string invalid, string error)
    {
        var result = MarkdownPost.Parse(ValidWatch.Replace(valid, invalid));

        result.Post.ShouldBeNull();
        result.Errors.ShouldBe([error]);
    }

    [Test]
    public void An_end_without_a_start_is_rejected()
    {
        var result = MarkdownPost.Parse(ValidWatch.Replace("productionStart: 1988\n", ""));

        result.Errors.ShouldBe(["'productionEnd' needs a 'productionStart'."]);
    }

    private const string MakePost = """
        ---
        id: 01JBX5Q7Z9K3M8N2P4R6T0V1X1
        title: Rolex
        slug: rolex
        area: watches
        date: 2026-08-01
        audience: public
        status: published
        make: Rolex
        ---
        About Rolex.
        """;

    [Test]
    public void A_watch_with_a_make_and_no_reference_is_a_make_post()
    {
        var watch = Parse(MakePost).Watch.ShouldNotBeNull();

        watch.Make.ShouldBe("Rolex");
        watch.Reference.ShouldBeNull();
        watch.ModelName.ShouldBeNull();
        watch.IsMakePost.ShouldBeTrue();
        watch.Decades(currentYear: 2026).ShouldBeEmpty();
    }

    [Test]
    public void A_watch_with_a_reference_is_not_a_make_post()
    {
        Parse(ValidWatch).Watch.ShouldNotBeNull().IsMakePost.ShouldBeFalse();
    }

    [Test]
    public void The_make_post_flag_is_not_stored_with_the_watch()
    {
        var json = System.Text.Json.JsonSerializer.Serialize(
            Parse(ValidWatch).Watch.ShouldNotBeNull(),
            new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web));

        json.ShouldNotContain("isMakePost");
    }

    // A Reference Post whose reference was forgotten fails, rather than publishing as a Make Post.
    [TestCase("modelName: Submariner")]
    [TestCase("variants: [16610LV]")]
    [TestCase("productionStart: 1988")]
    [TestCase("productionEnd: 2010")]
    [TestCase("caseDiameterMm: 40")]
    [TestCase("calibre: \"3135\"")]
    [TestCase("caseMaterial: Oystersteel")]
    [TestCase("waterResistanceM: 300")]
    public void A_spec_field_without_a_reference_is_rejected(string line)
    {
        var field = line[..line.IndexOf(':')];

        var result = MarkdownPost.Parse(MakePost.Replace("make: Rolex\n", $"make: Rolex\n{line}\n"));

        result.Post.ShouldBeNull();
        result.Errors.ShouldContain($"'{field}' needs a 'reference'.");
    }

    private const string Concept = """
        ---
        id: 01JBX5Q7Z9K3M8N2P4R6T0V1X3
        title: Rolex Submariner Concept 126610BZ
        slug: rolex-submariner-concept-126610bz
        area: watches
        date: 2026-08-01
        audience: public
        status: published
        make: Rolex
        reference: 126610BZ
        modelName: Submariner Date
        caseMaterial: Bronze
        concept: true
        basedOn: 126610LN
        ---
        A bronze Submariner.
        """;

    [Test]
    public void Parses_a_concept_and_the_reference_it_is_based_on()
    {
        var watch = Parse(Concept).Watch.ShouldNotBeNull();

        watch.Concept.ShouldBeTrue();
        watch.BasedOn.ShouldBe("126610LN");
        watch.Reference.ShouldBe("126610BZ");
        watch.IsMakePost.ShouldBeFalse();
        watch.InProduction.ShouldBeFalse();
    }

    [Test]
    public void A_concept_need_not_be_based_on_a_reference()
    {
        Parse(Concept.Replace("basedOn: 126610LN\n", "")).Watch.ShouldNotBeNull().BasedOn.ShouldBeNull();
    }

    [Test]
    public void A_watch_is_not_a_concept_unless_it_says_so()
    {
        Parse(ValidWatch).Watch.ShouldNotBeNull().Concept.ShouldBeFalse();
    }

    [Test]
    public void A_watch_stored_before_concepts_existed_is_not_one()
    {
        var watch = System.Text.Json.JsonSerializer.Deserialize<Watch>(
            """{"make":"Rolex","reference":"16610","modelName":"Submariner Date","variants":[]}""",
            new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web));

        watch.ShouldNotBeNull().Concept.ShouldBeFalse();
    }

    [TestCase("concept: true", "concept: maybe", "'concept' must be true or false.")]
    [TestCase("concept: true", "concept: false", "'basedOn' needs 'concept: true'.")]
    [TestCase("title: Rolex Submariner Concept 126610BZ", "title: Rolex Submariner 126610BZ", "A Concept's 'title' must contain the word Concept.")]
    [TestCase("caseMaterial: Bronze", "productionStart: 2026", "A Concept was never made, so it can't have production years.")]
    public void Rejects_a_concept_that_could_pass_for_a_real_watch(string valid, string invalid, string error)
    {
        var result = MarkdownPost.Parse(Concept.Replace(valid, invalid));

        result.Post.ShouldBeNull();
        result.Errors.ShouldBe([error]);
    }

    [Test]
    public void A_concept_without_a_reference_is_rejected()
    {
        MarkdownPost.Parse(Concept.Replace("reference: 126610BZ\n", "")).Errors.ShouldContain("A Concept needs an invented 'reference'.");
    }

    [Test]
    public void Posts_outside_watches_carry_no_watch()
    {
        var result = MarkdownPost.Parse(ValidWatch.Replace("area: watches", "area: training"));

        result.Post.ShouldNotBeNull().Watch.ShouldBeNull();
    }

    private static Post Parse(string markdown)
    {
        var result = MarkdownPost.Parse(markdown);
        result.Errors.ShouldBeEmpty();
        return result.Post!;
    }
}
