namespace StoneLasley.Application.Common.Interfaces;

/// <summary>The chat model that writes "Ask" answers (Azure OpenAI, ADR 0005).</summary>
public interface IAnswerModel
{
    /// <summary>
    /// Answers <paramref name="prompt"/> (the Posts' passages and the question) under <paramref name="instructions"/>.
    /// Throws <see cref="AnswerModelBusyException"/> when the model is over its rate limit.
    /// </summary>
    Task<string> AnswerAsync(string instructions, string prompt, CancellationToken cancellationToken);
}

/// <summary>The model is over its rate limit (Azure OpenAI's 429), so the question can be asked again shortly.</summary>
public sealed class AnswerModelBusyException() : Exception("The answer model is over its rate limit.");
