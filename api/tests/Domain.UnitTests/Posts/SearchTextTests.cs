using StoneLasley.Domain.Posts;

namespace StoneLasley.Domain.UnitTests.Posts;

public class SearchTextTests
{
    private static Post Parse(string markdown) => MarkdownPost.Parse(markdown).Post!;

    [Test]
    public void Flattens_a_watch_typed_core_into_structured_text()
    {
        var post = Parse("""
            ---
            id: 01JBX5Q7Z9K3M8N2P4R6T0V1W5
            title: Submariner
            slug: sub
            area: watches
            date: 2026-08-01
            audience: public
            status: published
            make: Patek Philippe
            reference: "5711"
            modelName: Nautilus
            variants: [5711/1A]
            calibre: "26-330"
            ---
            Body.
            """);

        SearchText.Structured(post).ShouldBe("Patek Philippe 5711 Nautilus 5711/1A 26-330 1 A");
    }

    [Test]
    public void A_make_post_is_found_by_its_make()
    {
        var post = Parse("""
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
            Body.
            """);

        SearchText.Structured(post).ShouldBe("Rolex");
    }

    [Test]
    public void Flattens_recipe_ingredients_into_structured_text()
    {
        var post = Parse("""
            ---
            id: 01JBX5Q7Z9K3M8N2P4R6T0V1W4
            title: Oats
            slug: oats
            area: recipes
            date: 2026-09-20
            audience: public
            status: published
            prepTimeMin: 5
            cookTimeMin: 10
            servings: 2
            difficulty: Easy
            ingredients:
              - { quantity: 80, unit: g, name: rolled oats }
              - { name: cinnamon, note: Ceylon }
            ---
            Stir.
            """);

        SearchText.Structured(post).ShouldBe("rolled oats cinnamon Ceylon");
    }

    [Test]
    public void Splits_references_into_their_number_and_suffix_so_either_finds_the_watch()
    {
        var post = Parse("""
            ---
            id: 01JBX5Q7Z9K3M8N2P4R6T0V1W5
            title: Submariner
            slug: sub
            area: watches
            date: 2026-08-01
            audience: public
            status: published
            make: Rolex
            reference: "16610LV"
            modelName: Submariner Date
            ---
            Body.
            """);

        SearchText.Structured(post).ShouldBe("Rolex 16610LV Submariner Date 16610 LV");
    }

    [Test]
    public void Strips_control_characters_from_indexed_text()
    {
        SearchText.Body("a\u0002b\u0003c").ShouldBe("a b c");
    }

    [Test]
    public void Leaves_html_comments_out_of_the_body()
    {
        SearchText.Body("Before.\n\n<!-- IMAGE 1: a dial, no logos.\nPrompt: studio illustration -->\n\nAfter <!-- inline --> text.")
            .ShouldBe("Before. After text.");
    }

    [Test]
    public void Leaves_images_and_their_alt_text_out_of_the_body()
    {
        SearchText.Body("![A Submariner on a bench](./hero.jpg)\n\nThe dial. [![Bezel insert](bezel.png)](https://x.test) Done.")
            .ShouldBe("The dial. Done.");
    }

    [Test]
    public void Leaves_a_sources_section_out_of_the_body_and_keeps_the_section_after_it()
    {
        SearchText.Body("Intro.\n\n## Sources\n\n1. SJX. \"Rolex Datejust\".\n\n### Books\n\n- Dowling, Rolex\n\n## Reference material\n\nThe calibre.")
            .ShouldBe("Intro. Reference material The calibre.");
    }

    [Test]
    public void Leaves_a_closing_sources_section_out_of_the_body()
    {
        SearchText.Body("Intro.\r\n\r\n## Sources\r\n\r\n- [Rolex](https://rolex.test)\r\n").ShouldBe("Intro.");
    }

    [Test]
    public void Caps_a_query_at_twenty_terms()
    {
        var match = SearchText.MatchExpression(string.Join(' ', Enumerable.Range(1, 40).Select(i => $"w{i}")))!;

        match.Split(" OR ").Length.ShouldBe(20);
    }

    [Test]
    public void Turns_the_body_into_plain_text()
    {
        SearchText.Body("## Heading\n\nSome **bold** and a [link](https://x.test).\n\n```\ncode()\n```")
            .ShouldBe("Heading Some bold and a link. code()");
    }

    [TestCase("submariner date", "\"submariner\" OR \"date\"")]
    [TestCase("16610", "\"16610\"")]
    [TestCase("  NEAR(a b) \"quoted\" * - ^col:x  ", "\"NEAR\" OR \"a\" OR \"b\" OR \"quoted\" OR \"col\" OR \"x\"")]
    [TestCase("5711/1A", "\"5711\" OR \"1A\"")]
    [TestCase("crème brûlée", "\"crème\" OR \"brûlée\"")]
    public void Escapes_user_terms_and_or_joins_them(string query, string match)
    {
        SearchText.MatchExpression(query).ShouldBe(match);
    }

    [TestCase("submariner date", "\"submariner\" AND \"date\"")]
    [TestCase("16610", "\"16610\"")]
    [TestCase("Submariner submariner 5711/1A", "\"Submariner\" AND \"5711\" AND \"1A\"")]
    public void Escapes_user_terms_and_and_joins_them_to_match_every_word(string query, string match)
    {
        SearchText.AllTermsExpression(query).ShouldBe(match);
    }

    [TestCase("")]
    [TestCase("   ")]
    [TestCase("* ^ \"\" ()")]
    public void Has_no_match_expression_without_any_terms(string query)
    {
        SearchText.MatchExpression(query).ShouldBeNull();
        SearchText.AllTermsExpression(query).ShouldBeNull();
    }
}
