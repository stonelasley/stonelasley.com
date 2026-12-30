using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;

namespace StoneLasley.Cli;

/// <summary><c>sl invite</c>, <c>sl issue</c> and <c>sl revoke</c>: a Client's access, through the API's admin endpoints.</summary>
internal static class AccessCommands
{
    public static async Task<int> IssueAsync(Uri apiUrl, string token, string clientId, string email)
    {
        using var client = Admin(apiUrl, token);
        // The API emails the link (its secrets stay there, ADR 0001) and keeps no copy of the address.
        using var response = await client.PostAsJsonAsync($"admin/clients/{clientId}/codes", new { email });
        switch (response.StatusCode)
        {
            case HttpStatusCode.NotFound:
                await Console.Error.WriteLineAsync($"No Client {clientId}. Clients come from the content repo's _clients.yaml.");
                return 1;
            case HttpStatusCode.BadRequest:
                await Console.Error.WriteLineAsync($"'{email}' isn't an email address.");
                return 1;
            case HttpStatusCode.BadGateway:
                var failed = await response.Content.ReadFromJsonAsync<Failed>();
                await Console.Error.WriteLineAsync($"The email didn't send, so no code was issued and {clientId}'s current code still works. {failed?.Error}");
                return 1;
        }
        response.EnsureSuccessStatusCode();
        var issued = (await response.Content.ReadFromJsonAsync<Issued>())!;
        // Printed once; only its hash is stored. Any earlier code for this Client no longer works.
        Console.WriteLine(issued.Code);
        Console.WriteLine(issued.Link);
        Console.WriteLine($"Sent to {email}.");
        return 0;
    }

    public static async Task<int> InviteAsync(Uri apiUrl, string token, string clientId)
    {
        using var client = Admin(apiUrl, token);
        using var response = await client.PostAsync(new Uri($"admin/clients/{clientId}/invites", UriKind.Relative), null);
        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            await Console.Error.WriteLineAsync($"No Client {clientId}. Clients come from the content repo's _clients.yaml.");
            return 1;
        }
        response.EnsureSuccessStatusCode();
        var invite = (await response.Content.ReadFromJsonAsync<Invited>())!;
        Console.WriteLine(invite.Link);
        Console.WriteLine($"Works once, until {invite.ExpiresAt}.");
        return 0;
    }

    public static async Task<int> RevokeAsync(Uri apiUrl, string token, string clientId)
    {
        using var client = Admin(apiUrl, token);
        using var response = await client.DeleteAsync($"admin/clients/{clientId}/codes");
        response.EnsureSuccessStatusCode();
        Console.WriteLine($"Revoked access for {clientId}.");
        return 0;
    }

    private static HttpClient Admin(Uri apiUrl, string token)
    {
        var client = new HttpClient { BaseAddress = apiUrl };
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private sealed record Issued(string ClientId, string Code, string Link);

    private sealed record Invited(string Link, string ExpiresAt);

    private sealed record Failed(string Error);
}
