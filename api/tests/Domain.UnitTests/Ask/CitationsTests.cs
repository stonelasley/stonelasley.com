using StoneLasley.Domain.Ask;

namespace StoneLasley.Domain.UnitTests.Ask;

public class CitationsTests
{
    [Test]
    public void Keeps_markers_that_name_a_source()
    {
        var cited = Citations.Resolve("Brace first [1]. Then pull [2].", sourceCount: 2);

        cited.Text.ShouldBe("Brace first [1]. Then pull [2].");
        cited.Sources.ShouldBe([1, 2]);
    }

    [Test]
    public void Drops_markers_that_name_no_source_with_the_space_before_them()
    {
        var cited = Citations.Resolve("Brace first [1]. Then pull [7]. Never [0].", sourceCount: 2);

        cited.Text.ShouldBe("Brace first [1]. Then pull. Never.");
        cited.Sources.ShouldBe([1]);
    }

    [Test]
    public void Renumbers_sources_in_the_order_they_are_first_cited()
    {
        var cited = Citations.Resolve("Bake it [3]. Cool it [1]. Slice it [3].", sourceCount: 3);

        cited.Text.ShouldBe("Bake it [1]. Cool it [2]. Slice it [1].");
        cited.Sources.ShouldBe([3, 1]);
    }

    [Test]
    public void Splits_a_grouped_marker_and_keeps_only_its_real_sources()
    {
        var cited = Citations.Resolve("Both say so [2, 9, 1].", sourceCount: 2);

        cited.Text.ShouldBe("Both say so [1][2].");
        cited.Sources.ShouldBe([2, 1]);
    }

    [Test]
    public void Reads_source_n_as_n()
    {
        var cited = Citations.Resolve("Bake it [Source 2]. Cool it [sources 1, 2].", sourceCount: 2);

        cited.Text.ShouldBe("Bake it [1]. Cool it [2][1].");
        cited.Sources.ShouldBe([2, 1]);
    }

    // What Granite wrote in the search eval: the sentence cites [1], then a source list repeats or adds to it.
    [TestCase("It has 1.6g of carbohydrates [1]. Source: [1]")]
    [TestCase("It has 1.6g of carbohydrates [1]. Source: 1.")]
    [TestCase("It has 1.6g of carbohydrates [1]. Source: [1]. Source: [2].")]
    [TestCase("It has 1.6g of carbohydrates [1].\n\nSources: [1], [2]")]
    public void Drops_a_source_list_at_the_end_so_only_the_sentences_cite(string answer)
    {
        var cited = Citations.Resolve(answer, sourceCount: 2);

        cited.Text.ShouldBe("It has 1.6g of carbohydrates [1].");
        cited.Sources.ShouldBe([1]);
    }

    [Test]
    public void Keeps_the_word_source_when_it_is_prose()
    {
        Citations.Resolve("The source: a 1970 catalogue [1].", sourceCount: 1).Text.ShouldBe("The source: a 1970 catalogue [1].");
    }

    [Test]
    public void An_answer_without_markers_cites_nothing()
    {
        var cited = Citations.Resolve("  I couldn't find that on this site.  ", sourceCount: 3);

        cited.Text.ShouldBe("I couldn't find that on this site.");
        cited.Sources.ShouldBeEmpty();
    }

    [Test]
    public void Digits_from_other_scripts_are_not_markers()
    {
        // ٣ is Arabic-Indic three; \d would match it and int.Parse would throw.
        Citations.Resolve("See [٣].", sourceCount: 3).Text.ShouldBe("See [٣].");
    }
}
