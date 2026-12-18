using StoneLasley.Domain.Ask;

namespace StoneLasley.Domain.UnitTests.Ask;

public class PassagesTests
{
    [Test]
    public void Picks_the_chunk_with_the_most_query_words()
    {
        Passages.BestChunk(["Oats — Intro\n\nA quick breakfast.", "Oats — Method\n\nSoak the oats overnight in milk."], "soak oats in milk")
            .ShouldBe("Oats — Method\n\nSoak the oats overnight in milk.");
    }

    [Test]
    public void Ties_go_to_the_earlier_chunk()
    {
        Passages.BestChunk(["Oats — Intro\n\nFirst.", "Oats — Method\n\nSecond."], "porridge").ShouldBe("Oats — Intro\n\nFirst.");
    }

    [Test]
    public void Matches_words_by_their_start_in_either_direction()
    {
        // "bananas" finds "banana" and "ice" finds "icecream", roughly as FTS5's stemming and prefixes would.
        Passages.BestChunk(["Bread\n\nPlain loaf.", "Bread\n\nMash the banana into the icecream."], "bananas ice")
            .ShouldBe("Bread\n\nMash the banana into the icecream.");
    }

    [Test]
    public void Is_case_insensitive()
    {
        Passages.BestChunk(["Watch\n\nThe dial.", "Watch\n\nThe CALIBRE 3135."], "Calibre").ShouldBe("Watch\n\nThe CALIBRE 3135.");
    }

    [Test]
    public void No_chunks_means_no_passage()
    {
        Passages.BestChunk([], "anything").ShouldBeNull();
    }
}
