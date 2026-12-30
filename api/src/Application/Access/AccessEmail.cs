using System.Net;
using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Application.Access;

/// <summary>The email that hands a Client their Access Code: a one-click link, with the code written out as a fallback.</summary>
public static class AccessEmail
{
    /// <summary>
    /// <c>{site}/access#code={code}</c>. The code rides in the fragment, which browsers never send, so it stays out of
    /// request logs, analytics and Referer headers.
    /// </summary>
    public static string Link(Uri site, string code) => new Uri(site, $"/access#code={code}").ToString();

    /// <summary><c>{site}/access/setup#invite={token}</c>, in the fragment for the same reason.</summary>
    public static string SetupLink(Uri site, string token) => new Uri(site, $"/access/setup#invite={token}").ToString();

    /// <summary>The email behind "Forgot your code?".</summary>
    public static EmailMessage ForReset(string to, Uri site, string link)
    {
        var host = site.Host;
        var text = $"""
            Choose a new code for {host} here:
            {link}

            The link works once, for the next hour. If you didn't ask for it, ignore this email and your code stays the same.
            """;
        var html = $"""
            <p><a href="{WebUtility.HtmlEncode(link)}">Choose a new code</a> for {WebUtility.HtmlEncode(host)}.</p>
            <p>The link works once, for the next hour. If you didn't ask for it, ignore this email and your code stays the same.</p>
            """;
        return new EmailMessage(to, $"Choose a new code for {host}", text, html);
    }

    public static EmailMessage For(string to, Uri site, string code)
    {
        var link = Link(site, code);
        var access = new Uri(site, "/access").ToString();
        var host = site.Host;
        var text = $"""
            Stone Lasley has given you access to your coaching content on {host}.

            Unlock it here:
            {link}

            Or go to {access} and enter this Access Code:
            {code}

            You only need the link once on each browser or device. Keep this email to unlock another one later.
            """;
        var html = $"""
            <p>Stone Lasley has given you access to your coaching content on {WebUtility.HtmlEncode(host)}.</p>
            <p><a href="{WebUtility.HtmlEncode(link)}">Unlock it here</a></p>
            <p>Or go to {WebUtility.HtmlEncode(access)} and enter this Access Code:<br><code>{WebUtility.HtmlEncode(code)}</code></p>
            <p>You only need the link once on each browser or device. Keep this email to unlock another one later.</p>
            """;
        return new EmailMessage(to, $"Your access to {host}", text, html);
    }
}
