using StoneLasley.Domain.Posts;

namespace StoneLasley.Domain.UnitTests.Posts;

public class AmountsTests
{
    [TestCase("{60 g}")]
    [TestCase("{6}")]
    [TestCase("{3 full sheets}")]
    [TestCase("{1.5 tbsp}")]
    [TestCase("{½ cup}")]
    [TestCase("{1½ tbsp}")]
    [TestCase("{1/8 tsp}")]
    [TestCase("{1–2 tbsp}")]
    [TestCase("{1-2 tbsp}")]
    public void Takes_an_amount(string braced)
    {
        Amounts.Invalid($"Add {braced} now.").ShouldBeEmpty();
    }

    [TestCase("{abc}")]
    [TestCase("{g 60}")]
    [TestCase("{0 g}")]
    [TestCase("{1/0 cup}")]
    [TestCase("{2–1 tbsp}")]
    [TestCase("{about 2 scoops}")]
    [TestCase("{٣ g}")]
    public void Refuses_braces_that_hold_no_amount(string braced)
    {
        Amounts.Invalid($"Add {braced} now.").ShouldBe([braced]);
    }

    [Test]
    public void Reads_amounts_without_their_braces_and_leaves_other_braces()
    {
        Amounts.Plain("Blend {60 g} of whey into {6} mounds, {not this}.").ShouldBe("Blend 60 g of whey into 6 mounds, {not this}.");
    }

    [Test]
    public void A_recipe_reads_without_braces_in_its_excerpt_and_search_text()
    {
        var post = MarkdownPost.Parse("""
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
              - { quantity: 1, unit: each, name: whey, note: "vanilla, {1 scoop}" }
            ---
            Stir in {120 g} of water.
            """).Post.ShouldNotBeNull();

        post.Body.ShouldBe("Stir in {120 g} of water.");
        post.PlainBody.ShouldBe("Stir in 120 g of water.");
        post.Excerpt.ShouldBe("Stir in 120 g of water.");
        SearchText.Structured(post).ShouldBe("whey vanilla, 1 scoop");
    }

    [Test]
    public void Braces_outside_recipes_are_left_alone()
    {
        var post = MarkdownPost.Parse("""
            ---
            id: 01JBX5Q7Z9K3M8N2P4R6T0V1W4
            title: Code
            slug: code
            area: ai-development
            date: 2026-09-20
            audience: public
            status: published
            ---
            Return {6} or {abc}.
            """).Post.ShouldNotBeNull();

        post.PlainBody.ShouldBe("Return {6} or {abc}.");
    }
}
