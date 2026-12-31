using StoneLasley.Domain.Access;
using StoneLasley.Domain.Posts;

namespace StoneLasley.Domain.UnitTests.Access;

public class AudienceTests
{
    private const string Client = "01JBX5Q7Z9K3M8N2P4R6T0V1WA";

    private static string Post(string audience) => $"""
        ---
        id: 01JBX5Q7Z9K3M8N2P4R6T0V1W2
        title: T
        slug: t
        area: training
        date: 2026-10-01
        audience: {audience}
        status: published
        ---
        Body.
        """;

    [Test]
    public void Reads_public_clients_and_one_client()
    {
        MarkdownPost.Parse(Post("public")).Post!.Audience.ShouldBe(Audience.Public);
        MarkdownPost.Parse(Post("clients")).Post!.Audience.ShouldBe(Audience.Clients);
        MarkdownPost.Parse(Post(Client)).Post!.Audience.ShouldBe(Audience.ForClient(Client));
    }

    [Test]
    public void Rejects_anything_else()
    {
        MarkdownPost.Parse(Post("everyone")).Errors.ShouldBe(["'audience' must be public, clients, a Client's ULID, or a list of them."]);
    }

    [Test]
    public void Only_public_posts_are_public()
    {
        Audience.Public.IsPublic.ShouldBeTrue();
        Audience.Clients.IsPublic.ShouldBeFalse();
        Audience.ForClient(Client).IsPublic.ShouldBeFalse();
    }

    [Test]
    public void A_client_reads_the_shared_library_and_their_own_posts_only()
    {
        const string other = "01JBX5Q7Z9K3M8N2P4R6T0V1WB";

        Audience.Clients.Admits(Client).ShouldBeTrue();
        Audience.ForClient(Client).Admits(Client).ShouldBeTrue();
        Audience.ForClient(other).Admits(Client).ShouldBeFalse();
    }

    [Test]
    public void Round_trips_through_its_stored_form()
    {
        foreach (var audience in new[] { Audience.Public, Audience.Clients, Audience.ForClient(Client) })
        {
            Audience.FromStored(audience.Stored).ShouldBe(audience);
        }
        Audience.ForClient(Client).Stored.ShouldBe($"client:{Client}");
    }
}

public class ClientsFileTests
{
    [Test]
    public void Parses_clients_by_ulid_and_display_name()
    {
        var result = ClientsFile.Parse("""
            - id: 01JBX5Q7Z9K3M8N2P4R6T0V1WA
              name: Alex Example
            - id: 01JBX5Q7Z9K3M8N2P4R6T0V1WB
              name: Sam Sample
            """);

        result.Errors.ShouldBeEmpty();
        result.Clients.ShouldBe(
        [
            new Client("01JBX5Q7Z9K3M8N2P4R6T0V1WA", "Alex Example"),
            new Client("01JBX5Q7Z9K3M8N2P4R6T0V1WB", "Sam Sample"),
        ]);
    }

    [Test]
    public void Reports_bad_ulids_missing_names_and_duplicates()
    {
        var result = ClientsFile.Parse("""
            - id: nope
              name: A
            - id: 01JBX5Q7Z9K3M8N2P4R6T0V1WA
            - id: 01JBX5Q7Z9K3M8N2P4R6T0V1WB
              name: B
            - id: 01JBX5Q7Z9K3M8N2P4R6T0V1WB
              name: C
            """);

        result.Errors.ShouldBe(
        [
            "Client 1: 'id' must be a ULID.",
            "Client 2: 'name' is required.",
            "Client 01JBX5Q7Z9K3M8N2P4R6T0V1WB is declared more than once.",
        ]);
    }

    [Test]
    public void Marks_the_owner()
    {
        var result = ClientsFile.Parse("""
            - id: 01JBX5Q7Z9K3M8N2P4R6T0V1WA
              name: Casey Owner
              owner: true
            """);

        result.Clients.ShouldBe([new Client("01JBX5Q7Z9K3M8N2P4R6T0V1WA", "Casey Owner", Owner: true)]);
    }

    [Test]
    public void An_empty_file_has_no_clients()
    {
        ClientsFile.Parse("").Clients.ShouldBeEmpty();
    }
}

public class EmailAddressTests
{
    [TestCase("alex@example.com")]
    [TestCase("alex.example+coaching@mail.example.co.uk")]
    public void Accepts_a_bare_address(string address)
    {
        EmailAddress.IsValid(address).ShouldBeTrue();
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("alex")]
    [TestCase("alex@")]
    [TestCase("@example.com")]
    [TestCase("alex@example")]
    [TestCase("alex@example.")]
    [TestCase("alex@@example.com")]
    [TestCase("alex example@example.com")]
    [TestCase(" alex@example.com")]
    [TestCase("Alex Example <alex@example.com>")]
    [TestCase("alex@example.com, sam@example.com")]
    public void Rejects_anything_else(string? address)
    {
        EmailAddress.IsValid(address).ShouldBeFalse();
    }

    [Test]
    public void Rejects_an_address_longer_than_254_characters()
    {
        EmailAddress.IsValid($"{new string('a', 64)}@{new string('b', 186)}.com").ShouldBeFalse();
    }
}

public class PasswordTests
{
    [Test]
    public void Verifies_only_the_password_that_was_hashed_and_salts_every_hash()
    {
        var hash = Password.Hash("correct horse");

        Password.Verify("correct horse", hash).ShouldBeTrue();
        Password.Verify("Correct horse", hash).ShouldBeFalse();
        Password.Hash("correct horse").ShouldNotBe(hash);
    }

    [Test]
    public void Nothing_verifies_without_a_login()
    {
        Password.Verify("no login has this password", null).ShouldBeFalse();
    }
}

public class LinkTokenTests
{
    [Test]
    public void A_token_carries_128_random_bits_and_hashes_to_something_else()
    {
        var token = LinkToken.New();

        token.Length.ShouldBe(32);
        LinkToken.New().ShouldNotBe(token);
        LinkToken.Hash(token).ShouldBe(LinkToken.Hash(token));
        LinkToken.Hash(token).ShouldNotContain(token);
    }
}
