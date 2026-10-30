namespace StoneLasley.Application.Common.Interfaces;

/// <summary>The chat model that writes "Ask" answers (Azure OpenAI, ADR 0005).</summary>
public interface IAnswerModel
{
    /// <summary>Answers <paramref name="prompt"/> (the Posts' passages and the question) under <paramref name="instructions"/>.</summary>
    Task<string> AnswerAsync(string instructions, string prompt, CancellationToken cancellationToken);
}
