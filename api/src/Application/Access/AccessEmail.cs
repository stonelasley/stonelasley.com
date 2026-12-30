using System.Net;
using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Application.Access;

/// <summary>The links that set up a login, and the email that carries one when a Client forgets their password.</summary>
public static class AccessEmail
{
    /// <summary>
    /// <c>{site}/access/setup#invite={token}</c>. The token rides in the fragment, which browsers never send, so it stays
    /// out of request logs, analytics and Referer headers.
    /// </summary>
    public static string SetupLink(Uri site, string token) => new Uri(site, $"/access/setup#invite={token}").ToString();

    /// <summary>The email behind "Forgot your password?".</summary>
    public static EmailMessage ForReset(string to, Uri site, string link)
    {
        var host = site.Host;
        var text = $"""
            Choose a new password for {host} here:
            {link}

            The link works once, for the next hour. If you didn't ask for it, ignore this email and your password stays the same.
            """;
        var html = $"""
            <p><a href="{WebUtility.HtmlEncode(link)}">Choose a new password</a> for {WebUtility.HtmlEncode(host)}.</p>
            <p>The link works once, for the next hour. If you didn't ask for it, ignore this email and your password stays the same.</p>
            """;
        return new EmailMessage(to, $"Choose a new password for {host}", text, html);
    }
}
