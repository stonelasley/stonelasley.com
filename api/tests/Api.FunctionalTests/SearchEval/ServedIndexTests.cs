namespace StoneLasley.Api.FunctionalTests.SearchEval;

public class ServedIndexTests
{
    private static readonly SeededPost Ketchup = new("keto-ketchup", "Keto Ketchup");
    private static readonly SeededPost Cornbread = new("mexican-muscle-cornbread", "Mexican Muscle Cornbread");

    [Test]
    public async Task A_post_that_was_found_once_and_then_goes_missing_times_out_by_name()
    {
        // Cornbread answers its first title search, then drops out; every other result stays stable.
        var cornbreadSearches = 0;
        var index = new ServedIndex(
            query => Task.FromResult<IReadOnlyList<string>>(query switch
            {
                "Mexican Muscle Cornbread" => ++cornbreadSearches == 1 ? [Cornbread.Slug] : [],
                _ => [Ketchup.Slug],
            }),
            [Ketchup, Cornbread]);

        var timeout = await Should.ThrowAsync<TimeoutException>(() => index.WaitAsync(["tomato sauce"], TimeOutAfter(pauses: 5)));

        timeout.Message.ShouldContain(Cornbread.Slug);
        timeout.Message.ShouldNotContain(Ketchup.Slug);
    }

    [Test]
    public async Task A_post_that_comes_and_goes_is_named_even_when_the_last_pass_found_it()
    {
        // Missing on odd passes, found on even ones; the wait gives up after the second pass.
        var cornbreadSearches = 0;
        var index = new ServedIndex(
            query => Task.FromResult<IReadOnlyList<string>>(query == Cornbread.Title && ++cornbreadSearches % 2 == 1 ? [] : [Ketchup.Slug, Cornbread.Slug]),
            [Ketchup, Cornbread]);

        var timeout = await Should.ThrowAsync<TimeoutException>(() => index.WaitAsync(["tomato sauce"], TimeOutAfter(pauses: 1)));

        timeout.Message.ShouldContain(Cornbread.Slug);
    }

    [Test]
    public async Task A_dropped_request_is_searched_again_instead_of_failing_the_wait()
    {
        var searches = 0;
        var index = new ServedIndex(
            _ => ++searches == 1 ? throw new HttpRequestException("dropped") : Task.FromResult<IReadOnlyList<string>>([Ketchup.Slug]),
            [Ketchup]);

        await index.WaitAsync(["tomato sauce"], TimeOutAfter(pauses: 5));
    }

    [Test]
    public async Task The_wait_goes_on_while_the_rankings_still_change()
    {
        // The graded query's results change on its second search and hold from then on.
        var querySearches = 0;
        var index = new ServedIndex(
            query => Task.FromResult<IReadOnlyList<string>>(query == "tomato sauce" && ++querySearches == 1 ? [] : [Ketchup.Slug]),
            [Ketchup]);

        await index.WaitAsync(["tomato sauce"], TimeOutAfter(pauses: 5));

        querySearches.ShouldBe(3);
    }

    [Test]
    public async Task A_post_whose_search_keeps_failing_counts_as_missing()
    {
        var index = new ServedIndex(
            query => query == Cornbread.Title ? throw new HttpRequestException("dropped") : Task.FromResult<IReadOnlyList<string>>([Ketchup.Slug]),
            [Ketchup, Cornbread]);

        (await index.MissingAsync()).ShouldBe([Cornbread.Slug]);
    }

    // Stands in for the seeding budget: the wait's next pause after this many gives up with the wait's own message.
    private static Func<string, Task> TimeOutAfter(int pauses) =>
        message => pauses-- > 0 ? Task.CompletedTask : throw new TimeoutException(message);
}
