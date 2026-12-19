namespace StoneLasley.Application.Common.Interfaces;

/// <summary>One email with HTML and text parts. Its ToString leaves out the recipient, so a log line can't carry it.</summary>
public sealed record EmailMessage(string To, string Subject, string Text, string Html)
{
    public override string ToString() => $"EmailMessage {{ Subject = {Subject} }}";
}

/// <summary>Sends email through a provider (Resend).</summary>
public interface IEmailSender
{
    /// <summary>Returns once the provider has accepted the message; throws <see cref="EmailNotSentException"/> otherwise.</summary>
    Task SendAsync(EmailMessage message, CancellationToken cancellationToken);
}

/// <summary>The provider didn't accept a message, or sending isn't configured. The message never names the recipient.</summary>
public sealed class EmailNotSentException(string message, Exception? innerException = null) : Exception(message, innerException);
