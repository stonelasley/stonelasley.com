using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;

namespace StoneLasley.Cli;

/// <summary><c>sl invite</c> and <c>sl revoke</c>: a Client's access, through the API's admin endpoints.</summary>
internal static class AccessCommands
{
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
        using var response = await client.DeleteAsync($"admin/clients/{clientId}/access");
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

    private sealed record Invited(string Link, string ExpiresAt);
}
