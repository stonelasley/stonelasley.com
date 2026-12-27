using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;
using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Infrastructure.Email;

public sealed class ResendOptions
{
    public const string SectionName = "Resend";

    /// <summary>The named HttpClient that talks to Resend, so tests can stand in for it.</summary>
    public const string HttpClientName = "Resend";

    /// <summary>Unset in an environment without email: issuing a code there fails and changes nothing.</summary>
    public string ApiKey { get; set; } = string.Empty;

    /// <summary>The sender, on a domain verified in Resend, such as <c>Stone Lasley &lt;access@stonelasley.com&gt;</c>.</summary>
    public string From { get; set; } = string.Empty;

    /// <summary>Accept every message without sending it (E2E, local dev). Never in a deployed environment.</summary>
    public bool Fake { get; set; }
}

/// <summary>
/// Sends through Resend's REST API (<c>POST /emails</c>). A refusal is reported by status and Resend's error name only:
/// its message can quote the request, and nothing here may log or return the recipient.
/// </summary>
internal sealed partial class ResendEmailSender(HttpClient http, IOptions<ResendOptions> options) : IEmailSender
{
    public async Task SendAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        var settings = options.Value;
        if (string.IsNullOrEmpty(settings.ApiKey) || string.IsNullOrEmpty(settings.From))
        {
            throw new EmailNotSentException("Email isn't set up here: Resend__ApiKey and Resend__From are required.");
        }

        using var request = new HttpRequestMessage(HttpMethod.Post, "emails")
        {
            Content = JsonContent.Create(new
            {
                from = settings.From,
                to = new[] { message.To },
                subject = message.Subject,
                html = message.Html,
                text = message.Text,
            }),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", settings.ApiKey);

        HttpResponseMessage response;
        try
        {
            response = await http.SendAsync(request, cancellationToken);
        }
        catch (HttpRequestException exception)
        {
            throw new EmailNotSentException("Resend couldn't be reached.", exception);
        }
        catch (TaskCanceledException exception) when (!cancellationToken.IsCancellationRequested)
        {
            throw new EmailNotSentException("Resend didn't answer in time.", exception);
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
            {
                var name = await ErrorNameAsync(response, cancellationToken);
                throw new EmailNotSentException($"Resend refused the email ({(int)response.StatusCode}{(name is null ? "" : $" {name}")}).");
            }
        }
    }

    // Resend's errors are { statusCode, name, message }. Only the name (validation_error, rate_limit_exceeded, …) is kept.
    private static async Task<string?> ErrorNameAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        try
        {
            using var body = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            return body.RootElement.TryGetProperty("name", out var name) && name.GetString() is { } value && ErrorName().IsMatch(value)
                ? value
                : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    [GeneratedRegex("^[a-z_]{1,64}$")]
    private static partial Regex ErrorName();
}
