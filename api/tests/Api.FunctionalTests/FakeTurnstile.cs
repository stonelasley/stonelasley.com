using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Api.FunctionalTests;

/// <summary>Accepts any token except "bad".</summary>
public sealed class FakeTurnstile : ITurnstile
{
    public const string BadToken = "bad";

    public Task<bool> VerifyAsync(string token, CancellationToken cancellationToken) =>
        Task.FromResult(token != BadToken);
}
