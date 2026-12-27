namespace StoneLasley.Application.Common.Interfaces;

/// <summary>The Worker's "Ask" rate limits: per visitor, and for the whole site.</summary>
public interface IAskLimit
{
    Task<bool> AllowAsync(string visitor, CancellationToken cancellationToken);
}
