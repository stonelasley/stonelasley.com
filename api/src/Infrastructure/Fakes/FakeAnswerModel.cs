using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Infrastructure.Fakes;

/// <summary>
/// Stands in for Azure OpenAI where there's no key (E2E, local dev): a fixed answer citing the closest Post, so the
/// pipeline and the UI run without a model.
/// </summary>
internal sealed class FakeAnswerModel : IAnswerModel
{
    public const string Answer = "This is the fake model's answer, from the closest Post [1].";

    public Task<string> AnswerAsync(string instructions, string prompt, CancellationToken cancellationToken) =>
        Task.FromResult(Answer);
}
