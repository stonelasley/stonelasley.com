using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Infrastructure.Fakes;

/// <summary>
/// Accepts every message without sending it (E2E, local dev), so <c>sl issue</c> still prints the code and link. It logs
/// nothing, since a message carries the recipient's address.
/// </summary>
internal sealed class FakeEmailSender : IEmailSender
{
    public Task SendAsync(EmailMessage message, CancellationToken cancellationToken) => Task.CompletedTask;
}
