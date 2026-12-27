using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Api.FunctionalTests;

/// <summary>Records each message instead of sending it, or refuses every message once <see cref="Refuse"/> is set.</summary>
public sealed class FakeEmailSender : IEmailSender
{
    private readonly List<EmailMessage> _sent = [];

    public bool Refuse { get; set; }

    public IReadOnlyList<EmailMessage> Sent
    {
        get
        {
            lock (_sent)
            {
                return [.. _sent];
            }
        }
    }

    public Task SendAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        if (Refuse)
        {
            throw new EmailNotSentException("The fake provider refused the email.");
        }
        lock (_sent)
        {
            _sent.Add(message);
        }
        return Task.CompletedTask;
    }
}
