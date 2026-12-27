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
